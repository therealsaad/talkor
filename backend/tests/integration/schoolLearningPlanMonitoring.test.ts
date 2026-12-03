import request from 'supertest'
import { Types } from 'mongoose'
import { createApp } from '../../src/app'
import { AcademicIntervention } from '../../src/models/AcademicIntervention'
import { PersonalizedLearningPlan } from '../../src/models/PersonalizedLearningPlan'
import { School } from '../../src/models/School'
import { Student } from '../../src/models/Student'
import { Teacher } from '../../src/models/Teacher'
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
    name: 'Plan Monitoring Test School',
    code: `MON${String(++schoolSequence).padStart(5, '0')}`,
    passwordHash: await hashPassword('test-school-password'),
    status: 'active',
  })
}

async function seedTeacher(schoolId: Types.ObjectId, role: 'TEACHER' | 'SCHOOL_ADMIN' = 'TEACHER') {
  const teacher = await Teacher.create({
    schoolId,
    name: role === 'SCHOOL_ADMIN' ? 'Monitoring Admin' : 'Monitoring Teacher',
    email: `monitoring-${schoolSequence}-${role.toLowerCase()}@talkora.test`,
    passwordHash: await hashPassword('test-password'),
    role: 'TEACHER',
    status: 'active',
    teacherScope: 'SCHOOL',
    assignedClasses: [],
  })
  return {
    teacher,
    token: signToken({ sub: teacher._id.toString(), role, schoolId: schoolId.toString() }),
  }
}

async function seedStudent(schoolId: Types.ObjectId, fullName: string) {
  return Student.create({
    schoolId,
    fullName,
    rollNumber: `R${schoolSequence}`,
    passwordHash: await hashPassword('test-student-pin'),
    grade: 4,
    className: 'Room Blue',
    avatarType: 'BOY',
    status: 'active',
  })
}

async function seedPlan(input: {
  schoolId: Types.ObjectId
  teacherId: Types.ObjectId
  studentId: Types.ObjectId
  title: string
  status: 'draft' | 'active'
  reviewAt: Date
  targetAt: Date
}) {
  const now = new Date()
  return PersonalizedLearningPlan.create({
    ...input,
    grade: 4,
    className: 'Room Blue',
    learningObjective: 'Strengthen reading confidence through guided practice.',
    teacherNotes: 'Private teacher notes must not appear in reports.',
    startAt: new Date(now.getTime() - 86400000),
    goals: [{
      goalId: `goal-${input.title}`,
      skill: 'reading',
      description: 'Read a short passage with teacher support.',
      metric: 'teacher_review',
      successCriteria: 'Record a dated teacher review.',
      baseline: { observations: 0, source: 'TeacherReview', recordedAt: now },
      status: 'in_progress',
      activityIds: [],
      assignmentIds: [],
      reviewHistory: [],
    }],
  })
}

