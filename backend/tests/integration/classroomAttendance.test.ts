import request from 'supertest'
import { createApp } from '../../src/app'
import { CurriculumClass } from '../../src/models/CurriculumClass'
import { School } from '../../src/models/School'
import { Student } from '../../src/models/Student'
import { Teacher } from '../../src/models/Teacher'
import { TeacherTeachingSession } from '../../src/models/TeacherTeachingSession'
import { ClassroomAttendanceSession } from '../../src/models/ClassroomAttendanceSession'
import { signToken } from '../../src/utils/jwt'
import { clearTestDatabase, connectTestDatabase, disconnectTestDatabase } from './dbTestUtils'

const app = createApp()

beforeAll(connectTestDatabase)
afterAll(disconnectTestDatabase)
afterEach(clearTestDatabase)

let schoolSequence = 0

async function seedAttendance() {
  const school = await School.create({
    name: 'Attendance Test School',
    code: `AT${String(++schoolSequence).padStart(6, '0')}`,
    passwordHash: 'test-school-password-hash',
    status: 'active',
  })
  const classroom = await CurriculumClass.create({
    grade: 1,
    name: 'Class 1',
    order: 1,
    status: 'active',
  })
  const otherClassroom = await CurriculumClass.create({
    grade: 2,
    name: 'Class 2',
    order: 2,
    status: 'active',
  })
  const teacher = await Teacher.create({
    schoolId: school._id,
    name: 'Attendance Teacher',
    email: `attendance${schoolSequence}@school.test`,
    passwordHash: 'test-hash',
    status: 'active',
    assignedClasses: [{
      classId: classroom._id,
      grade: 1,
      className: classroom.name,
      sectionName: '1A',
    }],
  })
  const students = await Student.create([
    {
      schoolId: school._id,
      teacherId: teacher._id,
      fullName: 'Ada Learner',
      rollNumber: '01',
      grade: 1,
      className: '1A',
      studentCode: 'ADA01',
      passwordHash: 'test-hash',
      status: 'active',
    },
    {
      schoolId: school._id,
      teacherId: teacher._id,
      fullName: '=SUM(1,2)',
      rollNumber: '02',
      grade: 1,
      className: '1A',
      studentCode: 'CSV02',
      passwordHash: 'test-hash',
      status: 'active',
    },
  ])
  const token = signToken({ sub: teacher._id.toString(), role: 'TEACHER', schoolId: school._id.toString() })
  return { school, classroom, otherClassroom, teacher, students, token }
}

