import { afterAll, beforeAll, beforeEach, describe, expect, it } from '@jest/globals'
import mongoose from 'mongoose'
import request from 'supertest'
import { createApp } from '../../src/app'
import { ActivityAttempt } from '../../src/models/ActivityAttempt'
import { KGClassAssignment } from '../../src/models/KGClassAssignment'
import { School } from '../../src/models/School'
import { Student } from '../../src/models/Student'
import { Teacher } from '../../src/models/Teacher'
import { TeacherTeachingPlan } from '../../src/models/TeacherTeachingPlan'
import { requireAssignedClassroom, type TeacherPortalContext } from '../../src/services/teacher-portal.service'
import { clearTestDatabase, connectTestDatabase, disconnectTestDatabase } from './dbTestUtils'
import { signToken } from '../../src/utils/jwt'

const app = createApp()

beforeAll(connectTestDatabase)
afterAll(disconnectTestDatabase)
beforeEach(clearTestDatabase)

describe('Principal class management data', () => {
  it('validates student teacher assignments on create and update', async () => {
    const school = await School.create({
      name: 'Student Assignment School', code: 'CLSMG08', passwordHash: 'hash', status: 'active',
    })
    const classId = new mongoose.Types.ObjectId()
    const teacherA = await Teacher.create({
      schoolId: school._id, name: 'Division A Teacher', email: 'division-a-assignment@school.test',
      passwordHash: 'hash', status: 'active',
      assignedClasses: [{ classId, grade: 1, className: 'Class 1', division: 'A' }],
    })
    const teacherB = await Teacher.create({
      schoolId: school._id, name: 'Division B Teacher', email: 'division-b-assignment@school.test',
      passwordHash: 'hash', status: 'active',
      assignedClasses: [{ classId, grade: 1, className: 'Class 1', division: 'B' }],
    })
    const adminToken = signToken({ sub: school._id.toString(), role: 'SCHOOL_ADMIN', schoolId: school._id.toString() })
    const teacherToken = signToken({ sub: teacherA._id.toString(), role: 'TEACHER', schoolId: school._id.toString() })
    const createStudent = (rollNumber: string, division: 'A' | 'B', teacherId?: string) =>
      request(app)
        .post('/api/students')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          fullName: `Learner ${rollNumber}`,
          rollNumber,
          grade: 1,
          className: '1A',
          division,
          teacherId,
          avatarType: 'BOY',
        })

    const validCreate = await createStudent('1', 'A', teacherA._id.toString()).expect(201)
    await request(app)
      .patch(`/api/students/${validCreate.body.data.student.id}`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ teacherId: null })
      .expect(403)
    await request(app)
      .patch(`/api/students/${validCreate.body.data.student.id}`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ teacherId: teacherB._id.toString() })
      .expect(403)
    await createStudent('2', 'A', teacherB._id.toString())
      .expect(400)
      .expect(({ body }) => expect(body.error.message).toMatch(/not assigned to Class 1 Division A/i))
    expect(await Student.countDocuments({ schoolId: school._id })).toBe(1)

    const unassignedCreate = await createStudent('3', 'A').expect(201)
    await request(app)
      .patch(`/api/students/${unassignedCreate.body.data.student.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ teacherId: teacherB._id.toString() })
      .expect(400)
      .expect(({ body }) => expect(body.error.message).toMatch(/not assigned to Class 1 Division A/i))

    const validUpdate = await request(app)
      .patch(`/api/students/${unassignedCreate.body.data.student.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ teacherId: teacherA._id.toString() })
      .expect(200)
    expect(validUpdate.body.data.teacherId).toBe(teacherA._id.toString())

    await request(app)
      .patch(`/api/students/${unassignedCreate.body.data.student.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ teacherId: null })
      .expect(200)
      .expect(({ body }) => expect(body.data.teacherId).toBeFalsy())
    expect(validCreate.body.data.student.teacherId).toBe(teacherA._id.toString())

    const legacyMismatch = await Student.create({
      schoolId: school._id, teacherId: teacherB._id, fullName: 'Legacy mismatch', rollNumber: '4',
      grade: 1, className: '1A', division: 'A', passwordHash: 'hash', avatarType: 'BOY',
    })
    const unrelatedEdit = await request(app)
      .patch(`/api/students/${legacyMismatch._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ fullName: 'Legacy mismatch preserved' })
      .expect(200)
    expect(unrelatedEdit.body.data.teacherId).toBe(teacherB._id.toString())
    expect((await Student.findById(legacyMismatch._id))?.teacherId?.toString()).toBe(teacherB._id.toString())
  })

  it('filters paginated report CSV by grade and division within school and teacher scopes', async () => {
    const school = await School.create({
      name: 'Report CSV Scope School', code: 'CLSMG09', passwordHash: 'hash', status: 'active',
    })
    const otherSchool = await School.create({
      name: 'Other Report CSV School', code: 'CLSMG10', passwordHash: 'hash', status: 'active',
    })
    const teacher = await Teacher.create({
      schoolId: school._id, name: 'Division A Teacher', email: 'division-a-report@school.test',
      passwordHash: 'hash', status: 'active',
      assignedClasses: [{
        classId: new mongoose.Types.ObjectId(), grade: 1, className: 'Class 1', division: 'A',
      }],
    })
    const [divisionA, divisionB] = await Student.create([
      { schoolId: school._id, teacherId: teacher._id, fullName: 'CSV Division A', rollNumber: '1', grade: 1, className: '1A', division: 'A', passwordHash: 'hash', avatarType: 'BOY' },
      { schoolId: school._id, fullName: 'CSV Division B', rollNumber: '2', grade: 1, className: '1A', division: 'B', passwordHash: 'hash', avatarType: 'GIRL' },
      { schoolId: otherSchool._id, fullName: 'CSV External A', rollNumber: '1', grade: 1, className: '1A', division: 'A', passwordHash: 'hash', avatarType: 'BOY' },
    ])
    const adminToken = signToken({ sub: school._id.toString(), role: 'SCHOOL_ADMIN', schoolId: school._id.toString() })
    const teacherToken = signToken({ sub: teacher._id.toString(), role: 'TEACHER', schoolId: school._id.toString() })

    const selectedDivision = await request(app)
      .get('/api/analytics/reports/export.csv?period=weekly&grade=1&division=A')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200)
    expect(selectedDivision.headers['x-talkora-records']).toBe('1')
    expect(selectedDivision.text).toContain('CSV Division A')
    expect(selectedDivision.text).not.toContain('CSV Division B')
    expect(selectedDivision.text).not.toContain('CSV External A')
    expect(selectedDivision.text).toContain(divisionA._id.toString())

    const gradeWide = await request(app)
      .get('/api/analytics/reports/export.csv?period=weekly&grade=1')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200)
    expect(gradeWide.headers['x-talkora-records']).toBe('2')
    expect(gradeWide.text).toContain('CSV Division A')
    expect(gradeWide.text).toContain('CSV Division B')
    expect(gradeWide.text).not.toContain('CSV External A')
    expect(gradeWide.text).toContain(divisionB._id.toString())

    const teacherScope = await request(app)
      .get('/api/analytics/reports/export.csv?period=weekly&grade=1')
      .set('Authorization', `Bearer ${teacherToken}`)
      .expect(200)
    expect(teacherScope.headers['x-talkora-records']).toBe('1')
    expect(teacherScope.text).toContain('CSV Division A')
    expect(teacherScope.text).not.toContain('CSV Division B')
    expect(teacherScope.text).not.toContain('CSV External A')
    expect(teacherScope.text).toContain(divisionA._id.toString())

    await request(app)
      .get('/api/analytics/reports/export.csv?period=weekly&division=A')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(400)
  })

  it('filters assigned teachers by grade and returns only the KG-A primary assignment', async () => {
    const school = await School.create({
      name: 'Teacher Scope School', code: 'CLSMG01', passwordHash: 'hash', status: 'active',
    })
    const gradeOne = new mongoose.Types.ObjectId()
    const gradeTwo = new mongoose.Types.ObjectId()
    const mixed = await Teacher.create({
      schoolId: school._id, name: 'Mixed Teacher', email: 'mixed@school.test', passwordHash: 'hash',
      status: 'active', assignedClasses: [
        { classId: gradeOne, grade: 1, className: 'Class 1', sectionName: '1A' },
        { classId: gradeTwo, grade: 2, className: 'Class 2', sectionName: '2A' },
      ],
    })
    await Teacher.create({
      schoolId: school._id, name: 'Class 2 Teacher', email: 'class2@school.test', passwordHash: 'hash',
      status: 'active', assignedClasses: [{ classId: gradeTwo, grade: 2, className: 'Class 2' }],
    })
    await Teacher.create({
      schoolId: school._id, name: 'Legacy Class 1 Teacher', email: 'legacy@school.test', passwordHash: 'hash',
      status: 'active', assignedClassId: gradeOne, assignedGrade: 1, assignedClassName: 'Class 1',
    })
    const kgPrimary = await Teacher.create({
      schoolId: school._id, name: 'KG Primary', email: 'kg-primary@school.test', passwordHash: 'hash',
      status: 'active', teacherScope: 'KG_A',
    })
    await Teacher.create({
      schoolId: school._id, name: 'Unassigned KG Teacher', email: 'kg-other@school.test', passwordHash: 'hash',
      status: 'active', teacherScope: 'KG_A',
    })
    await KGClassAssignment.create({
      schoolId: school._id, grade: 0, className: 'KG-A', primaryTeacherId: kgPrimary._id,
    })

    const token = signToken({ sub: school._id.toString(), role: 'SCHOOL_ADMIN', schoolId: school._id.toString() })
    const classOne = await request(app)
      .get('/api/teachers?grade=1')
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
    expect(classOne.body.data.map((teacher: { id: string }) => teacher.id).sort()).toEqual(
      [mixed._id.toString(), (await Teacher.findOne({ email: 'legacy@school.test' }))!._id.toString()].sort(),
    )
    expect(classOne.body.data.find((teacher: { id: string }) => teacher.id === mixed._id.toString()).assignedClasses)
      .toEqual([expect.objectContaining({ grade: 1, className: 'Class 1' })])

    const kindergarten = await request(app)
      .get('/api/teachers?grade=0')
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
    expect(kindergarten.body.data).toEqual([
      expect.objectContaining({
        id: kgPrimary._id.toString(),
        assignedClasses: [{ grade: 0, className: 'KG-A' }],
      }),
    ])
    await request(app).get('/api/teachers?grade=11').set('Authorization', `Bearer ${token}`).expect(400)
  })

  it('filters learning activity and analytics by the requested grade on the server', async () => {
    const school = await School.create({
      name: 'Activity Scope School', code: 'CLSMG02', passwordHash: 'hash', status: 'active',
    })
    const adminToken = signToken({ sub: school._id.toString(), role: 'SCHOOL_ADMIN', schoolId: school._id.toString() })
    const teacher = await Teacher.create({
      schoolId: school._id, name: 'Class 1 Teacher', email: 'class1@school.test',
      passwordHash: 'hash', status: 'active', assignedClasses: [{
        classId: new mongoose.Types.ObjectId(), grade: 1, className: 'Class 1',
      }],
    })
    const teacherToken = signToken({ sub: teacher._id.toString(), role: 'TEACHER', schoolId: school._id.toString() })
    const classOneStudent = await Student.create({
      schoolId: school._id, teacherId: teacher._id, fullName: 'Class One Learner',
      rollNumber: '1', grade: 1, className: '1A', division: 'A', passwordHash: 'hash', avatarType: 'BOY',
    })
    const divisionBStudent = await Student.create({
      schoolId: school._id, fullName: 'Division B Learner',
      rollNumber: '2', grade: 1, className: '1A', division: 'B', passwordHash: 'hash', avatarType: 'GIRL',
    })
    const unassignedDivisionStudent = await Student.create({
      schoolId: school._id, fullName: 'Unassigned Division Learner',
      rollNumber: '3', grade: 1, className: '1A', passwordHash: 'hash', avatarType: 'BOY',
    })
    const classTwoStudent = await Student.create({
      schoolId: school._id, fullName: 'Class Two Learner',
      rollNumber: '1', grade: 2, className: '2A', passwordHash: 'hash', avatarType: 'GIRL',
    })
    const otherSchool = await School.create({
      name: 'Other School', code: 'CLSMG03', passwordHash: 'hash', status: 'active',
    })
    const otherSchoolStudent = await Student.create({
      schoolId: otherSchool._id, fullName: 'Other School Learner', division: 'A',
      rollNumber: '1', grade: 1, className: '1A', passwordHash: 'hash', avatarType: 'BOY',
    })
    const divisionARoster = await request(app)
      .get('/api/students?grade=1&division=A')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200)
    expect(divisionARoster.body.data.total).toBe(1)
    expect(divisionARoster.body.data.students.map((student: { id: string }) => student.id))
      .toEqual([classOneStudent._id.toString()])
    expect(divisionARoster.body.data.students.map((student: { id: string }) => student.id))
      .not.toContain(unassignedDivisionStudent._id.toString())
    expect(divisionARoster.body.data.students.map((student: { id: string }) => student.id))
      .not.toContain(otherSchoolStudent._id.toString())

    const attempt = (studentId: mongoose.Types.ObjectId) => ({
      studentId,
      activityId: new mongoose.Types.ObjectId(),
      lessonId: new mongoose.Types.ObjectId(),
      levelId: new mongoose.Types.ObjectId(),
      classId: new mongoose.Types.ObjectId(),
      answer: 'recorded answer',
      normalizedAnswer: 'recorded answer',
      correct: true,
      score: 90,
      attemptNumber: 1,
      startedAt: new Date(Date.now() - 1000),
      submittedAt: new Date(),
      timeTakenMs: 1000,
      hintsUsed: 0,
    })
    await ActivityAttempt.create([
      attempt(classOneStudent._id),
      attempt(divisionBStudent._id),
      attempt(unassignedDivisionStudent._id),
      attempt(classTwoStudent._id),
    ])

    const classOneActivities = await request(app)
      .get('/api/schools/classes/activities?grade=1')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200)
    expect(classOneActivities.body.data.map((activity: { studentName: string }) => activity.studentName))
      .toEqual(expect.arrayContaining(['Class One Learner', 'Division B Learner', 'Unassigned Division Learner']))
    expect(classOneActivities.body.data).toHaveLength(3)

    const divisionAActivities = await request(app)
      .get('/api/schools/classes/activities?grade=1&division=A')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200)
    expect(divisionAActivities.body.data.map((activity: { studentName: string }) => activity.studentName))
      .toEqual(['Class One Learner'])
    const divisionBActivities = await request(app)
      .get('/api/schools/classes/activities?grade=1&division=B')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200)
    expect(divisionBActivities.body.data.map((activity: { studentName: string }) => activity.studentName))
      .toEqual(['Division B Learner'])
    await request(app).get('/api/schools/classes/activities?division=A').set('Authorization', `Bearer ${adminToken}`).expect(400)

    const teacherActivities = await request(app)
      .get('/api/schools/classes/activities')
      .set('Authorization', `Bearer ${teacherToken}`)
      .expect(200)
    expect(teacherActivities.body.data.map((activity: { studentName: string }) => activity.studentName))
      .toEqual(['Class One Learner'])

    const progress = await request(app)
      .get('/api/analytics/learning-progress/overview?grade=1')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200)
    expect(progress.body.data.metrics.enrolledStudents).toBe(3)
    expect(progress.body.data.metrics.teacherCount).toBe(1)
    const divisionProgress = await request(app)
      .get('/api/analytics/learning-progress/overview?grade=1&division=A')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200)
    expect(divisionProgress.body.data.metrics.enrolledStudents).toBe(1)

    const analytics = await request(app)
      .get('/api/analytics/overview?grade=1')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200)
    expect(analytics.body.data.gradeBreakdown).toEqual([
      expect.objectContaining({ grade: 1, studentCount: 3, attemptedStudentCount: 3 }),
    ])
    expect(analytics.body.data.gradeBreakdown).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ grade: 2 })]),
    )
    const divisionAnalytics = await request(app)
      .get('/api/analytics/overview?grade=1&division=A')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200)
    expect(divisionAnalytics.body.data.gradeBreakdown).toEqual([
      expect.objectContaining({ grade: 1, studentCount: 1, attemptedStudentCount: 1 }),
    ])
    await request(app)
      .get('/api/analytics/weakest-skills?grade=1&division=A')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200)
    await request(app)
      .get('/api/analytics/overview?division=A')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(400)

    await request(app).get('/api/schools/classes/activities?grade=3').set('Authorization', `Bearer ${adminToken}`)
      .expect(200, { success: true, data: [] })
    await request(app).get('/api/schools/classes/activities?grade=11').set('Authorization', `Bearer ${adminToken}`).expect(400)
    await request(app).get('/api/schools/classes/activities?grade=1').expect(401)
  })

  it('returns real class roster totals, excludes invalid KG labels, and protects the summary endpoint', async () => {
    const school = await School.create({
      name: 'Roster Summary School', code: 'CLSMG04', passwordHash: 'hash', status: 'active',
    })
    const adminToken = signToken({ sub: school._id.toString(), role: 'SCHOOL_ADMIN', schoolId: school._id.toString() })
    const teacher = await Teacher.create({
      schoolId: school._id, name: 'Teacher', email: 'teacher@summary.test', passwordHash: 'hash', status: 'active',
    })
    const teacherToken = signToken({ sub: teacher._id.toString(), role: 'TEACHER', schoolId: school._id.toString() })
    await Student.create([
      { schoolId: school._id, fullName: 'KG Learner', rollNumber: '1', grade: 0, className: 'KG-A', passwordHash: 'hash', avatarType: 'BOY' },
      { schoolId: school._id, fullName: 'Invalid KG Label', rollNumber: '2', grade: 0, className: 'Other', passwordHash: 'hash', avatarType: 'BOY' },
      { schoolId: school._id, fullName: 'Active Class 1', rollNumber: '1', grade: 1, className: '1A', passwordHash: 'hash', avatarType: 'GIRL', status: 'active' },
      { schoolId: school._id, fullName: 'Inactive Class 1', rollNumber: '2', grade: 1, className: '1A', passwordHash: 'hash', avatarType: 'BOY', status: 'inactive' },
      { schoolId: school._id, fullName: 'Class 2', rollNumber: '1', grade: 2, className: '2A', passwordHash: 'hash', avatarType: 'GIRL' },
    ])

    const summary = await request(app)
      .get('/api/schools/classes/summary')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200)
    expect(summary.body.data.totalStudents).toBe(4)
    expect(summary.body.data.classes).toEqual([
      { grade: 0, totalStudents: 1, activeStudents: 1, inactiveStudents: 0 },
      { grade: 1, totalStudents: 2, activeStudents: 1, inactiveStudents: 1 },
      { grade: 2, totalStudents: 1, activeStudents: 1, inactiveStudents: 0 },
    ])
    await request(app).get('/api/schools/classes/summary').set('Authorization', `Bearer ${teacherToken}`).expect(403)
    await request(app).get('/api/schools/classes/summary').expect(401)
  })

  it('returns only school-scoped scheduled plans for the selected grade and division', async () => {
    const school = await School.create({
      name: 'Class Schedule School', code: 'CLSMG05', passwordHash: 'hash', status: 'active',
    })
    const otherSchool = await School.create({
      name: 'Other Schedule School', code: 'CLSMG06', passwordHash: 'hash', status: 'active',
    })
    const teacherA = await Teacher.create({
      schoolId: school._id, name: 'Division A Teacher', email: 'division-a@test.test', passwordHash: 'hash', status: 'active',
    })
    const teacherB = await Teacher.create({
      schoolId: school._id, name: 'Division B Teacher', email: 'division-b@test.test', passwordHash: 'hash', status: 'active',
    })
    const otherTeacher = await Teacher.create({
      schoolId: otherSchool._id, name: 'External Teacher', email: 'external@test.test', passwordHash: 'hash', status: 'active',
    })
    const classId = new mongoose.Types.ObjectId()
    const plan = (teacherId: mongoose.Types.ObjectId, schoolId: mongoose.Types.ObjectId, division?: 'A' | 'B') => ({
      schoolId,
      teacherId,
      classId,
      grade: 4,
      className: 'Class 4',
      ...(division ? { division } : {}),
      title: division ? `Division ${division} lesson` : 'Grade-wide lesson',
      objective: 'Use an existing scheduled teaching plan',
      plannedAt: new Date(Date.now() + 60_000),
      durationMinutes: 30,
      status: 'scheduled' as const,
    })
    await TeacherTeachingPlan.create([
      plan(teacherA._id, school._id, 'A'),
      plan(teacherB._id, school._id, 'B'),
      plan(teacherA._id, school._id),
      plan(otherTeacher._id, otherSchool._id, 'A'),
      { ...plan(teacherA._id, school._id, 'A'), title: 'Draft plan', status: 'draft' },
      { ...plan(teacherA._id, school._id, 'A'), grade: 5, title: 'Other grade plan' },
    ])
    const adminToken = signToken({ sub: school._id.toString(), role: 'SCHOOL_ADMIN', schoolId: school._id.toString() })
    const teacherToken = signToken({ sub: teacherA._id.toString(), role: 'TEACHER', schoolId: school._id.toString() })

    const divisionA = await request(app)
      .get('/api/schools/classes/schedule?grade=4&division=A')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200)
    expect(divisionA.body.data).toEqual(expect.arrayContaining([
      expect.objectContaining({
        teacherId: teacherA._id.toString(),
        teacherName: teacherA.name,
        classId: classId.toString(),
        grade: 4,
        division: 'A',
        title: 'Division A lesson',
        status: 'scheduled',
      }),
      expect.objectContaining({
        teacherId: teacherA._id.toString(),
        teacherName: teacherA.name,
        classId: classId.toString(),
        grade: 4,
        division: null,
        title: 'Grade-wide lesson',
        status: 'scheduled',
      }),
    ]))
    expect(divisionA.body.data).toHaveLength(2)

    const allDivisions = await request(app)
      .get('/api/schools/classes/schedule?grade=4')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200)
    expect(allDivisions.body.data).toHaveLength(3)
    await request(app).get('/api/schools/classes/schedule?grade=4&division=E').set('Authorization', `Bearer ${adminToken}`).expect(400)
    await request(app).get('/api/schools/classes/schedule?grade=4').set('Authorization', `Bearer ${teacherToken}`).expect(403)
    await request(app).get('/api/schools/classes/schedule').set('Authorization', `Bearer ${adminToken}`).expect(400)
  })

  it('rejects attendance monitoring division filters without a positive grade', async () => {
    const school = await School.create({
      name: 'Attendance Filter School', code: 'CLSMG07', passwordHash: 'hash', status: 'active',
    })
    const adminToken = signToken({ sub: school._id.toString(), role: 'SCHOOL_ADMIN', schoolId: school._id.toString() })
    const getOverview = (query: Record<string, string>) => request(app)
      .get('/api/schools/attendance-monitoring/overview')
      .set('Authorization', `Bearer ${adminToken}`)
      .query(query)

    await getOverview({ division: 'A' }).expect(400)
    await getOverview({ grade: '0', division: 'A' }).expect(400)
  })
})

