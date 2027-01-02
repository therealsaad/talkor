import { env } from '../../src/config/env'
import request from 'supertest'
import { Types } from 'mongoose'
import { createApp } from '../../src/app'
import { KGClassAssignment } from '../../src/models/KGClassAssignment'
import { School } from '../../src/models/School'
import { Student } from '../../src/models/Student'
import { Teacher } from '../../src/models/Teacher'
import { SchoolAuditEvent } from '../../src/models/SchoolAuditEvent'
import { CurriculumClass } from '../../src/models/CurriculumClass'
import { Level } from '../../src/models/Level'
import { TeacherInvitationEmailService } from '../../src/services/teacher-invitation-email.service'
import { assertKGClassLock, withKGClassLock } from '../../src/services/kg-class-assignment.service'
import { comparePassword, hashPassword } from '../../src/utils/password'
import { signToken } from '../../src/utils/jwt'
import { clearTestDatabase, connectReplicaSetTestDatabase, disconnectTestDatabase } from './dbTestUtils'

const app = createApp()

beforeAll(async () => connectReplicaSetTestDatabase())
afterAll(async () => disconnectTestDatabase())
afterEach(async () => {
  jest.restoreAllMocks()
  await clearTestDatabase()
})

async function seedSchool(code = `KG${Date.now().toString().slice(-6)}`) {
  const school = await School.create({
    name: 'KG Test School', code, passwordHash: await hashPassword('school-password'), status: 'active',
  })
  return school
}

type TeacherFixture = {
  schoolId: Types.ObjectId
  name: string
  email: string
  passwordHash?: string
  status?: 'pending' | 'active' | 'suspended'
  teacherScope?: 'SCHOOL' | 'KG_A'
}

async function createTeacher(input: TeacherFixture) {
  return Teacher.create({
    ...input,
    passwordHash: input.passwordHash ?? await hashPassword('teacher-fixture-password-123'),
  })
}