describe('school learning plan monitoring', () => {
  test('keeps metrics distinct, scopes administrator reads to school, and exports safe summaries', async () => {
    const school = await seedSchool()
    const otherSchool = await seedSchool()
    const teacher = await seedTeacher(school._id)
    const admin = await seedTeacher(school._id, 'SCHOOL_ADMIN')
    const otherAdmin = await seedTeacher(otherSchool._id, 'SCHOOL_ADMIN')
    const student = await seedStudent(school._id, 'Monitoring Student')
    const otherStudent = await seedStudent(otherSchool._id, 'Other School Student')
    const now = Date.now()
    const overdueReviewPlan = await seedPlan({
      schoolId: school._id,
      teacherId: teacher.teacher._id,
      studentId: student._id,
      title: '=SUM(1,1) Review Plan',
      status: 'active',
      reviewAt: new Date(now - 86400000),
      targetAt: new Date(now + 86400000),
    })
    await seedPlan({
      schoolId: school._id,
      teacherId: teacher.teacher._id,
      studentId: student._id,
      title: 'Overdue Target Plan',
      status: 'active',
      reviewAt: new Date(now + 86400000),
      targetAt: new Date(now - 86400000),
    })
    await seedPlan({
      schoolId: otherSchool._id,
      teacherId: otherAdmin.teacher._id,
      studentId: otherStudent._id,
      title: 'Other School Plan',
      status: 'active',
      reviewAt: new Date(now - 86400000),
      targetAt: new Date(now - 86400000),
    })
    await PersonalizedLearningPlan.create({
      schoolId: school._id,
      teacherId: teacher.teacher._id,
      studentId: student._id,
      grade: 4,
      className: 'Room Blue',
      title: 'Draft Plan',
      learningObjective: 'Prepare a guided reading session.',
      status: 'draft',
      startAt: new Date(now),
      reviewAt: new Date(now + 86400000),
      targetAt: new Date(now + 2 * 86400000),
      goals: [{
        goalId: 'draft-goal',
        skill: 'reading',
        description: 'Join a guided reading session.',
        metric: 'teacher_review',
        successCriteria: 'Teacher records participation.',
        baseline: { observations: 0, source: 'TeacherReview', recordedAt: new Date(now) },
        status: 'not_started',
        activityIds: [],
        assignmentIds: [],
        reviewHistory: [],
      }],
    })
    await AcademicIntervention.create({
      schoolId: school._id,
      createdBy: teacher.teacher._id,
      teacherId: teacher.teacher._id,
      studentId: student._id,
      grade: 4,
      className: 'Room Blue',
      concern: 'Reading practice support',
      recommendedPractice: 'Use guided short passages.',
      reviewAt: new Date(now + 86400000),
      status: 'monitoring',
      notes: 'Teacher recorded a follow-up discussion.',
    })

    await request(app).get('/api/v1/school/learning-plan-monitoring/summary').expect(401)
    await request(app)
      .get('/api/v1/school/learning-plan-monitoring/summary')
      .set('Authorization', `Bearer ${teacher.token}`)
      .expect(403)

    const summary = await request(app)
      .get('/api/v1/school/learning-plan-monitoring/summary')
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200)
    expect(summary.body.data).toMatchObject({
      studentsWithActivePlans: 1,
      activePlans: 2,
      draftPlans: 1,
      overdueReviews: 1,
      overdueTargets: 1,
      studentsWithInsufficientEvidence: 1,
      activeInterventions: 1,
    })

    const plans = await request(app)
      .get('/api/v1/school/learning-plan-monitoring/plans')
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200)
    expect(plans.body.data.pagination.total).toBe(3)
    expect(plans.body.data.rows.map((row: { title: string }) => row.title)).not.toContain('Other School Plan')

    const detail = await request(app)
      .get(`/api/v1/school/learning-plan-monitoring/plans/${overdueReviewPlan._id}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200)
    expect(detail.body.data.teacherRecommendations).toBe('')
    expect(detail.body.data.goals[0].description).toBe('Read a short passage with teacher support.')
    expect(JSON.stringify(detail.body.data)).not.toContain('Private teacher notes')

    await request(app)
      .get(`/api/v1/school/learning-plan-monitoring/plans/${overdueReviewPlan._id}`)
      .set('Authorization', `Bearer ${otherAdmin.token}`)
      .expect(404)
    await request(app)
      .post(`/api/v1/school/learning-plan-monitoring/plans/${overdueReviewPlan._id}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'completed' })
      .expect(404)

    const interventions = await request(app)
      .get('/api/v1/school/learning-plan-monitoring/interventions')
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200)
    expect(interventions.body.data.rows).toHaveLength(1)
    expect(interventions.body.data.rows[0].recordedOutcomeOrNotes).toBe('Teacher recorded a follow-up discussion.')

    const csv = await request(app)
      .get('/api/v1/school/learning-plan-monitoring/export.csv?kind=plans')
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200)
    expect(csv.text).toContain("'=SUM(1,1) Review Plan")
    expect(csv.text).not.toContain('Private teacher notes')
    expect(csv.text).not.toContain('Other School Plan')
  })
})
