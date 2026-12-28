import request from 'supertest'
import { Types } from 'mongoose'
import { createApp } from '../../src/app'
import { connectTestDatabase, disconnectTestDatabase, clearTestDatabase } from './dbTestUtils'
import { School } from '../../src/models/School'
import { Teacher } from '../../src/models/Teacher'
import { Student } from '../../src/models/Student'
import { Assignment } from '../../src/models/Assignment'
import { Assessment } from '../../src/models/Assessment'
import { hashPassword } from '../../src/utils/password'
import { signToken } from '../../src/utils/jwt'

const app = createApp()

beforeAll(async () => connectTestDatabase())
afterAll(async () => disconnectTestDatabase())
afterEach(async () => clearTestDatabase())

async function setup() {
  const school = await School.create({
    name: 'Evaluation Test School',
    code: `EVAL${Date.now().toString().slice(-6)}`,
    passwordHash: await hashPassword('test-password'),
    status: 'active',
  })
  const classroomId = new Types.ObjectId()
  const teacher = await Teacher.create({
    schoolId: school._id,
    name: 'Test Teacher',
    email: `teacher-${Date.now()}@talkora.test`,
    passwordHash: await hashPassword('test-password'),
    role: 'TEACHER',
    status: 'active',
    teacherScope: 'SCHOOL',
    assignedClasses: [{ classId: classroomId, grade: 1, className: 'Room 1' }],
  })
  const student = await Student.create({
    schoolId: school._id,
    fullName: 'Test Student',
    rollNumber: '1',
    passwordHash: await hashPassword('test-password'),
    grade: 1,
    className: 'Room 1',
    avatarType: 'BOY',
    status: 'active',
  })
  return {
    school,
    teacherToken: signToken({ sub: teacher._id.toString(), role: 'TEACHER', schoolId: school._id.toString() }),
    studentToken: signToken({ sub: student._id.toString(), role: 'STUDENT', schoolId: school._id.toString() }),
    teacherId: teacher._id.toString(),
    studentId: student._id.toString(),
  }
}