describe('Teacher Classroom Attendance APIs', () => {
  it('loads only authorized rosters and snapshots historical eligibility', async () => {
    const seeded = await seedAttendance()
    const roster = await request(app)
      .get(`/api/teacher/classroom-attendance/roster?classId=${seeded.classroom._id}&sectionName=1A`)
      .set('Authorization', `Bearer ${seeded.token}`)
      .expect(200)
    expect(roster.body.data.students).toHaveLength(2)

    await request(app)
      .get(`/api/teacher/classroom-attendance/roster?classId=${seeded.otherClassroom._id}&sectionName=2A`)
      .set('Authorization', `Bearer ${seeded.token}`)
      .expect(403)

    const draft = await request(app)
      .post('/api/teacher/classroom-attendance/sessions')
      .set('Authorization', `Bearer ${seeded.token}`)
      .send({
        classId: seeded.classroom._id.toString(),
        sectionName: '1A',
        attendanceDate: '2026-12-03',
      })
      .expect(201)
    expect(draft.body.data.status).toBe('draft')
    expect(draft.body.data.records).toHaveLength(2)
    expect(draft.body.data.records.every((record: { status: string }) => record.status === 'unmarked')).toBe(true)

    await Student.create({
      schoolId: seeded.school._id,
      teacherId: seeded.teacher._id,
      fullName: 'New Student',
      rollNumber: '03',
      grade: 1,
      className: '1A',
      studentCode: 'NEW03',
      passwordHash: 'test-hash',
      status: 'active',
    })
    const repeat = await request(app)
      .post('/api/teacher/classroom-attendance/sessions')
      .set('Authorization', `Bearer ${seeded.token}`)
      .send({
        classId: seeded.classroom._id.toString(),
        sectionName: '1A',
        attendanceDate: '2026-12-03',
      })
      .expect(201)
    expect(repeat.body.data.id).toBe(draft.body.data.id)
    expect(repeat.body.data.eligibleRoster).toHaveLength(2)
  })

  it('requires saved revisions, blocks cross-owner updates, and atomically finalizes', async () => {
    const seeded = await seedAttendance()
    const draft = await request(app)
      .post('/api/teacher/classroom-attendance/sessions')
      .set('Authorization', `Bearer ${seeded.token}`)
      .send({ classId: seeded.classroom._id.toString(), sectionName: '1A', attendanceDate: '2026-12-03' })
      .expect(201)

    await request(app)
      .patch(`/api/teacher/classroom-attendance/sessions/${draft.body.data.id}/records`)
      .set('Authorization', `Bearer ${seeded.token}`)
      .send({ revision: draft.body.data.revision + 99, records: [] })
      .expect(409)

    const records = draft.body.data.records.map((record: { studentId: string }, index: number) => ({
      studentId: record.studentId,
      status: index === 0 ? 'present' : 'absent',
      note: index === 0 ? 'Talkora lesson completed together' : '',
    }))
    await request(app)
      .patch(`/api/teacher/classroom-attendance/sessions/${draft.body.data.id}/records`)
      .set('Authorization', `Bearer ${seeded.token}`)
      .send({ revision: draft.body.data.revision, records })
      .expect(200)

    const stale = await request(app)
      .post(`/api/teacher/classroom-attendance/sessions/${draft.body.data.id}/finalize`)
      .set('Authorization', `Bearer ${seeded.token}`)
      .send({ revision: draft.body.data.revision })
      .expect(409)
    expect(stale.body.success).toBe(false)

    const saved = await request(app)
      .get(`/api/teacher/classroom-attendance/sessions/${draft.body.data.id}`)
      .set('Authorization', `Bearer ${seeded.token}`)
      .expect(200)
    const finalized = await request(app)
      .post(`/api/teacher/classroom-attendance/sessions/${draft.body.data.id}/finalize`)
      .set('Authorization', `Bearer ${seeded.token}`)
      .send({ revision: saved.body.data.revision })
      .expect(200)
    expect(finalized.body.data.status).toBe('finalized')

    await request(app)
      .get(`/api/teacher/classroom-attendance/sessions/${draft.body.data.id}`)
      .set('Authorization', `Bearer ${signToken({ sub: seeded.school._id.toString(), role: 'SCHOOL_ADMIN', schoolId: seeded.school._id.toString() })}`)
      .expect(403)
  })

  it('links only authorized teaching sessions and plans', async () => {
    const seeded = await seedAttendance()
    const teachingSession = await TeacherTeachingSession.create({
      schoolId: seeded.school._id,
      teacherId: seeded.teacher._id,
      classId: seeded.classroom._id,
      grade: 1,
      className: seeded.classroom.name,
      sectionName: '1A',
      levelId: seeded.classroom._id,
      lessonId: seeded.classroom._id,
      status: 'active',
      reportedCoverage: false,
      startedAt: new Date('2026-12-03T09:00:00.000Z'),
    })
    const linked = await request(app)
      .post('/api/teacher/classroom-attendance/sessions')
      .set('Authorization', `Bearer ${seeded.token}`)
      .send({
        classId: seeded.classroom._id.toString(),
        sectionName: '1A',
        attendanceDate: '2026-12-03',
        teachingSessionId: teachingSession._id.toString(),
      })
      .expect(201)
    expect(linked.body.data.teachingSessionId).toBe(teachingSession._id.toString())

    await request(app)
      .post('/api/teacher/classroom-attendance/sessions')
      .set('Authorization', `Bearer ${seeded.token}`)
      .send({
        classId: seeded.classroom._id.toString(),
        sectionName: '1A',
        attendanceDate: '2026-12-03',
        teachingSessionId: '64b000000000000000000099',
      })
      .expect(400)
  })

  it('includes only finalized records in analytics and safely exports CSV', async () => {
    const seeded = await seedAttendance()
    const draft = await request(app)
      .post('/api/teacher/classroom-attendance/sessions')
      .set('Authorization', `Bearer ${seeded.token}`)
      .send({ classId: seeded.classroom._id.toString(), sectionName: '1A', attendanceDate: '2026-12-03' })
      .expect(201)
    const records = draft.body.data.records.map((record: { studentId: string }, index: number) => ({
      studentId: record.studentId,
      status: index === 0 ? 'present' : 'late',
    }))
    await request(app)
      .patch(`/api/teacher/classroom-attendance/sessions/${draft.body.data.id}/records`)
      .set('Authorization', `Bearer ${seeded.token}`)
      .send({ revision: 0, records })
      .expect(200)
    await request(app)
      .post(`/api/teacher/classroom-attendance/sessions/${draft.body.data.id}/finalize`)
      .set('Authorization', `Bearer ${seeded.token}`)
      .send({ revision: 1 })
      .expect(200)

    const analytics = await request(app)
      .get('/api/teacher/classroom-attendance/analytics')
      .set('Authorization', `Bearer ${seeded.token}`)
      .expect(200)
    expect(analytics.body.data.sessionsIncluded).toBe(1)
    expect(analytics.body.data.totals.attendanceRate).toBe(100)

    const csv = await request(app)
      .get(`/api/teacher/classroom-attendance/export?id=${draft.body.data.id}`)
      .set('Authorization', `Bearer ${seeded.token}`)
      .expect(200)
    expect(csv.headers['content-type']).toContain('text/csv')
    expect(csv.text).not.toContain('\n=SUM')
    expect(csv.text).toContain("'=SUM(1,2)")

    expect(await ClassroomAttendanceSession.countDocuments({ schoolId: seeded.school._id })).toBe(1)
  })
})
