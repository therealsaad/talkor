import request from 'supertest'
import { createApp } from '../../src/app'
import { AcademicEvent } from '../../src/models/AcademicEvent'
import { AcademicPeriod } from '../../src/models/AcademicPeriod'
import { CurriculumClass } from '../../src/models/CurriculumClass'
import { Lesson } from '../../src/models/Lesson'
import { Level } from '../../src/models/Level'
import { School } from '../../src/models/School'
import { SchoolAuditEvent } from '../../src/models/SchoolAuditEvent'
import { Student } from '../../src/models/Student'
import { Teacher } from '../../src/models/Teacher'
import { hashPassword } from '../../src/utils/password'
import { signToken } from '../../src/utils/jwt'
import { clearTestDatabase, connectReplicaSetTestDatabase, disconnectTestDatabase } from './dbTestUtils'

const app = createApp()
let schoolSequence = 0

beforeAll(async () => connectReplicaSetTestDatabase())
afterAll(async () => disconnectTestDatabase())
afterEach(async () => {
  await clearTestDatabase()
})

async function seedSchool() {
  return School.create({
    name: 'Module Test School',
    code: `SM${String(++schoolSequence).padStart(6, '0')}`,
    passwordHash: await hashPassword('test-school-password'),
    status: 'active',
  })
}

function adminToken(schoolId: string) {
  return signToken({ sub: schoolId, role: 'SCHOOL_ADMIN', schoolId })
}

async function seedClass(grade = 1) {
  return CurriculumClass.create({
    grade,
    name: grade === 0 ? 'Kindergarten' : `Class ${grade}`,
    order: grade,
    status: 'active',
  })
}

async function seedLevel(classId: string, overrides: Partial<{
  status: 'active' | 'draft'
  availability: 'PUBLISHED' | 'UPCOMING' | 'ARCHIVED'
}> = {}) {
  return Level.create({
    classId,
    number: 1,
    term: 1,
    unitNumber: 1,
    unitType: 'CONVERSATION',
    visualTheme: 'School',
    learningObjectives: ['Speak clearly'],
    speakingGoals: ['Answer a question'],
    sourcePages: [],
    curriculumVersion: 'test-v1',
    availability: overrides.availability || 'PUBLISHED',
    title: 'First conversations',
    place: 'Classroom',
    order: 1,
    status: overrides.status || 'active',
  })
}