describe('teacher evaluation workflow', () => {
  test('publishes, submits, requests revision, and reviews an assignment exactly once per version', async () => {
    const { teacherToken, studentToken, studentId } = await setup()
    const created = await request(app)
      .post('/api/v1/teacher/assignments')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        title: 'Write a short story',
        instructions: 'Write a short story.',
        grade: 1,
        className: 'Room 1',
        dueAt: new Date(Date.now() + 86400000).toISOString(),
        maxMarks: 10,
        eligibleStudentIds: [studentId],
        activityIds: [],
        resourceIds: [],
      })
      .expect(201)
    const assignmentId = created.body.data.id

    await request(app)
      .post(`/api/v1/teacher/assignments/${assignmentId}/transition`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ action: 'publish' })
      .expect(200)
    const scheduled = await request(app)
      .post('/api/v1/teacher/assignments')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        title: 'Scheduled story',
        instructions: 'Write later.',
        grade: 1,
        className: 'Room 1',
        dueAt: new Date(Date.now() + 2 * 86400000).toISOString(),
        eligibleStudentIds: [studentId],
        activityIds: [],
        resourceIds: [],
      })
      .expect(201)
    await request(app)
      .post(`/api/v1/teacher/assignments/${scheduled.body.data.id}/transition`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ action: 'schedule', publishAt: new Date(Date.now() + 86400000).toISOString() })
      .expect(200)
    const visibleAssignments = await request(app)
      .get('/api/v1/student/evaluation/assignments')
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(200)
    expect(visibleAssignments.body.data.map((item: { id: string }) => item.id)).toContain(assignmentId)
    expect(visibleAssignments.body.data.map((item: { id: string }) => item.id)).not.toContain(scheduled.body.data.id)
    await request(app)
      .post(`/api/v1/student/evaluation/assignments/${assignmentId}/submissions`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ responseText: 'My first story.' })
      .expect(200)
    await request(app)
      .post(`/api/v1/student/evaluation/assignments/${assignmentId}/submissions`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ responseText: 'Duplicate story.' })
      .expect(409)

    const revision = await request(app)
      .post(`/api/v1/teacher/assignments/${assignmentId}/submissions/${studentId}/review`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ action: 'revision', feedback: 'Add a clearer ending.' })
      .expect(200)
    expect(revision.body.data.status).toBe('submitted')

    await request(app)
      .post(`/api/v1/student/evaluation/assignments/${assignmentId}/submissions`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ responseText: 'My revised story.' })
      .expect(200)
    await request(app)
      .post(`/api/v1/teacher/assignments/${assignmentId}/submissions/${studentId}/review`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ action: 'review', score: 8, feedback: 'A clear and thoughtful story.' })
      .expect(200)

    const detail = await request(app)
      .get(`/api/v1/teacher/assignments/${assignmentId}`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .expect(200)
    expect(detail.body.data.recipients[0].submission.history).toHaveLength(2)
    expect(detail.body.data.recipients[0].submission.reviewHistory).toHaveLength(2)
    expect(detail.body.data.recipients[0].submission.score).toBe(8)

    const studentDetail = await request(app)
      .get(`/api/v1/student/evaluation/assignments/${assignmentId}`)
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(200)
    expect(studentDetail.body.data.submission.feedback).toBe('A clear and thoughtful story.')
    expect(studentDetail.body.data.submission.score).toBe(8)
  })

  test('grades objectively without exposing answer keys, enforces one attempt, and releases results', async () => {
    const { teacherToken, studentToken, studentId } = await setup()
    const created = await request(app)
      .post('/api/v1/teacher/assessments')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        title: 'Flower vocabulary',
        topic: 'Vocabulary',
        grade: 1,
        className: 'Room 1',
        scheduledAt: new Date(Date.now() + 60000).toISOString(),
        durationMinutes: 30,
        maximumMarks: 2,
        eligibleStudentIds: [studentId],
        questions: [{ id: 'q1', type: 'fill_blank', prompt: 'Type the flower name.', correctAnswer: 'tulip', marks: 2 }],
      })
      .expect(201)
    const assessmentId = created.body.data.id

    await request(app)
      .post(`/api/v1/teacher/assessments/${assessmentId}/transition`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ action: 'publish' })
      .expect(200)
    const started = await request(app)
      .post(`/api/v1/student/evaluation/assessments/${assessmentId}/start`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({})
      .expect(200)
    expect(started.body.data.questions[0]).not.toHaveProperty('correctAnswer')

    await Assessment.updateOne(
      { _id: assessmentId, 'results.studentId': new Types.ObjectId(studentId) },
      { $set: { 'results.$.startedAt': new Date(Date.now() - 31 * 60 * 1000) } },
    )
    await request(app)
      .post(`/api/v1/student/evaluation/assessments/${assessmentId}/submit`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ answers: [{ questionId: 'q1', answer: 'tulip' }] })
      .expect(400)
    await Assessment.updateOne(
      { _id: assessmentId, 'results.studentId': new Types.ObjectId(studentId) },
      { $set: { 'results.$.startedAt': new Date() } },
    )

    const submitted = await request(app)
      .post(`/api/v1/student/evaluation/assessments/${assessmentId}/submit`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ answers: [{ questionId: 'q1', answer: 'tulip' }] })
      .expect(200)
    expect(submitted.body.data.objectiveScore).toBe(2)
    await request(app)
      .post(`/api/v1/student/evaluation/assessments/${assessmentId}/submit`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ answers: [{ questionId: 'q1', answer: 'tulip' }] })
      .expect(409)

    const unanswered = await request(app)
      .get(`/api/v1/student/evaluation/assessments/${assessmentId}`)
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(200)
    expect(unanswered.body.data.score).toBeNull()
    expect(unanswered.body.data.questions).toBeUndefined()

    await request(app)
      .post(`/api/v1/teacher/assessments/${assessmentId}/attempts/${studentId}/grade`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ score: 2, feedback: 'Excellent.', release: true })
      .expect(200)
    await request(app)
      .post(`/api/v1/teacher/assessments/${assessmentId}/transition`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ action: 'close' })
      .expect(200)

    const released = await request(app)
      .get(`/api/v1/student/evaluation/assessments/${assessmentId}`)
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(200)
    expect(released.body.data.score).toBe(2)
    expect(released.body.data.feedback).toBe('Excellent.')
    const listed = await request(app)
      .get('/api/v1/student/evaluation/assessments')
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(200)
    expect(listed.body.data.find((item: { id: string }) => item.id === assessmentId).released).toBe(true)
    const persisted = await Assessment.findById(assessmentId).select('+questions.correctAnswer')
    expect(persisted?.questions[0].correctAnswer).toBe('tulip')
  })

  test('scopes student access and CSV exports to the authorized teacher and escapes formulas', async () => {
    const { school, teacherToken, studentToken, studentId, teacherId } = await setup()
    const outsideStudentId = new Types.ObjectId()
    await request(app)
      .post('/api/v1/teacher/assignments')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        title: 'Unauthorized student assignment',
        instructions: 'Not allowed.',
        grade: 1,
        dueAt: new Date(Date.now() + 86400000).toISOString(),
        eligibleStudentIds: [outsideStudentId.toString()],
        activityIds: [],
        resourceIds: [],
      })
      .expect(403)
    const formulaAssignment = await Assignment.create({
      schoolId: school._id,
      teacherId: new Types.ObjectId(teacherId),
      title: '=SUM(1,1)',
      instructions: 'Formula export test',
      grade: 1,
      className: 'Room 1',
      eligibleStudentIds: [new Types.ObjectId(studentId)],
      submissions: [{ studentId: new Types.ObjectId(studentId), status: 'pending' }],
      dueAt: new Date(Date.now() + 86400000),
      assignedAt: new Date(),
      status: 'published',
      activityIds: [],
      resourceIds: [],
    })
    const outsideAssignment = await Assignment.create({
      schoolId: school._id,
      teacherId: new Types.ObjectId(teacherId),
      title: 'Outside assignment',
      instructions: 'Not eligible',
      grade: 1,
      className: 'Room 1',
      eligibleStudentIds: [outsideStudentId],
      submissions: [{ studentId: outsideStudentId, status: 'pending' }],
      dueAt: new Date(Date.now() + 86400000),
      assignedAt: new Date(),
      status: 'published',
      activityIds: [],
      resourceIds: [],
    })
    await request(app)
      .get(`/api/v1/student/evaluation/assignments/${outsideAssignment._id}`)
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(404)

    const response = await request(app)
      .get('/api/v1/teacher/assignments/export.csv')
      .set('Authorization', `Bearer ${teacherToken}`)
      .expect(200)
    expect(response.headers['content-type']).toContain('text/csv')
    expect(response.text).toContain("'=SUM(1,1)")
    expect(response.text).not.toContain(studentId)
    expect(response.text).toContain(formulaAssignment.title.replace('=', "'="))
    await request(app).get('/api/v1/teacher/assignments/export.csv').expect(401)
  })
})