describe('Teacher classroom assignment selection', () => {
  const classId = new mongoose.Types.ObjectId().toString()
  const context: TeacherPortalContext = {
    schoolId: new mongoose.Types.ObjectId().toString(),
    teacherId: new mongoose.Types.ObjectId().toString(),
    teacherScope: 'SCHOOL',
    classrooms: [
      { classId, grade: 4, className: 'Class 4', sectionName: '4A', division: 'A', sectionOptions: ['4A'] },
      { classId, grade: 4, className: 'Class 4', sectionName: '4B', division: 'A', sectionOptions: ['4B'] },
    ],
  }

  it('selects the requested section when the teacher has multiple assignments in one division', async () => {
    await expect(requireAssignedClassroom(context, classId, '4B'))
      .resolves.toEqual(expect.objectContaining({
        sectionName: '4B',
        selectedSectionName: '4B',
        selectedDivision: 'A',
      }))
  })

  it('requires a division only when the requested section remains ambiguous across divisions', async () => {
    const ambiguousContext: TeacherPortalContext = {
      ...context,
      classrooms: [
        context.classrooms[0],
        { ...context.classrooms[1], sectionName: '4A', division: 'B', sectionOptions: ['4A'] },
      ],
    }
    await expect(requireAssignedClassroom(ambiguousContext, classId, '4A'))
      .rejects.toThrow('Choose a division assigned to this teacher')
  })

  it('does not allow a section outside the teacher assignments', async () => {
    await expect(requireAssignedClassroom(context, classId, '4C'))
      .rejects.toThrow('Section is not assigned to this teacher')
  })
})
