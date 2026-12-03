import request from 'supertest'
import { createApp } from '../../src/app'
import { connectTestDatabase, disconnectTestDatabase, clearTestDatabase } from './dbTestUtils'
import { Types } from 'mongoose'
import { School } from '../../src/models/School'
import { Teacher } from '../../src/models/Teacher'
import { Student } from '../../src/models/Student'
import { ActivityAttempt } from '../../src/models/ActivityAttempt'
import { Assessment } from '../../src/models/Assessment'
import { Assignment } from '../../src/models/Assignment'
import { hashPassword } from '../../src/utils/password'
import { signToken } from '../../src/utils/jwt'

const app = createApp()

beforeAll(async () => connectTestDatabase())
afterAll(async () => disconnectTestDatabase())
afterEach(async () => clearTestDatabase())

describe('Developer 2 school modules', () => {
  test('rejects unauthenticated evaluation and announcement requests', async () => {
    await request(app).get('/api/v1/school/evaluation/overview').expect(401)
    await request(app).get('/api/v1/school/learning-intelligence/overview').expect(401)
    await request(app).get('/api/v1/school/announcements/summary').expect(401)
  })

  test('rejects teacher role for school-admin-only modules', async () => {
    const school = await School.create({
      name: 'Access School',
      code: `ACCESS${Date.now().toString().slice(-5)}`,
      passwordHash: await hashPassword('password'),
      status: 'active',
    })
    const teacher = await Teacher.create({
      schoolId: school._id,
      name: 'Teacher One',
      email: `teacher-${Date.now()}@talkora.test`,
      passwordHash: await hashPassword('password'),
      role: 'TEACHER',
      status: 'active',
      teacherScope: 'SCHOOL',
      assignedClasses: [],
    })
    const token = signToken({ sub: teacher._id.toString(), role: 'TEACHER', schoolId: school._id.toString() })

    await request(app)
      .get('/api/v1/school/evaluation/overview')
      .set('Authorization', `Bearer ${token}`)
      .expect(403)
  })

  test('creates a draft announcement and prevents public cross-school access', async () => {
    const schoolA = await School.create({
      name: 'School A',
      code: `A${Date.now().toString().slice(-6)}`,
      passwordHash: await hashPassword('password'),
      status: 'active',
    })
    const schoolB = await School.create({
      name: 'School B',
      code: `B${Date.now().toString().slice(-6)}`,
      passwordHash: await hashPassword('password'),
      status: 'active',
    })
    const admin = await Teacher.create({
      schoolId: schoolA._id,
      name: 'Admin One',
      email: `admin-${Date.now()}@talkora.test`,
      passwordHash: await hashPassword('password'),
      role: 'TEACHER',
      status: 'active',
      teacherScope: 'SCHOOL',
      assignedClasses: [],
    })
    const token = signToken({ sub: admin._id.toString(), role: 'SCHOOL_ADMIN', schoolId: schoolA._id.toString() })

    const created = await request(app)
      .post('/api/v1/school/announcements')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Development test notice',
        message: 'Persisted test announcement',
        category: 'general',
        priority: 'normal',
        audience: { type: 'all_teachers' },
        status: 'draft',
      })
      .expect(201)

    expect(created.body.data.status).toBe('draft')
    expect(created.body.data.schoolId).toBe(schoolA._id.toString())

    const otherToken = signToken({ sub: admin._id.toString(), role: 'SCHOOL_ADMIN', schoolId: schoolB._id.toString() })
    await request(app)
      .get(`/api/v1/school/announcements/${created.body.data._id}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(404)
  })

  test('normalizes assessment scores by maximum marks and ignores out-of-range grades', async () => {
    const school = await School.create({
      name: 'Assessment School',
      code: `SCORE${Date.now().toString().slice(-5)}`,
      passwordHash: await hashPassword('password'),
      status: 'active',
    })
    const teacher = await Teacher.create({
      schoolId: school._id,
      name: 'Admin One',
      email: `admin-${Date.now()}@talkora.test`,
      passwordHash: await hashPassword('password'),
      role: 'TEACHER',
      status: 'active',
      teacherScope: 'SCHOOL',
      assignedClasses: [],
    })
    const token = signToken({ sub: teacher._id.toString(), role: 'SCHOOL_ADMIN', schoolId: school._id.toString() })
    const studentIds = [new Types.ObjectId(), new Types.ObjectId(), new Types.ObjectId()]
    const assessments = [
      { maximumMarks: 10, score: 8 },
      { maximumMarks: 6, score: 3 },
      { maximumMarks: 10, score: 12 },
    ]

    await Assessment.insertMany(assessments.map(({ maximumMarks, score }, index) => ({
      schoolId: school._id,
      title: `Assessment ${index + 1}`,
      topic: 'English',
      grade: 1,
      eligibleStudentIds: [studentIds[index]],
      results: [{ studentId: studentIds[index], status: 'graded', score }],
      scheduledAt: new Date(),
      durationMinutes: 30,
      maximumMarks,
      status: 'completed',
    })))

    const response = await request(app)
      .get('/api/v1/school/evaluation/overview')
      .set('Authorization', `Bearer ${token}`)
      .expect(200)

    expect(response.body.data.averageAssessmentPerformance).toBe(65)
  })

  test('weights learning accuracy by recorded attempts rather than averaging student averages', async () => {
    const school = await School.create({
      name: 'Learning Intelligence School',
      code: `LEARN${Date.now().toString().slice(-5)}`,
      passwordHash: await hashPassword('password'),
      status: 'active',
    })
    const admin = await Teacher.create({
      schoolId: school._id,
      name: 'Learning Admin',
      email: `learning-admin-${Date.now()}@talkora.test`,
      passwordHash: await hashPassword('password'),
      role: 'TEACHER',
      status: 'active',
      teacherScope: 'SCHOOL',
      assignedClasses: [],
    })
    const token = signToken({ sub: admin._id.toString(), role: 'SCHOOL_ADMIN', schoolId: school._id.toString() })
    const students = await Student.insertMany([
      { schoolId: school._id, fullName: 'One Attempt Student', rollNumber: '1', passwordHash: 'hash', grade: 1, className: 'Room A', avatarType: 'BOY', status: 'active' },
      { schoolId: school._id, fullName: 'Many Attempt Student', rollNumber: '1', passwordHash: 'hash', grade: 1, className: 'Room B', avatarType: 'BOY', status: 'active' },
    ])
    const references = {
      activityId: new Types.ObjectId(),
      lessonId: new Types.ObjectId(),
      levelId: new Types.ObjectId(),
      classId: new Types.ObjectId(),
      answer: 'answer',
      normalizedAnswer: 'answer',
      startedAt: new Date(),
      submittedAt: new Date(),
      timeTakenMs: 1000,
      hintsUsed: 0,
    }
    await ActivityAttempt.insertMany([
      { ...references, studentId: students[0]._id, correct: true, score: 100, attemptNumber: 1, idempotencyKey: 'one-1' },
      ...[1, 2, 3].map((attemptNumber) => ({
        ...references,
        studentId: students[1]._id,
        correct: false,
        score: 0,
        attemptNumber,
        idempotencyKey: `many-${attemptNumber}`,
      })),
    ])

    const response = await request(app)
      .get('/api/v1/school/learning-intelligence/overview')
      .set('Authorization', `Bearer ${token}`)
      .expect(200)

    expect(response.body.data.averageAccuracy).toBe(25)
    expect(response.body.data.studentsWithEvidence).toBe(1)
    expect(response.body.data.studentsWithoutSufficientEvidence).toBe(1)
  })

  test('rejects cross-school intervention targets and invalid announcement schedules', async () => {
    const schoolA = await School.create({
      name: 'Intervention School A',
      code: `IA${Date.now().toString().slice(-6)}`,
      passwordHash: await hashPassword('password'),
      status: 'active',
    })
    const schoolB = await School.create({
      name: 'Intervention School B',
      code: `IB${Date.now().toString().slice(-6)}`,
      passwordHash: await hashPassword('password'),
      status: 'active',
    })
    const admin = await Teacher.create({
      schoolId: schoolA._id,
      name: 'Intervention Admin',
      email: `intervention-admin-${Date.now()}@talkora.test`,
      passwordHash: await hashPassword('password'),
      role: 'TEACHER',
      status: 'active',
      teacherScope: 'SCHOOL',
      assignedClasses: [],
    })
    const outsideStudent = await Student.create({
      schoolId: schoolB._id,
      fullName: 'Outside Student',
      rollNumber: '1',
      passwordHash: 'hash',
      grade: 1,
      className: 'Room A',
      avatarType: 'BOY',
      status: 'active',
    })
    const token = signToken({ sub: admin._id.toString(), role: 'SCHOOL_ADMIN', schoolId: schoolA._id.toString() })

    await request(app)
      .post('/api/v1/school/learning-intelligence/interventions')
      .set('Authorization', `Bearer ${token}`)
      .send({
        studentId: outsideStudent._id.toString(),
        grade: 1,
        concern: 'Repeated recorded difficulty.',
        recommendedPractice: 'Review the assigned curriculum practice.',
        reviewAt: new Date(Date.now() + 86400000).toISOString(),
      })
      .expect(400)

    const announcement = await request(app)
      .post('/api/v1/school/announcements')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Schedule validation notice',
        message: 'A draft for lifecycle validation.',
        audience: { type: 'all_teachers' },
        status: 'draft',
      })
      .expect(201)
    await request(app)
      .patch(`/api/v1/school/announcements/${announcement.body.data._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'scheduled', publishAt: new Date(Date.now() - 60000).toISOString() })
      .expect(400)
    const persisted = await request(app)
      .get(`/api/v1/school/announcements/${announcement.body.data._id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
    expect(persisted.body.data.status).toBe('draft')
  })

  test('counts every overdue assignment recipient separately from submitted and excused recipients', async () => {
    const school = await School.create({
      name: 'Overdue Monitoring School',
      code: `OVER${Date.now().toString().slice(-5)}`,
      passwordHash: await hashPassword('password'),
      status: 'active',
    })
    const admin = await Teacher.create({
      schoolId: school._id,
      name: 'Monitoring Admin',
      email: `monitoring-admin-${Date.now()}@talkora.test`,
      passwordHash: await hashPassword('password'),
      role: 'TEACHER',
      status: 'active',
      teacherScope: 'SCHOOL',
      assignedClasses: [],
    })
    const token = signToken({ sub: admin._id.toString(), role: 'SCHOOL_ADMIN', schoolId: school._id.toString() })
    const studentIds = Array.from({ length: 4 }, () => new Types.ObjectId())
    await Assignment.create({
      schoolId: school._id,
      title: 'Overdue monitoring task',
      instructions: 'Submit the assigned task.',
      grade: 1,
      className: 'Room A',
      eligibleStudentIds: studentIds,
      submissions: [
        { studentId: studentIds[0], status: 'overdue' },
        { studentId: studentIds[1], status: 'pending' },
        { studentId: studentIds[2], status: 'excused' },
        { studentId: studentIds[3], status: 'submitted' },
      ],
      assignedAt: new Date(Date.now() - 3 * 86400000),
      dueAt: new Date(Date.now() - 86400000),
      status: 'published',
    })

    const response = await request(app)
      .get('/api/v1/school/evaluation/assignments')
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
    expect(response.body.data.rows[0]).toMatchObject({
      eligibleCount: 4,
      submittedCount: 1,
      pendingCount: 0,
      overdueCount: 2,
      excusedCount: 1,
    })
    await request(app)
      .get('/api/v1/school/evaluation/assignments?status=completed')
      .set('Authorization', `Bearer ${token}`)
      .expect(400)
    const filteredOverview = await request(app)
      .get('/api/v1/school/evaluation/overview?status=completed')
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
    expect(filteredOverview.body.data.totalAssignments).toBe(1)
  })
})