describe('KG teacher access and account setup', () => {
  it('requires a password hash for active teacher records but permits pending invitation records', async () => {
    const school = await seedSchool()
    await expect(Teacher.create({
      schoolId: school._id, name: 'Invalid active teacher', email: 'invalid-active@school.test', status: 'active',
    })).rejects.toMatchObject({ name: 'ValidationError' })
    await expect(Teacher.create({
      schoolId: school._id, name: 'Pending teacher', email: 'pending@school.test', status: 'pending',
    })).resolves.toMatchObject({ status: 'pending' })
  })

  it('limits the KG teacher roster to the assigned class and rejects other class and school IDs', async () => {
    const school = await seedSchool()
    const otherSchool = await seedSchool(`OT${Date.now().toString().slice(-6)}`)
    const legacyTeacher = await createTeacher({
      schoolId: school._id, name: 'Legacy teacher', email: 'legacy@school.test', status: 'active',
    })
    const kgTeacher = await createTeacher({
      schoolId: school._id, name: 'KG teacher', email: 'kg@school.test', status: 'active', teacherScope: 'KG_A',
    })
    const kgStudent = await Student.create({
      schoolId: school._id, teacherId: kgTeacher._id, fullName: 'KG Learner', rollNumber: '1',
      grade: 0, className: 'KG-A', passwordHash: await hashPassword('KG01'), avatarType: 'BOY',
    })
    const studentAssignedToAnotherTeacher = await Student.create({
      schoolId: school._id, teacherId: legacyTeacher._id, fullName: 'Other KG Learner', rollNumber: '2',
      grade: 0, className: 'KG-A', passwordHash: await hashPassword('KG03'), avatarType: 'GIRL',
    })
    const otherClassStudent = await Student.create({
      schoolId: school._id, teacherId: kgTeacher._id, fullName: 'Grade One Learner', rollNumber: '1',
      grade: 1, className: '1A', passwordHash: await hashPassword('G101'), avatarType: 'GIRL',
    })
    const crossSchoolStudent = await Student.create({
      schoolId: otherSchool._id, fullName: 'Other School Learner', rollNumber: '1',
      grade: 0, className: 'KG-A', passwordHash: await hashPassword('KG02'), avatarType: 'BOY',
    })
    await KGClassAssignment.create({ schoolId: school._id, grade: 0, className: 'KG-A', primaryTeacherId: kgTeacher._id })
    const token = signToken({ sub: kgTeacher._id.toString(), role: 'TEACHER', schoolId: school._id.toString() })

    const roster = await request(app).get('/api/kg-teacher/dashboard').set('Authorization', `Bearer ${token}`).expect(200)
    expect(roster.body.data.students.map((student: { id: string }) => student.id)).toEqual([kgStudent._id.toString()])
    await request(app).get(`/api/kg-teacher/students/${kgStudent._id}`).set('Authorization', `Bearer ${token}`).expect(200)
    await request(app).get(`/api/kg-teacher/students/${studentAssignedToAnotherTeacher._id}`).set('Authorization', `Bearer ${token}`).expect(404)
    await request(app).get(`/api/kg-teacher/students/${otherClassStudent._id}`).set('Authorization', `Bearer ${token}`).expect(404)
    await request(app).get(`/api/kg-teacher/students/${crossSchoolStudent._id}`).set('Authorization', `Bearer ${token}`).expect(404)
    await request(app).post(`/api/kg-teacher/students/${otherClassStudent._id}/reset-pin`).send({ confirmed: true }).set('Authorization', `Bearer ${token}`).expect(404)

    const ordinaryTeacher = await createTeacher({
      schoolId: school._id, name: 'Ordinary teacher', email: 'ordinary@school.test', status: 'active',
    })
    const ordinaryToken = signToken({ sub: ordinaryTeacher._id.toString(), role: 'TEACHER', schoolId: school._id.toString() })
    await request(app).get('/api/kg-teacher/dashboard').set('Authorization', `Bearer ${ordinaryToken}`).expect(403)
  })

  it('previews existing KG-A records without writes and applies an idempotent school-scoped migration', async () => {
    const school = await seedSchool()
    const otherSchool = await seedSchool(`OT${Date.now().toString().slice(-6)}`)
    const targetTeacher = await createTeacher({
      schoolId: school._id, name: 'Official KG teacher', email: 'official-migration@school.test',
      status: 'active', teacherScope: 'KG_A',
    })
    const unrelatedTeacher = await createTeacher({
      schoolId: school._id, name: 'Regular teacher', email: 'regular-migration@school.test', status: 'active',
    })
    const otherSchoolTeacher = await createTeacher({
      schoolId: otherSchool._id, name: 'Other school KG teacher', email: 'other-migration@school.test',
      status: 'active', teacherScope: 'KG_A',
    })
    const passwordHash = await hashPassword('MIGRATE01')
    const unassigned = await Student.create({
      schoolId: school._id, fullName: 'Unassigned KG learner', rollNumber: '1',
      grade: 0, className: 'KG-A', passwordHash, avatarType: 'BOY',
    })
    const assignedElsewhere = await Student.create({
      schoolId: school._id, teacherId: unrelatedTeacher._id, fullName: 'Regular teacher KG learner',
      rollNumber: '2', grade: 0, className: 'KG-A', passwordHash, avatarType: 'GIRL',
    })
    const invalidClass = await Student.create({
      schoolId: school._id, fullName: 'Unclassified kindergarten record', rollNumber: '3',
      grade: 0, className: 'KG-B', passwordHash, avatarType: 'BOY',
    })
    const otherSchoolStudent = await Student.create({
      schoolId: otherSchool._id, teacherId: otherSchoolTeacher._id, fullName: 'Other school KG learner',
      rollNumber: '1', grade: 0, className: 'KG-A', passwordHash, avatarType: 'GIRL',
    })
    const adminToken = signToken({ sub: school._id.toString(), role: 'SCHOOL_ADMIN', schoolId: school._id.toString() })
    const previewUrl = `/api/schools/kg-a-class/roster-migration/preview?targetTeacherId=${targetTeacher._id}&reassignAssignedStudents=false`

    await request(app).get('/api/schools/kg-a-class').set('Authorization', `Bearer ${adminToken}`).expect(200)
    const preview = await request(app).get(previewUrl).set('Authorization', `Bearer ${adminToken}`).expect(200)
    expect(preview.body.data).toMatchObject({
      totalStudents: 2,
      alreadyAssignedCount: 0,
      unassignedCount: 1,
      assignedElsewhereCount: 1,
      invalidRecordCount: 1,
      plannedCount: 1,
    })
    expect(preview.body.data.invalidRecords[0].id).toBe(invalidClass._id.toString())
    expect(await KGClassAssignment.countDocuments({ schoolId: school._id })).toBe(0)
    expect((await Student.findById(unassigned._id))?.teacherId).toBeUndefined()
    expect((await Student.findById(assignedElsewhere._id))?.teacherId?.toString()).toBe(unrelatedTeacher._id.toString())

    await Student.updateOne({ _id: unassigned._id }, { $set: { fullName: 'Updated unassigned KG learner' } })
    await request(app).put('/api/schools/kg-a-class/teacher')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        teacherId: targetTeacher._id.toString(),
        reassignAssignedStudents: false,
        previewToken: preview.body.data.previewToken,
      }).expect(409)
    expect((await Student.findById(unassigned._id))?.teacherId).toBeUndefined()

    const refreshedPreview = await request(app).get(previewUrl)
      .set('Authorization', `Bearer ${adminToken}`).expect(200)
    const firstApply = await request(app).put('/api/schools/kg-a-class/teacher')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        teacherId: targetTeacher._id.toString(),
        reassignAssignedStudents: false,
        previewToken: refreshedPreview.body.data.previewToken,
      }).expect(200)
    expect(firstApply.body.data.migration).toMatchObject({
      applied: true, assignedCount: 1, skippedAssignedElsewhereCount: 1, invalidRecordCount: 1,
    })
    expect((await Student.findById(unassigned._id))?.teacherId?.toString()).toBe(targetTeacher._id.toString())
    expect((await Student.findById(assignedElsewhere._id))?.teacherId?.toString()).toBe(unrelatedTeacher._id.toString())
    expect((await Student.findById(otherSchoolStudent._id))?.teacherId?.toString()).toBe(otherSchoolTeacher._id.toString())
    expect(await KGClassAssignment.countDocuments({ schoolId: otherSchool._id })).toBe(0)
    const replay = await request(app).put('/api/schools/kg-a-class/teacher')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        teacherId: targetTeacher._id.toString(),
        reassignAssignedStudents: false,
        previewToken: refreshedPreview.body.data.previewToken,
      }).expect(200)
    expect(replay.body.data.migration).toEqual(firstApply.body.data.migration)
    expect((await Student.findById(unassigned._id).select('+kgAssignmentHistory'))?.kgAssignmentHistory).toHaveLength(1)
    await Student.updateOne({ _id: unassigned._id }, { $set: { fullName: 'Changed after migration' } })
    await request(app).put('/api/schools/kg-a-class/teacher')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        teacherId: targetTeacher._id.toString(),
        reassignAssignedStudents: false,
        previewToken: refreshedPreview.body.data.previewToken,
      }).expect(409)
    await request(app).patch(`/api/students/${assignedElsewhere._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ fullName: 'Edited unrelated KG learner', grade: 0, className: 'KG-A' }).expect(200)
    await request(app).patch(`/api/students/${assignedElsewhere._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ teacherId: targetTeacher._id.toString() }).expect(409)

    const reassignPreview = await request(app)
      .get(`/api/schools/kg-a-class/roster-migration/preview?targetTeacherId=${targetTeacher._id}&reassignAssignedStudents=true`)
      .set('Authorization', `Bearer ${adminToken}`).expect(200)
    expect(reassignPreview.body.data.plannedCount).toBe(1)
    await request(app).put('/api/schools/kg-a-class/teacher')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        teacherId: targetTeacher._id.toString(),
        reassignAssignedStudents: true,
        previewToken: reassignPreview.body.data.previewToken,
      }).expect(200)
    const historyStudent = await Student.findById(assignedElsewhere._id).select('+kgAssignmentHistory')
    expect(historyStudent?.teacherId?.toString()).toBe(targetTeacher._id.toString())
    expect(historyStudent?.kgAssignmentHistory).toHaveLength(1)
    expect(await SchoolAuditEvent.countDocuments({
      schoolId: school._id, action: 'kg_student_assignment_migrated',
    })).toBe(2)

    const idempotentPreview = await request(app)
      .get(`/api/schools/kg-a-class/roster-migration/preview?targetTeacherId=${targetTeacher._id}&reassignAssignedStudents=true`)
      .set('Authorization', `Bearer ${adminToken}`).expect(200)
    expect(idempotentPreview.body.data.plannedCount).toBe(0)
    await request(app).put('/api/schools/kg-a-class/teacher')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        teacherId: targetTeacher._id.toString(),
        reassignAssignedStudents: true,
        previewToken: idempotentPreview.body.data.previewToken,
      }).expect(200)
    expect((await Student.findById(assignedElsewhere._id).select('+kgAssignmentHistory'))?.kgAssignmentHistory).toHaveLength(1)
    expect(await SchoolAuditEvent.countDocuments({
      schoolId: school._id, action: 'kg_student_assignment_migrated',
    })).toBe(2)
  })

  it('requires an active same-school KG teacher and restricts migration controls to principals', async () => {
    const school = await seedSchool()
    const otherSchool = await seedSchool(`OT${Date.now().toString().slice(-6)}`)
    const foreignTeacher = await createTeacher({
      schoolId: otherSchool._id, name: 'Foreign KG teacher', email: 'foreign-kg@school.test',
      status: 'active', teacherScope: 'KG_A',
    })
    const regularTeacher = await createTeacher({
      schoolId: school._id, name: 'Regular teacher', email: 'regular-control@school.test', status: 'active',
    })
    const adminToken = signToken({ sub: school._id.toString(), role: 'SCHOOL_ADMIN', schoolId: school._id.toString() })
    const regularToken = signToken({ sub: regularTeacher._id.toString(), role: 'TEACHER', schoolId: school._id.toString() })

    await request(app)
      .get(`/api/schools/kg-a-class/roster-migration/preview?targetTeacherId=${foreignTeacher._id}&reassignAssignedStudents=false`)
      .set('Authorization', `Bearer ${adminToken}`).expect(400)
    await request(app).get('/api/schools/kg-a-class').set('Authorization', `Bearer ${regularToken}`).expect(403)
    await request(app)
      .get(`/api/schools/kg-a-class/roster-migration/preview?targetTeacherId=${foreignTeacher._id}&reassignAssignedStudents=false`)
      .set('Authorization', `Bearer ${regularToken}`).expect(403)
    await request(app).put('/api/schools/kg-a-class/teacher').set('Authorization', `Bearer ${regularToken}`)
      .send({ teacherId: foreignTeacher._id.toString(), reassignAssignedStudents: true, previewToken: 'a'.repeat(64) })
      .expect(403)

    const pendingTeacher = await createTeacher({
      schoolId: school._id, name: 'Pending KG teacher', email: 'pending-kg@school.test',
      status: 'pending', teacherScope: 'KG_A',
    })
    await request(app)
      .get(`/api/schools/kg-a-class/roster-migration/preview?targetTeacherId=${pendingTeacher._id}&reassignAssignedStudents=false`)
      .set('Authorization', `Bearer ${adminToken}`).expect(400)
  })

  it('synchronizes the roster on official-teacher reassignment and immediately revokes the previous teacher', async () => {
    const school = await seedSchool()
    const previousTeacher = await createTeacher({
      schoolId: school._id, name: 'Previous KG teacher', email: 'previous-kg@school.test',
      status: 'active', teacherScope: 'KG_A',
    })
    const nextTeacher = await createTeacher({
      schoolId: school._id, name: 'Next KG teacher', email: 'next-kg@school.test',
      status: 'active', teacherScope: 'KG_A',
    })
    const unrelatedTeacher = await createTeacher({
      schoolId: school._id, name: 'Regular teacher', email: 'regular-reassign@school.test', status: 'active',
    })
    await KGClassAssignment.create({
      schoolId: school._id, grade: 0, className: 'KG-A', primaryTeacherId: previousTeacher._id,
    })
    const passwordHash = await hashPassword('REASSIGN01')
    const previousStudent = await Student.create({
      schoolId: school._id, teacherId: previousTeacher._id, fullName: 'Previously assigned KG learner',
      rollNumber: '1', grade: 0, className: 'KG-A', passwordHash, avatarType: 'BOY',
    })
    const kgClass = await CurriculumClass.create({
      grade: 0, name: 'Kindergarten', order: 0, status: 'active',
    })
    const kgLevel = await Level.create({
      classId: kgClass._id, number: 1, order: 1, title: 'KG Level',
      place: 'Kindergarten', status: 'active', availability: 'PUBLISHED',
    })
    const unrelatedStudent = await Student.create({
      schoolId: school._id, teacherId: unrelatedTeacher._id, fullName: 'Unrelated assignment KG learner',
      rollNumber: '2', grade: 0, className: 'KG-A', passwordHash, avatarType: 'GIRL',
    })
    const unassignedStudent = await Student.create({
      schoolId: school._id, fullName: 'Unassigned reassignment learner',
      rollNumber: '3', grade: 0, className: 'KG-A', passwordHash, avatarType: 'BOY',
    })
    const adminToken = signToken({ sub: school._id.toString(), role: 'SCHOOL_ADMIN', schoolId: school._id.toString() })
    const preview = await request(app)
      .get(`/api/schools/kg-a-class/roster-migration/preview?targetTeacherId=${nextTeacher._id}&reassignAssignedStudents=false`)
      .set('Authorization', `Bearer ${adminToken}`).expect(200)
    expect(preview.body.data.plannedCount).toBe(2)
    await request(app).put('/api/schools/kg-a-class/teacher')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        teacherId: nextTeacher._id.toString(), reassignAssignedStudents: false,
        previewToken: preview.body.data.previewToken,
      }).expect(200)

    const previousToken = signToken({ sub: previousTeacher._id.toString(), role: 'TEACHER', schoolId: school._id.toString() })
    const nextToken = signToken({ sub: nextTeacher._id.toString(), role: 'TEACHER', schoolId: school._id.toString() })
    await request(app).get('/api/kg-teacher/dashboard').set('Authorization', `Bearer ${previousToken}`).expect(403)
    await request(app).get('/api/students').set('Authorization', `Bearer ${previousToken}`).expect(403)
    await request(app).get(`/api/students/${previousStudent._id}`).set('Authorization', `Bearer ${previousToken}`).expect(403)
    await request(app).get(`/api/analytics/students/${previousStudent._id}/report?period=weekly`)
      .set('Authorization', `Bearer ${previousToken}`).expect(403)
    await request(app).get('/api/analytics/reports/export.csv?period=weekly')
      .set('Authorization', `Bearer ${previousToken}`).expect(403)
    await request(app).get(`/api/analytics/learning-progress/levels/${kgLevel._id}/export.csv`)
      .set('Authorization', `Bearer ${previousToken}`).expect(403)
    await request(app).get(`/api/kg-alphabet/reports/${previousStudent._id}`)
      .set('Authorization', `Bearer ${previousToken}`).expect(403)
    const nextDashboard = await request(app).get('/api/kg-teacher/dashboard').set('Authorization', `Bearer ${nextToken}`).expect(200)
    expect(nextDashboard.body.data.students.map((student: { id: string }) => student.id).sort())
      .toEqual([previousStudent._id.toString(), unassignedStudent._id.toString()].sort())
    expect((await Student.findById(unrelatedStudent._id))?.teacherId?.toString()).toBe(unrelatedTeacher._id.toString())
    const assignment = await KGClassAssignment.findOne({ schoolId: school._id })
    expect(assignment?.assignmentHistory).toHaveLength(1)
    expect(await SchoolAuditEvent.countDocuments({ schoolId: school._id, action: 'kg_class_teacher_changed' })).toBe(1)
    expect(await SchoolAuditEvent.countDocuments({ schoolId: school._id, action: 'kg_student_assignment_migrated' })).toBe(2)

    const explicitPreview = await request(app)
      .get(`/api/schools/kg-a-class/roster-migration/preview?targetTeacherId=${nextTeacher._id}&reassignAssignedStudents=true`)
      .set('Authorization', `Bearer ${adminToken}`).expect(200)
    expect(explicitPreview.body.data.plannedStudents.map((student: { id: string }) => student.id))
      .toEqual([unrelatedStudent._id.toString()])
    await request(app).put('/api/schools/kg-a-class/teacher')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        teacherId: nextTeacher._id.toString(), reassignAssignedStudents: true,
        previewToken: explicitPreview.body.data.previewToken,
      }).expect(200)
    const migratedUnrelated = await Student.findById(unrelatedStudent._id).select('+kgAssignmentHistory')
    expect(migratedUnrelated?.teacherId?.toString()).toBe(nextTeacher._id.toString())
    expect(migratedUnrelated?.kgAssignmentHistory).toHaveLength(1)
    expect(await SchoolAuditEvent.countDocuments({ schoolId: school._id, action: 'kg_student_assignment_migrated' })).toBe(3)
  })

  it('requires school-admin authorization and activates an invited teacher with only a hashed password', async () => {
    const school = await seedSchool()
    const adminToken = signToken({ sub: school._id.toString(), role: 'SCHOOL_ADMIN', schoolId: school._id.toString() })
    const ordinaryTeacher = await createTeacher({
      schoolId: school._id, name: 'Ordinary teacher', email: 'ordinary@school.test', passwordHash: await hashPassword('teacher-password'),
    })
    const teacherToken = signToken({ sub: ordinaryTeacher._id.toString(), role: 'TEACHER', schoolId: school._id.toString() })
    await request(app).post('/api/teachers/kg-invitations').set('Authorization', `Bearer ${teacherToken}`)
      .send({ name: 'New KG teacher', email: 'kg-new@school.test' }).expect(403)

    jest.spyOn(TeacherInvitationEmailService, 'assertConfigured').mockImplementation(() => {})
    const send = jest.spyOn(TeacherInvitationEmailService, 'send').mockResolvedValue()
    const first = await request(app).post('/api/teachers/kg-invitations').set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'New KG teacher', email: 'kg-new@school.test' }).expect(201)
    expect(first.body.data).not.toHaveProperty('token')
    expect(JSON.stringify(first.body)).not.toMatch(/activationTokenHash|activationUrl/)
    const repeated = await request(app).post('/api/teachers/kg-invitations').set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'New KG teacher', email: 'kg-new@school.test' }).expect(201)
    expect(repeated.body.data.teacher.id).toBe(first.body.data.teacher.id)
    expect(await Teacher.countDocuments({ schoolId: school._id, email: 'kg-new@school.test' })).toBe(1)

    const token = new URL(send.mock.calls[1][0].activationUrl).hash.slice(1)
    expect(token).toMatch(/^[a-f0-9]{64}$/i)
    const pending = await Teacher.findOne({ email: 'kg-new@school.test' }).select('+activationTokenHash +passwordHash')
    expect(pending?.activationTokenHash).not.toBe(token)
    expect(pending?.passwordHash).toBeUndefined()

    await request(app).post('/api/auth/teacher/activate').send({ token, password: 'a-secure-password-123' }).expect(200)
    const active = await Teacher.findOne({ email: 'kg-new@school.test' }).select('+activationTokenHash +passwordHash')
    expect(active?.status).toBe('active')
    expect(active?.activationTokenHash).toBeUndefined()
    expect(await comparePassword('a-secure-password-123', active!.passwordHash!)).toBe(true)
    await request(app).post('/api/auth/teacher/activate').send({ token, password: 'another-secure-password' }).expect(400)
  })

  it('creates regular teacher accounts through invitation, not an admin-supplied password', async () => {
    const school = await seedSchool()
    const adminToken = signToken({ sub: school._id.toString(), role: 'SCHOOL_ADMIN', schoolId: school._id.toString() })
    jest.spyOn(TeacherInvitationEmailService, 'assertConfigured').mockImplementation(() => {})
    const send = jest.spyOn(TeacherInvitationEmailService, 'send').mockResolvedValue(undefined)
    const response = await request(app).post('/api/teachers/invitations').set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Grade teacher', email: 'grade-teacher@school.test' }).expect(201)
    expect(response.body.data).not.toHaveProperty('token')
    expect(JSON.stringify(response.body)).not.toMatch(/password|activationTokenHash|activationUrl/i)

    const teacher = await Teacher.findOne({ schoolId: school._id, email: 'grade-teacher@school.test' }).select('+passwordHash')
    expect(teacher?.teacherScope).toBe('SCHOOL')
    expect(teacher?.status).toBe('pending')
    expect(teacher?.passwordHash).toBeUndefined()
    const token = new URL(send.mock.calls[0][0].activationUrl).hash.slice(1)
    await request(app).post('/api/auth/teacher/activate').send({ token, password: 'a-secure-grade-password-123' }).expect(200)
    const login = await request(app).post('/api/auth/teacher/login').send({
      schoolCode: school.code, email: 'grade-teacher@school.test', password: 'a-secure-grade-password-123',
    }).expect(200)
    expect(login.body.data.teacher.teacherScope).toBe('SCHOOL')
  })

  it('does not create pending accounts when email is unconfigured', async () => {
    const school = await seedSchool()
    const token = signToken({ sub: school.id, role: 'SCHOOL_ADMIN', schoolId: school.id })
    jest.replaceProperty(env, 'smtpHost', '')
    for (const route of ['invitations', 'kg-invitations']) {
      await request(app).post('/api/teachers/' + route).set('Authorization', 'Bearer ' + token)
        .send({ name: 'Email Test', email: 'blocked@school.test' }).expect(502)
    }
    expect(await Teacher.countDocuments({schoolId: school.id})).toBe(0)
  })

  it('enrolls Classes 1-10 under a matching legacy teacher without requiring published content', async () => {
    const school = await seedSchool()
    const admin = 'Bearer ' + signToken({ sub: school.id, role: 'SCHOOL_ADMIN', schoolId: school.id })
    const assignedClasses = Array.from({length: 10}, (_, i) => ({
      grade: i + 1, className: 'Class ' + (i + 1), classId: new Types.ObjectId(), division: 'B',
    }))
    const { insertedId } = await Teacher.collection.insertOne({
      schoolId: school._id, email: 'legacy@school.test', name: 'Legacy Teacher',
      status: 'active', passwordHash: 'fixture', assignedClasses,
    })
    const directory = await request(app).get('/api/teachers').set('Authorization',admin).expect(200)
    expect(directory.body.data).toMatchObject([{name:'Legacy Teacher',teacherScope:'SCHOOL'}])
    for (const { grade } of assignedClasses) {
      const enrolled = await request(app).post('/api/students').set('Authorization',admin)
        .send({ fullName:'Learner ' + grade, grade, division:'B', rollNumber:String(grade),
          avatarType:'GIRL', teacherId:String(insertedId) }).expect(201)
      expect(enrolled.body.data.student).toMatchObject({ grade, division:'B', teacherId:String(insertedId) })
      expect(enrolled.body.data.studentCode).toMatch(/^\d{5}$/)
    }
  })

  it('invites a division teacher, enrolls a learner and revokes stale access on reassignment and suspension', async () => {
    const school = await seedSchool()
    const principal = await request(app).post('/api/auth/school/login')
      .send({schoolCode:school.code, password:'school-password'}).expect(200)
    const admin = 'Bearer ' + principal.body.data.token
    jest.spyOn(TeacherInvitationEmailService, 'assertConfigured').mockImplementation(() => {})
    const send = jest.spyOn(TeacherInvitationEmailService,'send').mockResolvedValue(undefined)
    const grade = await CurriculumClass.create({grade:4, name:'Class 4', order:4})
    const other = await CurriculumClass.create({grade:6, name:'Class 6', order:6})
    const input = {name:'Division teacher', email:'division@school.test', contactNumber:'1234567890',
      assignedClasses:[{classId:grade.id,division:'B'}]}
    const invited = await request(app).post('/api/teachers/invitations').set('Authorization',admin).send(input).expect(201)
    const teacherId = invited.body.data.teacher.id
    const password = 'secure-test-password-123'
    const credentials = {schoolCode:school.code,email:input.email,password}
    const token = new URL(send.mock.calls[0][0].activationUrl).hash.slice(1)
    await request(app).post('/api/auth/teacher/activate').send({token,password}).expect(200)
    await request(app).post('/api/teachers/invitations').set('Authorization',admin)
      .send({...input,email:input.email.toUpperCase()}).expect(409)
    expect(send).toHaveBeenCalledTimes(1)
    const login = await request(app).post('/api/auth/teacher/login').send(credentials).expect(200)
    const auth = 'Bearer ' + login.body.data.token
    const student = {fullName:'Division Learner',rollNumber:'77',grade:4,avatarType:'GIRL',teacherId}
    await request(app).post('/api/students').set('Authorization',admin).send({...student,division:'A'}).expect(400)
    const enrolled = await request(app).post('/api/students').set('Authorization',admin)
      .send({...student,division:'B'}).expect(201)
    const {studentCode,student:{id}} = enrolled.body.data
    await request(app).post('/api/auth/student/pin-login').send({pin:studentCode}).expect(200)
    await request(app).patch('/api/students/'+id).set('Authorization',admin).send({fullName:'Updated Learner'}).expect(200)
    const roster = await request(app).get('/api/students?search=Updated&division=B&grade=4').set('Authorization',auth).expect(200)
    expect(roster.body.data.students).toMatchObject([{id}])
    await request(app).post('/api/students').set('Authorization',admin)
      .send({...student,teacherId:undefined,division:'A',rollNumber:'78'}).expect(201)
    const options = await request(app).get('/api/teacher/assignments/options').set('Authorization',auth).expect(200)
    expect(options.body.data.students).toMatchObject([{value:id}])
    const path = '/api/teachers/'+teacherId
    await request(app).patch(path).set('Authorization',auth).send({status:'active'}).expect(403)
    await request(app).patch(path).set('Authorization',admin).send({assignedClasses:[{classId:other.id}]}).expect(200)
    const changed = await request(app).get('/api/students').set('Authorization',auth).expect(200)
    expect(changed.body.data.students).toHaveLength(0)
    await request(app).patch(path).set('Authorization',admin).send({status:'suspended'}).expect(200)
    await request(app).get('/api/students').set('Authorization',auth).expect(401)
    await request(app).post('/api/auth/teacher/login').send(credentials).expect(401)
    await request(app).patch(path).set('Authorization',admin).send({status:'active'}).expect(200)
    await request(app).get('/api/students').set('Authorization',auth).expect(401)
    await request(app).post('/api/auth/teacher/login').send(credentials).expect(200)
  })

  it('creates two isolated KG students with unique PINs, real logins and KG dashboard visibility', async () => {
    const school = await seedSchool()
    const teacher = await createTeacher({
      schoolId: school._id, name: 'QA KG teacher', email: 'qa-kg@school.test', status: 'active', teacherScope: 'KG_A',
    })
    await KGClassAssignment.create({ schoolId: school._id, grade: 0, className: 'KG-A', primaryTeacherId: teacher._id })
    const adminToken = signToken({ sub: school._id.toString(), role: 'SCHOOL_ADMIN', schoolId: school._id.toString() })

    const created = await Promise.all([
      request(app).post('/api/students').set('Authorization', `Bearer ${adminToken}`)
        .send({ fullName: 'QA KG Learner A', rollNumber: 'QA-A', grade: 0, className: 'KG-A', avatarType: 'GIRL', kgAlphabetPilotEnabled: true }).expect(201),
      request(app).post('/api/students').set('Authorization', `Bearer ${adminToken}`)
        .send({ fullName: 'QA KG Learner B', rollNumber: 'QA-B', grade: 0, className: 'KG-A', avatarType: 'BOY', kgAlphabetPilotEnabled: true }).expect(201),
    ])
    const pins = created.map((response) => response.body.data.studentCode as string)
    expect(new Set(pins).size).toBe(2)
    for (const pin of pins) expect(pin).toMatch(/^\d{5}$/)

    const ids = created.map((response) => response.body.data.student.id as string)
    for (let index = 0; index < ids.length; index++) {
      const saved = await Student.findById(ids[index])
      expect(saved?.teacherId?.toString()).toBe(teacher._id.toString())
      expect(saved?.className).toBe('KG-A')
      const login = await request(app).post('/api/auth/student/pin-login').send({ pin: pins[index] }).expect(200)
      await request(app).get('/api/kg-alphabet/state')
        .set('Authorization', `Bearer ${login.body.data.token}`).expect(200)
    }

    const allStudents = await request(app).get('/api/students?grade=0&className=KG-A')
      .set('Authorization', `Bearer ${adminToken}`).expect(200)
    expect(allStudents.body.data.students.map((student: { id: string }) => student.id).sort()).toEqual(ids.sort())
    const teacherToken = signToken({ sub: teacher._id.toString(), role: 'TEACHER', schoolId: school._id.toString() })
    const dashboard = await request(app).get('/api/kg-teacher/dashboard')
      .set('Authorization', `Bearer ${teacherToken}`).expect(200)
    expect(dashboard.body.data.students.map((student: { id: string }) => student.id).sort()).toEqual(ids.sort())
  })

  it('automatically assigns new KG-A students and embeds a single credential-free notification', async () => {
    const school = await seedSchool()
    const teacher = await createTeacher({
      schoolId: school._id, name: 'KG teacher', email: 'kg@school.test', status: 'active', teacherScope: 'KG_A',
    })
    await KGClassAssignment.create({ schoolId: school._id, grade: 0, className: 'KG-A', primaryTeacherId: teacher._id })
    const adminToken = signToken({ sub: school._id.toString(), role: 'SCHOOL_ADMIN', schoolId: school._id.toString() })

    const created = await request(app).post('/api/students').set('Authorization', `Bearer ${adminToken}`)
      .send({ fullName: 'New KG learner', rollNumber: '01', grade: 0, className: 'KG-A', avatarType: 'BOY' }).expect(201)
    const studentId = created.body.data.student.id
    const directory = await request(app).get('/api/teachers').set('Authorization', 'Bearer ' + adminToken).expect(200)
    expect(directory.body.data).toMatchObject([{ teacherScope:'KG_A', assignedClasses:[{grade:0,className:'KG-A'}] }])
    const student = await Student.findById(studentId).select('+kgAAddedNotification')
    expect(student?.teacherId?.toString()).toBe(teacher._id.toString())
    expect(student?.kgAAddedNotification?.teacherId.toString()).toBe(teacher._id.toString())
    expect(JSON.stringify(student?.kgAAddedNotification)).not.toMatch(/pin|password|credential/i)

    const teacherToken = signToken({ sub: teacher._id.toString(), role: 'TEACHER', schoolId: school._id.toString() })
    const dashboard = await request(app).get('/api/kg-teacher/dashboard').set('Authorization', `Bearer ${teacherToken}`).expect(200)
    expect(dashboard.body.data.notifications).toHaveLength(1)
    expect(dashboard.body.data.notifications[0]).not.toHaveProperty('studentCode')
    await request(app).post('/api/students').set('Authorization', `Bearer ${adminToken}`)
      .send({ fullName: 'Duplicate roll', rollNumber: '01', grade: 0, className: 'KG-A', avatarType: 'BOY' }).expect(409)
    expect(await Student.countDocuments({ schoolId: school._id, grade: 0, className: 'KG-A' })).toBe(1)
  })

  it('isolates regular-teacher APIs from KG records while preserving assigned non-KG access', async () => {
    const school = await seedSchool()
    const otherSchool = await seedSchool(`OT${Date.now().toString().slice(-6)}`)
    const regularTeacher = await createTeacher({
      schoolId: school._id, name: 'Regular teacher', email: 'regular-isolation@school.test', status: 'active',
    })
    const kgTeacher = await createTeacher({
      schoolId: school._id, name: 'KG teacher', email: 'kg-isolation@school.test',
      status: 'active', teacherScope: 'KG_A',
    })
    const passwordHash = await hashPassword('TEST01')
    const kgStudent = await Student.create({
      schoolId: school._id, teacherId: regularTeacher._id, fullName: 'Private KG Student', rollNumber: '1',
      grade: 0, className: 'KG-A', passwordHash, avatarType: 'BOY', status: 'active',
    })
    const regularStudent = await Student.create({
      schoolId: school._id, teacherId: regularTeacher._id, fullName: 'Permitted Grade One', rollNumber: '1',
      grade: 1, className: '1A', passwordHash, avatarType: 'GIRL', status: 'active',
    })
    const otherSchoolStudent = await Student.create({
      schoolId: otherSchool._id, fullName: 'Other School KG Student', rollNumber: '1',
      grade: 0, className: 'KG-A', passwordHash, avatarType: 'BOY', status: 'active',
    })
    const kgCurriculumClass = await CurriculumClass.create({
      grade: 0, name: 'Kindergarten', order: 0, status: 'active',
    })
    const kgLevel = await Level.create({
      classId: kgCurriculumClass._id, number: 1, order: 1, title: 'KG Level',
      place: 'Kindergarten', status: 'active', availability: 'PUBLISHED',
    })
    await KGClassAssignment.create({ schoolId: school._id, grade: 0, className: 'KG-A', primaryTeacherId: kgTeacher._id })

    const teacherToken = signToken({ sub: regularTeacher._id.toString(), role: 'TEACHER', schoolId: school._id.toString() })
    const studentList = await request(app).get('/api/students').set('Authorization', `Bearer ${teacherToken}`).expect(200)
    expect(studentList.body.data.students.map((student: { id: string }) => student.id)).toEqual([regularStudent._id.toString()])
    const kgList = await request(app).get('/api/students?grade=0').set('Authorization', `Bearer ${teacherToken}`).expect(200)
    expect(kgList.body.data.students).toHaveLength(0)
    expect(kgList.body.data.total).toBe(0)
    await request(app).get(`/api/students/${kgStudent._id}`).set('Authorization', `Bearer ${teacherToken}`).expect(404)
    await request(app).patch(`/api/students/${kgStudent._id}`).set('Authorization', `Bearer ${teacherToken}`)
      .send({ fullName: 'Unauthorized edit' }).expect(404)
    await request(app).post(`/api/students/${kgStudent._id}/deactivate`)
      .set('Authorization', `Bearer ${teacherToken}`).expect(404)
    await request(app).delete(`/api/students/${kgStudent._id}`)
      .set('Authorization', `Bearer ${teacherToken}`).expect(404)
    await request(app).get(`/api/students/${regularStudent._id}`).set('Authorization', `Bearer ${teacherToken}`).expect(200)

    await request(app).get(`/api/analytics/learning-progress/students/${kgStudent._id}`)
      .set('Authorization', `Bearer ${teacherToken}`).expect(404)
    await request(app).get(`/api/analytics/students/${kgStudent._id}/report?period=weekly`)
      .set('Authorization', `Bearer ${teacherToken}`).expect(404)

    const csv = await request(app).get('/api/analytics/reports/export.csv?period=weekly')
      .set('Authorization', `Bearer ${teacherToken}`).expect(200)
    expect(csv.text).toContain('Permitted Grade One')
    expect(csv.text).not.toContain('Private KG Student')
    expect(csv.headers['x-talkora-records']).toBe('1')
    const progressCsv = await request(app)
      .get(`/api/analytics/learning-progress/levels/${kgLevel._id}/export.csv`)
      .set('Authorization', `Bearer ${teacherToken}`).expect(200)
    expect(progressCsv.text).not.toContain('Private KG Student')
    expect(progressCsv.headers['x-talkora-records']).toBe('0')

    const analytics = await request(app).get('/api/analytics/overview')
      .set('Authorization', `Bearer ${teacherToken}`).expect(200)
    expect(analytics.body.data.gradeBreakdown.map((row: { grade: number }) => row.grade)).toEqual([1])
    const schoolOverview = await request(app).get('/api/schools/overview')
      .set('Authorization', `Bearer ${teacherToken}`).expect(200)
    expect(schoolOverview.body.data.studentCount).toBe(1)

    await request(app).post('/api/educator-ai/chat').set('Authorization', `Bearer ${teacherToken}`)
      .send({ message: 'Summarize this student', contextType: 'STUDENT', contextId: kgStudent._id.toString() })
      .expect(404)
    await request(app).get('/api/kg-alphabet/reports').set('Authorization', `Bearer ${teacherToken}`).expect(403)

    const adminToken = signToken({ sub: school._id.toString(), role: 'SCHOOL_ADMIN', schoolId: school._id.toString() })
    const adminList = await request(app).get('/api/students').set('Authorization', `Bearer ${adminToken}`).expect(200)
    expect(adminList.body.data.students.map((student: { id: string }) => student.id).sort())
      .toEqual([kgStudent._id.toString(), regularStudent._id.toString()].sort())
    expect(adminList.body.data.students.map((student: { id: string }) => student.id))
      .not.toContain(otherSchoolStudent._id.toString())
    const adminAnalytics = await request(app).get('/api/analytics/overview')
      .set('Authorization', `Bearer ${adminToken}`).expect(200)
    expect(adminAnalytics.body.data.gradeBreakdown.map((row: { grade: number }) => row.grade)).toEqual([0, 1])
  })

  it('rejects KG assignment bypasses and refuses creation without an official KG-A teacher', async () => {
    const school = await seedSchool()
    const ordinaryTeacher = await createTeacher({
      schoolId: school._id, name: 'Ordinary teacher', email: 'assignment-bypass@school.test', status: 'active',
    })
    const kgTeacher = await createTeacher({
      schoolId: school._id, name: 'KG teacher', email: 'assignment-owner@school.test',
      status: 'active', teacherScope: 'KG_A',
    })
    await KGClassAssignment.create({ schoolId: school._id, grade: 0, className: 'KG-A', primaryTeacherId: kgTeacher._id })
    const adminToken = signToken({ sub: school._id.toString(), role: 'SCHOOL_ADMIN', schoolId: school._id.toString() })
    await request(app).post('/api/students').set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Invalid KG assignment', rollNumber: '01', grade: 0, className: 'KG-A',
        teacherId: ordinaryTeacher._id.toString(), avatarType: 'GIRL',
      }).expect(403)

    const created = await request(app).post('/api/students').set('Authorization', `Bearer ${adminToken}`)
      .send({ fullName: 'Valid KG learner', rollNumber: '02', grade: 0, className: 'KG-A', avatarType: 'GIRL' }).expect(201)
    const studentId = created.body.data.student.id
    await request(app).patch(`/api/students/${studentId}`).set('Authorization', `Bearer ${adminToken}`)
      .send({ teacherId: ordinaryTeacher._id.toString() }).expect(400)
    await request(app).post('/api/students').set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Non-KG assigned to KG teacher', rollNumber: '01', grade: 1, className: '1A',
        teacherId: kgTeacher._id.toString(), avatarType: 'BOY',
      }).expect(403)

    await clearTestDatabase()
    const noPrimarySchool = await seedSchool(`NP${Date.now().toString().slice(-6)}`)
    const noPrimaryAdminToken = signToken({
      sub: noPrimarySchool._id.toString(), role: 'SCHOOL_ADMIN', schoolId: noPrimarySchool._id.toString(),
    })
    await request(app).post('/api/students').set('Authorization', `Bearer ${noPrimaryAdminToken}`)
      .send({ fullName: 'Unassigned KG learner', rollNumber: '01', grade: 0, className: 'KG-A', avatarType: 'GIRL' })
      .expect(409)
    expect(await Student.countDocuments({ schoolId: noPrimarySchool._id })).toBe(0)
  })

  it('releases expired legacy locks and fences a stale lock token before student writes', async () => {
    const school = await seedSchool()
    const assignment = await KGClassAssignment.create({
      schoolId: school._id, grade: 0, className: 'KG-A',
      lockToken: 'expired-owner', lockExpiresAt: new Date(0),
    })
    await expect(withKGClassLock(school._id.toString(), async (locked, token, session) => {
      expect(locked._id.toString()).toBe(assignment._id.toString())
      await KGClassAssignment.updateOne(
        { _id: locked._id, lockToken: token },
        { $set: { lockToken: 'replacement-owner' } },
        { session },
      )
      await expect(assertKGClassLock(locked._id, token, session)).rejects.toMatchObject({ statusCode: 409 })
      await Student.create([{
        schoolId: school._id, fullName: 'Must not persist', rollNumber: '1',
        grade: 0, className: 'KG-A', passwordHash: await hashPassword('STALE01'), avatarType: 'BOY',
      }], { session })
    })).rejects.toMatchObject({ statusCode: 409 })

    expect(await Student.countDocuments({ schoolId: school._id })).toBe(0)
    const savedAssignment = await KGClassAssignment.findById(assignment._id).select('+lockToken +lockExpiresAt')
    expect(savedAssignment?.lockToken).toBe('expired-owner')
  })

  it('rolls back a partially attempted roster sync and resumes cleanly with the same preview', async () => {
    const school = await seedSchool()
    const teacher = await createTeacher({
      schoolId: school._id, name: 'Official KG teacher', email: 'atomic-migration@school.test',
      status: 'active', teacherScope: 'KG_A',
    })
    const passwordHash = await hashPassword('ROLLBACK01')
    const students = await Student.create([
      { schoolId: school._id, fullName: 'First KG learner', rollNumber: '1', grade: 0, className: 'KG-A', passwordHash, avatarType: 'BOY' },
      { schoolId: school._id, fullName: 'Second KG learner', rollNumber: '2', grade: 0, className: 'KG-A', passwordHash, avatarType: 'GIRL' },
    ])
    const adminToken = signToken({ sub: school._id.toString(), role: 'SCHOOL_ADMIN', schoolId: school._id.toString() })
    const preview = await request(app)
      .get(`/api/schools/kg-a-class/roster-migration/preview?targetTeacherId=${teacher._id}&reassignAssignedStudents=false`)
      .set('Authorization', `Bearer ${adminToken}`).expect(200)
    const originalUpdate = SchoolAuditEvent.updateOne.bind(SchoolAuditEvent)
    const auditWrite = jest.spyOn(SchoolAuditEvent, 'updateOne')
    auditWrite.mockImplementationOnce((...args) => originalUpdate(...args))
    auditWrite.mockImplementationOnce(() => { throw new Error('injected audit storage failure') })

    await request(app).put('/api/schools/kg-a-class/teacher')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        teacherId: teacher._id.toString(), reassignAssignedStudents: false,
        previewToken: preview.body.data.previewToken,
      }).expect(500)
    expect((await Student.find({ _id: { $in: students.map((student) => student._id) } })).every((student) => !student.teacherId)).toBe(true)
    const pendingAssignment = await KGClassAssignment.findOne({ schoolId: school._id })
    expect(pendingAssignment?.primaryTeacherId).toBeUndefined()
    expect(pendingAssignment?.activeMigration?.plannedStudentIds).toHaveLength(2)
    expect(pendingAssignment?.activeMigration?.completedStudentIds).toHaveLength(0)
    expect(pendingAssignment?.activeMigration?.pendingStudentIds).toHaveLength(2)
    auditWrite.mockRestore()

    await request(app).put('/api/schools/kg-a-class/teacher')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        teacherId: teacher._id.toString(), reassignAssignedStudents: false,
        previewToken: preview.body.data.previewToken,
      }).expect(200)
    expect((await Student.find({ _id: { $in: students.map((student) => student._id) } }))
      .every((student) => student.teacherId?.toString() === teacher._id.toString())).toBe(true)
  })

  it('requires successful audit persistence for registration and repairs embedded history', async () => {
    const school = await seedSchool()
    const teacher = await createTeacher({
      schoolId: school._id, name: 'KG teacher', email: 'audit-registration@school.test',
      status: 'active', teacherScope: 'KG_A',
    })
    await KGClassAssignment.create({ schoolId: school._id, grade: 0, className: 'KG-A', primaryTeacherId: teacher._id })
    const adminToken = signToken({ sub: school._id.toString(), role: 'SCHOOL_ADMIN', schoolId: school._id.toString() })
    const auditCreate = jest.spyOn(SchoolAuditEvent, 'create').mockRejectedValueOnce(new Error('audit unavailable'))
    const registration = {
      fullName: 'Audit protected student', rollNumber: '1', grade: 0, className: 'KG-A', avatarType: 'GIRL',
    }

    await request(app).post('/api/students').set('Authorization', `Bearer ${adminToken}`).send(registration).expect(500)
    expect(await Student.countDocuments({ schoolId: school._id })).toBe(0)
    auditCreate.mockRestore()
    const created = await request(app).post('/api/students')
      .set('Authorization', `Bearer ${adminToken}`).send(registration).expect(201)
    expect(await SchoolAuditEvent.countDocuments({
      schoolId: school._id, action: 'kg_student_auto_assigned', studentId: created.body.data.student.id,
    })).toBe(1)

    const legacyEventKey = 'kg-a-auto-assignment:legacy-history'
    const legacyStudent = await Student.create({
      schoolId: school._id, teacherId: teacher._id, fullName: 'Legacy audit repair', rollNumber: '2',
      grade: 0, className: 'KG-A', passwordHash: await hashPassword('LEGACY01'), avatarType: 'BOY',
      kgAssignmentHistory: [{
        eventKey: legacyEventKey, action: 'auto_assigned', teacherId: teacher._id,
        actorId: school._id, createdAt: new Date(),
      }],
    })
    const reconciliation = await request(app).post('/api/schools/kg-a-class/audit-reconcile')
      .set('Authorization', `Bearer ${adminToken}`).expect(200)
    expect(reconciliation.body.data).toEqual({ checked: 2, repaired: 1 })
    expect(await SchoolAuditEvent.countDocuments({
      schoolId: school._id, eventKey: legacyEventKey, studentId: legacyStudent._id,
    })).toBe(1)
    expect((await Student.findById(legacyStudent._id).select('+kgAssignmentHistory'))?.kgAssignmentHistory).toHaveLength(1)
  })

  it('serializes concurrent KG registration and teacher reassignment', async () => {
    const school = await seedSchool()
    const oldTeacher = await createTeacher({
      schoolId: school._id, name: 'Old KG teacher', email: 'race-old@school.test',
      status: 'active', teacherScope: 'KG_A',
    })
    const newTeacher = await createTeacher({
      schoolId: school._id, name: 'New KG teacher', email: 'race-new@school.test',
      status: 'active', teacherScope: 'KG_A',
    })
    await KGClassAssignment.create({
      schoolId: school._id, grade: 0, className: 'KG-A', primaryTeacherId: oldTeacher._id,
    })
    const adminToken = signToken({ sub: school._id.toString(), role: 'SCHOOL_ADMIN', schoolId: school._id.toString() })
    const preview = await request(app)
      .get(`/api/schools/kg-a-class/roster-migration/preview?targetTeacherId=${newTeacher._id}&reassignAssignedStudents=false`)
      .set('Authorization', `Bearer ${adminToken}`).expect(200)
    const [registration, reassignment] = await Promise.all([
      request(app).post('/api/students').set('Authorization', `Bearer ${adminToken}`)
        .send({ fullName: 'Concurrent KG learner', rollNumber: '1', grade: 0, className: 'KG-A', avatarType: 'BOY' }),
      request(app).put('/api/schools/kg-a-class/teacher').set('Authorization', `Bearer ${adminToken}`)
        .send({
          teacherId: newTeacher._id.toString(), reassignAssignedStudents: false,
          previewToken: preview.body.data.previewToken,
        }),
    ])
    expect([201, 409]).toContain(registration.status)
    expect([200, 409]).toContain(reassignment.status)
    const savedAssignment = await KGClassAssignment.findOne({ schoolId: school._id })
    const savedStudent = await Student.findOne({ schoolId: school._id, fullName: 'Concurrent KG learner' })
    if (savedStudent) expect(savedStudent.teacherId?.toString()).toBe(savedAssignment?.primaryTeacherId?.toString())
    if (registration.status === 201) {
      expect(await SchoolAuditEvent.countDocuments({
        schoolId: school._id, action: 'kg_student_auto_assigned', studentId: savedStudent?._id,
      })).toBe(1)
    }
  })
})
