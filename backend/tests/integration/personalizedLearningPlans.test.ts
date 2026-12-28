import request from 'supertest'
import { Types } from 'mongoose'
import { createApp } from '../../src/app'
import { School } from '../../src/models/School'
import { Student } from '../../src/models/Student'
import { Teacher } from '../../src/models/Teacher'
import { PersonalizedLearningPlan } from '../../src/models/PersonalizedLearningPlan'
import { clearTestDatabase, connectTestDatabase, disconnectTestDatabase } from './dbTestUtils'
import { hashPassword } from '../../src/utils/password'
import { signToken } from '../../src/utils/jwt'

const app = createApp()
let schoolSequence = 0

beforeAll(async () => connectTestDatabase())
afterAll(async () => disconnectTestDatabase())
afterEach(async () => clearTestDatabase())

async function seedSchool() {
  return School.create({
    name: 'Learning Plan Test School',
    code: `LPLAN${String(++schoolSequence).padStart(5, '0')}`,
    passwordHash: await hashPassword('test-school-password'),
    status: 'active',
  })
}

async function seedTeacher(schoolId: Types.ObjectId, className: string) {
  const teacher = await Teacher.create({
    schoolId,
    name: 'Learning Plan Teacher',
    email: `learning-plan-${schoolSequence}-${className.replace(/\W/g, '')}@talkora.test`,
    passwordHash: await hashPassword('test-password'),
    role: 'TEACHER',
    status: 'active',
    teacherScope: 'SCHOOL',
    assignedClasses: [{ classId: new Types.ObjectId(), grade: 1, className }],
  })
  return {
    id: teacher._id.toString(),
    token: signToken({ sub: teacher._id.toString(), role: 'TEACHER', schoolId: schoolId.toString() }),
  }
}

async function seedStudent(schoolId: Types.ObjectId, fullName: string, className = 'Room 1', grade = 1) {
  return Student.create({
    schoolId,
    fullName,
    rollNumber: '1',
    passwordHash: await hashPassword('test-student-pin'),
    grade,
    className,
    avatarType: 'BOY',
    status: 'active',
  })
}

function draftBody(studentId: string) {
  const now = Date.now()
  return {
    studentId,
    title: '=SUM(1,1) learning plan',
    learningObjective: 'Build confidence with a supported learning goal.',
    teacherNotes: 'Private note must not appear in reports.',
    startAt: new Date(now - 60000).toISOString(),
    reviewAt: new Date(now + 7 * 86400000).toISOString(),
    targetAt: new Date(now + 30 * 86400000).toISOString(),
    goals: [{
      skill: 'other',
      description: 'Participate in a teacher-guided reading session.',
      metric: 'teacher_review',
      successCriteria: 'Teacher records a supported participation review.',
    }],
  }
}

