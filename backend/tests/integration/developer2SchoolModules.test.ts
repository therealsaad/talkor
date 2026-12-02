import request from 'supertest'
import { createApp } from '../../src/app'
import { connectTestDatabase, disconnectTestDatabase, clearTestDatabase } from './dbTestUtils'
import { Types } from 'mongoose'
import { School } from '../../src/models/School'
import { Teacher } from '../../src/models/Teacher'
import { Assessment } from '../../src/models/Assessment'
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
})
