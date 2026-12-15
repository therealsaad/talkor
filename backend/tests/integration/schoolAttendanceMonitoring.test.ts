import request from 'supertest'
import { createApp } from '../../src/app'
import { ClassroomAttendanceSession } from '../../src/models/ClassroomAttendanceSession'
import { CurriculumClass } from '../../src/models/CurriculumClass'
import { School } from '../../src/models/School'
import { Student } from '../../src/models/Student'
import { Teacher } from '../../src/models/Teacher'
import { signToken } from '../../src/utils/jwt'
import { clearTestDatabase, connectTestDatabase, disconnectTestDatabase } from './dbTestUtils'

const app = createApp()

beforeAll(connectTestDatabase)
afterAll(disconnectTestDatabase)
afterEach(clearTestDatabase)

let sequence = 0

async function seed() {
  const school = await School.create({
    name: 'Attendance Monitoring School',
    code: `SAM${String(++sequence).padStart(6, '0')}`,
    passwordHash: 'test-hash',
    status: 'active',
  })
  const otherSchool = await School.create({
    name: 'Other Attendance School',
    code: `SAO${String(++sequence).padStart(6, '0')}`,
    passwordHash: 'test-hash',
    status: 'active',
  })
  const klass = await CurriculumClass.create({ grade: 1, name: 'Class 1', order: 1, status: 'active' })
  const teacher = await Teacher.create({
    schoolId: school._id,
    name: 'Monitoring Teacher',
    email: `monitoring${sequence}@school.test`,
    passwordHash: 'test-hash',
    status: 'active',
    assignedClasses: [{ classId: klass._id, grade: 1, className: klass.name, sectionName: '1A' }],
  })
  const student = await Student.create({
    schoolId: school._id,
    teacherId: teacher._id,
    fullName: 'Attendance Student',
    rollNumber: '01',
    grade: 1,
    className: '1A',
    passwordHash: 'test-hash',
    status: 'active',
  })
  const finalized = await ClassroomAttendanceSession.create({
    schoolId: school._id,
    teacherId: teacher._id,
    classId: klass._id,
    grade: 1,
    className: klass.name,
    sectionName: '1A',
    attendanceDate: new Date('2026-12-03T00:00:00.000Z'),
    status: 'finalized',
    attendanceKey: `school:${school._id}:finalized`,
    revision: 1,
    eligibleRoster: [{ studentId: student._id, fullName: student.fullName, rollNumber: student.rollNumber }],
    records: [{
      studentId: student._id,
      fullName: student.fullName,
      rollNumber: student.rollNumber,
      status: 'late',
      note: 'Arrived after opening',
      recordedAt: new Date(),
      updatedAt: new Date(),
    }],
    finalizedAt: new Date(),
  })
  await ClassroomAttendanceSession.create({
    schoolId: school._id,
    teacherId: teacher._id,
    classId: klass._id,
    grade: 1,
    className: klass.name,
    sectionName: '1A',
    attendanceDate: new Date('2026-12-03T00:00:00.000Z'),
    status: 'draft',
    attendanceKey: `school:${school._id}:draft`,
    revision: 0,
    eligibleRoster: [{ studentId: student._id, fullName: student.fullName, rollNumber: student.rollNumber }],
    records: [{
      studentId: student._id,
      fullName: student.fullName,
      rollNumber: student.rollNumber,
      status: 'unmarked',
      recordedAt: new Date(),
      updatedAt: new Date(),
    }],
  })
  const adminToken = signToken({ sub: school._id.toString(), role: 'SCHOOL_ADMIN', schoolId: school._id.toString() })
  const otherAdminToken = signToken({ sub: otherSchool._id.toString(), role: 'SCHOOL_ADMIN', schoolId: otherSchool._id.toString() })
  const teacherToken = signToken({ sub: teacher._id.toString(), role: 'TEACHER', schoolId: school._id.toString() })
  return { school, otherSchool, klass, teacher, student, finalized, adminToken, otherAdminToken, teacherToken }
}