describe('teacher personalized learning plans', () => {
  test('scopes plans to assigned classrooms and keeps draft-goal reviews and CSV exports safe', async () => {
    const school = await seedSchool()
    const otherSchool = await seedSchool()
    const owner = await seedTeacher(school._id, 'Room 1')
    const otherTeacher = await seedTeacher(school._id, 'Room 2')
    const crossSchoolTeacher = await seedTeacher(otherSchool._id, 'Room 1')
    const student = await seedStudent(school._id, 'Learning Plan Student')
    const outsideStudent = await seedStudent(school._id, 'Outside Student', 'Room 2')
    const body = draftBody(student._id.toString())

    await request(app).get('/api/v1/teacher/personalized-learning-plans/options').expect(401)
    await request(app)
      .post('/api/v1/teacher/personalized-learning-plans')
      .set('Authorization', `Bearer ${owner.token}`)
      .send(draftBody(outsideStudent._id.toString()))
      .expect(403)

    const created = await request(app)
      .post('/api/v1/teacher/personalized-learning-plans')
      .set('Authorization', `Bearer ${owner.token}`)
      .send(body)
      .expect(201)
    const planId = created.body.data.id as string
    expect(created.body.data.status).toBe('draft')
    expect(await PersonalizedLearningPlan.countDocuments({ schoolId: school._id, teacherId: owner.id })).toBe(1)

    const detail = await request(app)
      .get(`/api/v1/teacher/personalized-learning-plans/${planId}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .expect(200)
    expect(detail.body.data.goals[0]).toMatchObject({
      metric: 'teacher_review',
      baseline: { value: null, observations: 0 },
      currentEvidence: { value: null, observations: 0 },
    })

    await request(app)
      .get(`/api/v1/teacher/personalized-learning-plans/${planId}`)
      .set('Authorization', `Bearer ${otherTeacher.token}`)
      .expect(404)
    await request(app)
      .get(`/api/v1/teacher/personalized-learning-plans/${planId}`)
      .set('Authorization', `Bearer ${crossSchoolTeacher.token}`)
      .expect(404)

    const goalId = detail.body.data.goals[0].goalId as string
    await request(app)
      .delete(`/api/v1/teacher/personalized-learning-plans/${planId}/goals/${goalId}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .expect(400)

    const added = await request(app)
      .post(`/api/v1/teacher/personalized-learning-plans/${planId}/goals`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        skill: 'other',
        description: 'Share an observation during a supported practice session.',
        metric: 'teacher_review',
        successCriteria: 'Teacher records a dated observation.',
      })
      .expect(200)
    const addedGoalId = added.body.data.goals[1].goalId as string
    await request(app)
      .delete(`/api/v1/teacher/personalized-learning-plans/${planId}/goals/${addedGoalId}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .expect(200)

    const measurable = await request(app)
      .post(`/api/v1/teacher/personalized-learning-plans/${planId}/goals`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        skill: 'vocabulary',
        description: 'Improve accuracy with recorded vocabulary practice.',
        metric: 'activity_accuracy',
        targetValue: 80,
        successCriteria: 'Reach the recorded accuracy target in vocabulary practice.',
      })
      .expect(200)
    const measurableGoalId = measurable.body.data.goals[1].goalId as string
    const withEvidenceSnapshot = await request(app)
      .get(`/api/v1/teacher/personalized-learning-plans/${planId}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .expect(200)
    expect(withEvidenceSnapshot.body.data.goals[1]).toMatchObject({
      baseline: { value: null, observations: 0, source: 'ActivityAttempt' },
      currentEvidence: { value: null, observations: 0, source: 'ActivityAttempt' },
      evidenceSufficient: false,
    })

    await request(app)
      .post(`/api/v1/teacher/personalized-learning-plans/${planId}/activate`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({})
      .expect(200)
    await request(app)
      .post(`/api/v1/teacher/personalized-learning-plans/${planId}/goals/${goalId}/review`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ status: 'achieved' })
      .expect(400)

    await request(app)
      .post(`/api/v1/teacher/personalized-learning-plans/${planId}/goals/${measurableGoalId}/review`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ status: 'achieved', notes: 'Reviewed the available records.' })
      .expect(422)
    await request(app)
      .post(`/api/v1/teacher/personalized-learning-plans/${planId}/goals/${measurableGoalId}/review`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ status: 'cancelled', notes: 'No comparable evidence is available.' })
      .expect(200)

    const review = await request(app)
      .post(`/api/v1/teacher/personalized-learning-plans/${planId}/goals/${goalId}/review`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ status: 'achieved', notes: 'Observed the goal during guided practice.' })
      .expect(200)
    expect(review.body.data.reviewHistory).toHaveLength(1)
    await request(app)
      .post(`/api/v1/teacher/personalized-learning-plans/${planId}/transition`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ status: 'completed' })
      .expect(200)

    const csv = await request(app)
      .get('/api/v1/teacher/personalized-learning-plans/export.csv?kind=plans')
      .set('Authorization', `Bearer ${owner.token}`)
      .expect(200)
    expect(csv.text).toContain("'=SUM(1,1) learning plan")
    expect(csv.text).not.toContain('Private note must not appear')
  })
})
