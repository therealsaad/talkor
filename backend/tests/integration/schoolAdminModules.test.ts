import request from 'supertest'
import { createApp } from '../../src/app'
import { AcademicEvent } from '../../src/models/AcademicEvent'
import { AcademicPeriod } from '../../src/models/AcademicPeriod'
import { CurriculumClass } from '../../src/models/CurriculumClass'
import { Lesson } from '../../src/models/Lesson'
import { Level } from '../../src/models/Level'
import { School } from '../../src/models/School'
import { SchoolClassDivision } from '../../src/models/SchoolClassDivision'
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
  it('serves all grade dashboard APIs for a valid grade and division selection', async () => {
    const school = await seedSchool()
    const token = adminToken(school._id.toString())
    const auth = { Authorization: `Bearer ${token}` }
    const [progress, teachers, activities, allocation, schedule, attendance, students] = await Promise.all([
      request(app).get('/api/analytics/learning-progress/overview?grade=3&division=A').set(auth).expect(200),
      request(app).get('/api/teachers?grade=3').set(auth).expect(200),
      request(app).get('/api/schools/classes/activities?grade=3&division=A').set(auth).expect(200),
      request(app).get('/api/schools/classroom-allocation').set(auth).expect(200),
      request(app)
        .get('/api/schools/classes/schedule')
        .query({ grade: 3, division: 'A', from: '2026-12-09T00:00:00.000Z', to: '2026-12-10T00:00:00.000Z' })
        .set(auth)
        .expect(200),
      request(app)
        .get('/api/schools/attendance-monitoring/overview')
        .query({ grade: 3, division: 'A', from: '2026-11-10', to: '2026-12-09' })
        .set(auth)
        .expect(200),
      request(app)
        .get('/api/students')
        .query({ grade: 3, division: 'A', status: 'active', page: 1, limit: 10 })
        .set(auth)
        .expect(200),
    ])

    expect(progress.body.success).toBe(true)
    expect(teachers.body.data).toEqual([])
    expect(activities.body.data).toEqual([])
    expect(allocation.body.data.classDivisions).toHaveLength(40)
    expect(schedule.body.data).toEqual([])
    expect(attendance.body.data.filters).toMatchObject({ grade: 3, division: 'A' })
    expect(students.body.data).toMatchObject({ students: [], total: 0, page: 1, limit: 10 })
  })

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

  it('initializes all 40 school divisions idempotently without changing existing roster or teacher assignments', async () => {
    const school = await seedSchool()
    const otherSchool = await seedSchool()
    const classes = await Promise.all(Array.from({ length: 10 }, (_, index) => {
      const grade = index + 1
      return CurriculumClass.create({ grade, name: `Class ${grade}`, order: grade, status: 'active' })
    }))
    const existingDivision = await SchoolClassDivision.create({
      schoolId: school._id,
      grade: 1,
      division: 'A',
    })
    const student = await Student.create({
      schoolId: school._id,
      fullName: 'Existing division learner',
      rollNumber: '1',
      grade: 1,
      className: '1A',
      division: 'A',
      passwordHash: await hashPassword('division-pin'),
      avatarType: 'BOY',
    })
    const otherDivisionStudent = await Student.create({
      schoolId: school._id,
      fullName: 'Other division learner',
      rollNumber: '2',
      grade: 1,
      className: '1A',
      division: 'B',
      passwordHash: await hashPassword('other-division-pin'),
      avatarType: 'GIRL',
    })
    const teacher = await Teacher.create({
      schoolId: school._id,
      name: 'Existing division teacher',
      email: 'existing-division-teacher@school.test',
      passwordHash: 'test-hash',
      assignedClasses: [{
        classId: classes[0]._id,
        grade: 1,
        className: 'Class 1',
        division: 'A',
      }],
    })
    const token = adminToken(school._id.toString())
    const otherToken = adminToken(otherSchool._id.toString())
    const expected = Array.from({ length: 10 }, (_, index) =>
      ['A', 'B', 'C', 'D'].map((division) => [index + 1, division]),
    ).flat()

    await request(app)
      .get('/api/schools/classroom-allocation')
      .expect(401)

    const [firstOverview, concurrentOverview] = await Promise.all([
      request(app)
        .get('/api/schools/classroom-allocation')
        .set('Authorization', `Bearer ${token}`)
        .expect(200),
      request(app)
        .get('/api/schools/classroom-allocation')
        .set('Authorization', `Bearer ${token}`)
        .expect(200),
    ])
    expect(firstOverview.body).toMatchObject({
      success: true,
      data: {
        classDivisions: expect.any(Array),
        classes: expect.any(Array),
        sections: expect.any(Array),
        teachers: expect.any(Array),
        history: expect.any(Array),
        note: expect.any(String),
      },
    })
    expect(firstOverview.body.data.classDivisions.map((record: { grade: number; division: string }) =>
      [record.grade, record.division],
    )).toEqual(expected)
    expect(concurrentOverview.body.data.classDivisions).toHaveLength(40)
    expect(firstOverview.body.data.classes.map((record: { grade: number }) => record.grade))
      .toEqual(Array.from({ length: 10 }, (_, index) => index + 1))
    expect(firstOverview.body.data.sections).toEqual(expect.arrayContaining([
      expect.objectContaining({ grade: 1, className: '1A', division: 'A', studentCount: 1, activeStudentCount: 1 }),
      expect.objectContaining({ grade: 1, className: '1A', division: 'B', studentCount: 1, activeStudentCount: 1 }),
    ]))
    const sectionKeys = firstOverview.body.data.sections.map((section: {
      grade: number; className: string | null; division: string | null
    }) => `${section.grade}-${section.className || 'unsectioned'}-${section.division || 'unassigned'}`)
    expect(new Set(sectionKeys).size).toBe(firstOverview.body.data.sections.length)
    expect(firstOverview.body.data.teachers.map((record: { id: string }) => record.id))
      .toContain(teacher._id.toString())

    await request(app)
      .get('/api/schools/classroom-allocation')
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
    expect(await SchoolClassDivision.countDocuments({ schoolId: school._id })).toBe(40)

    const otherOverview = await request(app)
      .get('/api/schools/classroom-allocation')
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(200)
    expect(otherOverview.body.data.classDivisions).toHaveLength(40)
    expect(otherOverview.body.data.sections).toEqual([])
    expect(otherOverview.body.data.teachers).toEqual([])
    const schoolDivisionIds = await SchoolClassDivision.find({ schoolId: school._id }).distinct('_id')
    const otherDivisionIds = await SchoolClassDivision.find({ schoolId: otherSchool._id }).distinct('_id')
    expect(schoolDivisionIds).toHaveLength(40)
    expect(otherDivisionIds).toHaveLength(40)
    expect(schoolDivisionIds.map(String).some((id) => otherDivisionIds.map(String).includes(id))).toBe(false)

    const preservedDivision = await SchoolClassDivision.findById(existingDivision._id).lean()
    expect(preservedDivision?.createdAt).toEqual(existingDivision.createdAt)
    expect(preservedDivision?.updatedAt).toEqual(existingDivision.updatedAt)
    expect(await Student.countDocuments({ schoolId: school._id })).toBe(2)
    expect((await Student.findById(student._id))?.division).toBe('A')
    expect((await Student.findById(otherDivisionStudent._id))?.division).toBe('B')
    expect(await Teacher.countDocuments({ schoolId: school._id })).toBe(1)
    expect((await Teacher.findById(teacher._id))?.assignedClasses[0]).toMatchObject({
      grade: 1,
      division: 'A',
    })

    await expect(SchoolClassDivision.create({
      schoolId: school._id,
      grade: 1,
      division: 'A',
    })).rejects.toMatchObject({ code: 11000 })

    const teacherToken = signToken({
      sub: teacher._id.toString(),
      role: 'TEACHER',
      schoolId: school._id.toString(),
    })
    await request(app)
      .get('/api/schools/classroom-allocation')
      .set('Authorization', `Bearer ${teacherToken}`)
      .expect(403)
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