describe('School Attendance Monitoring', () => {
  it('returns finalized and draft totals only from the signed-in school', async () => {
    const seeded = await seed()
    const overview = await request(app)
      .get('/api/schools/attendance-monitoring/overview')
      .set('Authorization', `Bearer ${seeded.adminToken}`)
      .expect(200)
    expect(overview.body.data.totals.finalizedSessions).toBe(1)
    expect(overview.body.data.totals.pendingSessions).toBe(1)
    expect(overview.body.data.totals.late).toBe(1)
    expect(overview.body.data.totals.attendanceRate).toBe(100)
    expect(overview.body.data.totals.uniqueStudents).toBe(1)

    const other = await request(app)
      .get('/api/schools/attendance-monitoring/overview')
      .set('Authorization', `Bearer ${seeded.otherAdminToken}`)
      .expect(200)
    expect(other.body.data.totals.finalizedSessions).toBe(0)

    await request(app)
      .get('/api/schools/attendance-monitoring/overview')
      .set('Authorization', `Bearer ${seeded.teacherToken}`)
      .expect(403)
  })

  it('provides class detail, student history and safe CSV authorization', async () => {
    const seeded = await seed()
    const detail = await request(app)
      .get(`/api/schools/attendance-monitoring/sessions/${seeded.finalized._id}`)
      .set('Authorization', `Bearer ${seeded.adminToken}`)
      .expect(200)
    expect(detail.body.data.records[0].status).toBe('late')
    expect(detail.body.data.records[0].fullName).toBe('Attendance Student')

    const student = await request(app)
      .get(`/api/schools/attendance-monitoring/students/${seeded.student._id}`)
      .set('Authorization', `Bearer ${seeded.adminToken}`)
      .expect(200)
    expect(student.body.data.history).toHaveLength(1)
    expect(student.body.data.history[0].status).toBe('late')

    const csv = await request(app)
      .get('/api/schools/attendance-monitoring/export.csv')
      .set('Authorization', `Bearer ${seeded.adminToken}`)
      .expect(200)
    expect(csv.headers['content-type']).toContain('text/csv')

    await request(app)
      .get('/api/schools/attendance-monitoring/export.csv')
      .set('Authorization', `Bearer ${seeded.otherAdminToken}`)
      .expect(200)

    await request(app)
      .get(`/api/schools/attendance-monitoring/sessions/${seeded.finalized._id}`)
      .set('Authorization', `Bearer ${seeded.teacherToken}`)
      .expect(403)
  })

  it('supports finalized-only, date, section and attendance status filters', async () => {
    const seeded = await seed()
    const filtered = await request(app)
      .get('/api/schools/attendance-monitoring/overview')
      .query({
        from: '2026-12-03',
        to: '2026-12-03',
        grade: 1,
        sectionName: '1A',
        sessionStatus: 'finalized',
        attendanceStatus: 'late',
      })
      .set('Authorization', `Bearer ${seeded.adminToken}`)
      .expect(200)
    expect(filtered.body.data.totals.finalizedSessions).toBe(1)
    expect(filtered.body.data.totals.late).toBe(1)

    await request(app)
      .get('/api/schools/attendance-monitoring/overview')
      .query({ attendanceStatus: 'present' })
      .set('Authorization', `Bearer ${seeded.adminToken}`)
      .expect(200)
  })

  it('accepts date-only dashboard ranges and reports timestamp validation paths', async () => {
    const seeded = await seed()
    const timestampRange = await request(app)
      .get('/api/schools/attendance-monitoring/overview')
      .query({
        grade: 3,
        division: 'A',
        from: '2026-11-10T00:00:00.000Z',
        to: '2026-12-09T10:00:00.000Z',
      })
      .set('Authorization', `Bearer ${seeded.adminToken}`)
      .expect(400)

    expect(timestampRange.body.error.message).toBe('Request validation failed')
    expect(timestampRange.body.error.details.map((issue: { path: string[] }) => issue.path.join('.')))
      .toEqual(expect.arrayContaining(['query.from', 'query.to']))

    const dateRange = await request(app)
      .get('/api/schools/attendance-monitoring/overview')
      .query({ grade: 3, division: 'A', from: '2026-11-10', to: '2026-12-09' })
      .set('Authorization', `Bearer ${seeded.adminToken}`)
      .expect(200)
    expect(dateRange.body.data.filters).toMatchObject({
      grade: 3,
      division: 'A',
      from: '2026-11-10',
      to: '2026-12-09',
    })
  })

  it('filters attendance by the requested grade and division within the current school', async () => {
    const seeded = await seed()
    const otherTeacher = await Teacher.create({
      schoolId: seeded.otherSchool._id,
      name: 'External Attendance Teacher',
      email: `external-attendance${sequence}@school.test`,
      passwordHash: 'test-hash',
      status: 'active',
    })
    const otherStudent = await Student.create({
      schoolId: seeded.otherSchool._id,
      fullName: 'External Attendance Student',
      rollNumber: '02',
      grade: 1,
      className: '1A',
      passwordHash: 'test-hash',
      status: 'active',
    })
    const createSession = (
      division: 'A' | 'B',
      schoolId: typeof seeded.school._id,
      teacherId: typeof seeded.teacher._id,
      studentId: typeof seeded.student._id,
      status: 'present' | 'absent',
      attendanceKey: string,
    ) => ({
      schoolId,
      teacherId,
      classId: seeded.klass._id,
      grade: 1,
      className: seeded.klass.name,
      sectionName: '1A',
      division,
      attendanceDate: new Date('2026-12-03T00:00:00.000Z'),
      status: 'finalized' as const,
      attendanceKey,
      revision: 1,
      eligibleRoster: [{ studentId, fullName: 'Division learner', rollNumber: '01' }],
      records: [{
        studentId,
        fullName: 'Division learner',
        rollNumber: '01',
        status,
        note: '',
        recordedAt: new Date(),
        updatedAt: new Date(),
      }],
      finalizedAt: new Date(),
    })
    await ClassroomAttendanceSession.create([
      createSession('A', seeded.school._id, seeded.teacher._id, seeded.student._id, 'present', `division-a-${sequence}`),
      createSession('B', seeded.school._id, seeded.teacher._id, seeded.student._id, 'absent', `division-b-${sequence}`),
      createSession('A', seeded.otherSchool._id, otherTeacher._id, otherStudent._id, 'absent', `external-a-${sequence}`),
    ])

    const divisionA = await request(app)
      .get('/api/schools/attendance-monitoring/overview')
      .query({ grade: 1, division: 'A' })
      .set('Authorization', `Bearer ${seeded.adminToken}`)
      .expect(200)

    expect(divisionA.body.data.sessions).toHaveLength(1)
    expect(divisionA.body.data.sessions[0].division).toBe('A')
    expect(divisionA.body.data.totals.finalizedSessions).toBe(1)
    expect(divisionA.body.data.totals.present).toBe(1)
    expect(divisionA.body.data.totals.absent).toBe(0)
  })
})