describe('School Admin planning and curriculum modules', () => {
  it('scopes planner records to the signed-in school and restricts writes to school administrators', async () => {
    const school = await seedSchool()
    const otherSchool = await seedSchool()
    const gradeClass = await seedClass()
    const student = await Student.create({
      schoolId: school._id,
      fullName: 'Planner learner',
      rollNumber: '1',
      grade: 1,
      className: '1A',
      passwordHash: await hashPassword('planner-pin'),
      avatarType: 'BOY',
    })
    const teacher = await Teacher.create({
      schoolId: school._id,
      name: 'Planner teacher',
      email: 'planner-teacher@school.test',
      passwordHash: 'test-hash',
      status: 'active',
    })
    const token = adminToken(school._id.toString())
    const otherToken = adminToken(otherSchool._id.toString())
    const period = await request(app)
      .post('/api/schools/academic-planner/periods')
      .set('Authorization', `Bearer ${token}`)
      .send({
        label: 'Term 1',
        academicYear: '2026-27',
        startDate: '2026-09-01',
        endDate: '2027-01-31',
      })
      .expect(201)
    const event = await request(app)
      .post('/api/schools/academic-planner/events')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Assessment week',
        category: 'assessment',
        startsAt: '2026-10-12T08:00:00.000Z',
        endsAt: '2026-10-16T15:00:00.000Z',
        allDay: false,
        periodId: period.body.data.id,
        grades: [1],
        sections: [{ grade: 1, className: '1A' }],
        teacherIds: [teacher._id.toString()],
      })
      .expect(201)

    expect(event.body.data.sections).toEqual([{ grade: 1, className: '1A' }])
    expect(await AcademicEvent.countDocuments({ schoolId: school._id })).toBe(1)
    expect(gradeClass.grade).toBe(1)
    expect(student.className).toBe('1A')

    const otherSchoolEvents = await request(app)
      .get(`/api/schools/academic-planner/events?periodId=${period.body.data.id}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(200)
    expect(otherSchoolEvents.body.data).toHaveLength(0)
    await request(app)
      .patch(`/api/schools/academic-planner/events/${event.body.data.id}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ title: 'Cross-school edit' })
      .expect(404)

    const regularTeacher = await Teacher.create({
      schoolId: school._id,
      name: 'Regular teacher',
      email: 'regular-planner@school.test',
      passwordHash: 'test-hash',
    })
    const teacherToken = signToken({
      sub: regularTeacher._id.toString(),
      role: 'TEACHER',
      schoolId: school._id.toString(),
    })
    await request(app)
      .post('/api/schools/academic-planner/periods')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ label: 'Term 2', academicYear: '2026-27', startDate: '2027-02-01', endDate: '2027-06-30' })
      .expect(403)

    await request(app)
      .post('/api/schools/academic-planner/events')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Invalid date range',
        category: 'academic',
        startsAt: '2026-10-17T15:00:00.000Z',
        endsAt: '2026-10-17T08:00:00.000Z',
      })
      .expect(400)
    await request(app)
      .delete(`/api/schools/academic-planner/events/${event.body.data.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
    expect((await AcademicEvent.findById(event.body.data.id))?.status).toBe('archived')
    expect(await AcademicPeriod.countDocuments({ schoolId: school._id })).toBe(1)
    const csv = await request(app)
      .get('/api/schools/academic-planner/events/export.csv')
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
    expect(csv.headers['content-type']).toContain('text/csv')
  })

  it('persists milestone links only to curriculum in the selected grade and keeps cancellation auditable', async () => {
    const school = await seedSchool()
    const gradeClass = await seedClass()
    const level = await seedLevel(gradeClass._id.toString())
    const lesson = await Lesson.create({ levelId: level._id, title: 'Greetings', order: 1 })
    const token = adminToken(school._id.toString())
    const period = await AcademicPeriod.create({
      schoolId: school._id,
      label: 'Term 1',
      academicYear: '2026-27',
      startDate: new Date('2026-09-01T00:00:00.000Z'),
      endDate: new Date('2027-01-31T00:00:00.000Z'),
      createdBy: school._id,
      updatedBy: school._id,
    })
    const milestone = await request(app)
      .post('/api/schools/academic-planner/milestones')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Complete greetings unit',
        grade: 1,
        levelId: level._id.toString(),
        lessonId: lesson._id.toString(),
        targetDate: '2026-10-30',
        periodId: period._id.toString(),
      })
      .expect(201)
    expect(milestone.body.data).toMatchObject({
      grade: 1,
      classId: gradeClass._id.toString(),
      levelId: level._id.toString(),
      lessonId: lesson._id.toString(),
      status: 'planned',
    })

    const cancelled = await request(app)
      .delete(`/api/schools/academic-planner/milestones/${milestone.body.data.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
    expect(cancelled.body.data.status).toBe('cancelled')
  })

  it('confirms, atomically reassigns, and records regular classroom assignments without touching KG-A', async () => {
    const school = await seedSchool()
    const gradeClass = await seedClass()
    const kgClass = await seedClass(0)
    const sectionStudent = await Student.create({
      schoolId: school._id,
      fullName: 'Section learner',
      rollNumber: '1',
      grade: 1,
      className: '1A',
      passwordHash: await hashPassword('allocation-pin'),
      avatarType: 'GIRL',
    })
    const firstTeacher = await Teacher.create({
      schoolId: school._id,
      name: 'First teacher',
      email: 'first-allocation@school.test',
      passwordHash: 'test-hash',
      assignedClasses: [{ classId: gradeClass._id, grade: 1, className: gradeClass.name, sectionName: '1A' }],
    })
    const secondTeacher = await Teacher.create({
      schoolId: school._id,
      name: 'Second teacher',
      email: 'second-allocation@school.test',
      passwordHash: 'test-hash',
    })
    const token = adminToken(school._id.toString())

    await request(app)
      .post('/api/schools/classroom-allocation/assignments')
      .set('Authorization', `Bearer ${token}`)
      .send({ teacherId: secondTeacher._id.toString(), classId: gradeClass._id.toString(), sectionName: '1A' })
      .expect(409)

    const reassigned = await request(app)
      .post('/api/schools/classroom-allocation/assignments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        teacherId: secondTeacher._id.toString(),
        classId: gradeClass._id.toString(),
        sectionName: '1A',
        replaceConflicts: true,
      })
      .expect(200)
    expect(reassigned.body.data.teachers.find((teacher: { id: string }) => teacher.id === firstTeacher._id.toString()).assignedClasses).toHaveLength(0)
    expect(reassigned.body.data.teachers.find((teacher: { id: string }) => teacher.id === secondTeacher._id.toString()).assignedClasses).toHaveLength(1)
    expect(await SchoolAuditEvent.countDocuments({ schoolId: school._id, action: 'teacher_class_assignment_changed' })).toBe(1)

    await request(app)
      .post('/api/schools/classroom-allocation/assignments')
      .set('Authorization', `Bearer ${token}`)
      .send({ teacherId: secondTeacher._id.toString(), classId: kgClass._id.toString() })
      .expect(400)
    await request(app)
      .delete('/api/schools/classroom-allocation/assignments')
      .set('Authorization', `Bearer ${token}`)
      .send({ teacherId: secondTeacher._id.toString(), classId: gradeClass._id.toString(), sectionName: '1A' })
      .expect(200)

    expect((await Student.findById(sectionStudent._id))?.teacherId).toBeUndefined()
    expect(await SchoolAuditEvent.countDocuments({ schoolId: school._id, action: 'teacher_class_assignment_changed' })).toBe(2)
    const allocationCsv = await request(app)
      .get('/api/schools/classroom-allocation/export.csv')
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
    expect(allocationCsv.headers['content-type']).toContain('text/csv')
    expect(allocationCsv.text).not.toContain('\n=SUM')
  })

  it('reports real curriculum states and leaves completion at zero without persisted learner evidence', async () => {
    const school = await seedSchool()
    const gradeClass = await seedClass()
    const level = await seedLevel(gradeClass._id.toString(), { status: 'draft', availability: 'UPCOMING' })
    await Lesson.create({ levelId: level._id, title: 'Greetings', order: 1 })
    await Student.create({
      schoolId: school._id,
      fullName: 'Monitoring learner',
      rollNumber: '1',
      grade: 1,
      className: '1A',
      passwordHash: await hashPassword('monitoring-pin'),
      avatarType: 'BOY',
    })
    const token = adminToken(school._id.toString())
    const overview = await request(app)
      .get('/api/schools/curriculum-monitoring/overview?grade=1')
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
    expect(overview.body.data.metrics).toMatchObject({
      enrolledStudents: 1,
      uniqueVerifiedLevelCompletions: 0,
    })
    expect(overview.body.data.deliveryTracking.available).toBe(false)

    const gradeDetail = await request(app)
      .get('/api/schools/curriculum-monitoring/grades/1')
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
    expect(gradeDetail.body.data.levels[0]).toMatchObject({
      id: level._id.toString(),
      curriculumStatus: 'draft',
      availability: 'UPCOMING',
      deliveryStatus: 'not_tracked',
    })
    expect(gradeDetail.body.data.classrooms).toEqual([
      expect.objectContaining({ className: '1A', studentCount: 1, activeStudentCount: 1 }),
    ])

    const levelDetail = await request(app)
      .get(`/api/schools/curriculum-monitoring/levels/${level._id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
    expect(levelDetail.body.data.progress).toMatchObject({
      eligibleStudents: 1,
      completed: 0,
      notStarted: 1,
    })
    const monitoringCsv = await request(app)
      .get('/api/schools/curriculum-monitoring/export.csv?grade=1')
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
    expect(monitoringCsv.headers['content-type']).toContain('text/csv')
  })
})
