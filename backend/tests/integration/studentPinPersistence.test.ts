import { Teacher } from '../../src/models/Teacher'
import request from 'supertest'
import mongoose from 'mongoose'
import { createApp } from '../../src/app'
import { env } from '../../src/config/env'
import { School } from '../../src/models/School'
import { Student } from '../../src/models/Student'
import { Progress } from '../../src/models/Progress'
import { VoiceWarmupService } from '../../src/services/voice-warmup.service'
import { hashPassword, comparePassword } from '../../src/utils/password'
import { pinLookup, pinLookupCandidates } from '../../src/utils/student-pin'
import { signToken } from '../../src/utils/jwt'
import { assertDemoSeedTarget } from '../../src/utils/demo-seed-guard'
import { clearTestDatabase, connectTestDatabase, disconnectTestDatabase } from './dbTestUtils'

const originalJWT = env.jwtSecret
const originalJWTVariable = process.env.JWT_SECRET
const originalPrimary = process.env.PIN_LOOKUP_SECRET
const originalLegacy = process.env.PIN_LOOKUP_LEGACY_SECRET
const legacyJWT = 'synthetic-legacy-jwt-key-for-disposable-tests'
const primaryKey = 'synthetic-independent-pin-key-for-disposable-tests'
const rotateJWT = (value: string) => Object.assign(env, { jwtSecret: value })
const setKey = (name: string, value?: string) => {
  if (value === undefined) delete process.env[name]
  else process.env[name] = value
}
const login = (app: ReturnType<typeof createApp>, pin: string) => request(app).post('/api/auth/student/pin-login').send({ pin })
const credentials = (id: mongoose.Types.ObjectId) => Student.findById(id).select('+passwordHash +pinLookup +pinLookupKeyVersion +pinCredentialAudit').lean()
async function fixture(pin: string, missing = false) {
  const school = await School.create({ name: 'Synthetic PIN persistence school', code: 'PINQA1',
    status: 'active', passwordHash: 'synthetic-school-hash' })
  const student = await Student.create({
    schoolId: school._id, fullName: 'Synthetic PIN persistence student', rollNumber: 'PINQA-1',
    grade: 4, className: '4A', status: 'active', avatarType: 'BOY', passwordHash: await hashPassword(pin),
    ...(missing ? {} : { pinLookup: pinLookup(pin) }),
  })
  const token = signToken({ sub: school.id, schoolId: school.id, role: 'SCHOOL_ADMIN' })
  return { school, student, token }
}

beforeAll(async () => { await connectTestDatabase(); await Student.init() })
afterAll(() => disconnectTestDatabase())
beforeEach(() => {
  rotateJWT(legacyJWT)
  setKey('JWT_SECRET', legacyJWT)
  setKey('PIN_LOOKUP_SECRET')
  setKey('PIN_LOOKUP_LEGACY_SECRET')
  jest.spyOn(VoiceWarmupService, 'schedule').mockImplementation(() => undefined)
})
afterEach(async () => {
  rotateJWT(originalJWT)
  setKey('JWT_SECRET', originalJWTVariable)
  setKey('PIN_LOOKUP_SECRET', originalPrimary)
  setKey('PIN_LOOKUP_LEGACY_SECRET', originalLegacy)
  jest.restoreAllMocks()
  await clearTestDatabase()
})

it('keeps a leading-zero legacy PIN valid, reindexes only after proof, and works after reconnection and JWT rotation', async () => {
  const pin = '00127'
  const { student } = await fixture(pin)
  const before = await credentials(student._id)
  await login(createApp(), pin).expect(200)
  setKey('PIN_LOOKUP_SECRET', primaryKey)
  expect(pinLookupCandidates(pin)).toContain(before?.pinLookup)
  const migrated = await login(createApp(), pin).expect(200)
  expect(migrated.body.data.student.id).toBe(student.id)
  const after = await credentials(student._id)
  expect(after?.passwordHash).toBe(before?.passwordHash)
  expect(after?.pinLookup).toBe(pinLookup(pin))
  expect(after?.pinLookupKeyVersion).toBe('primary')
  const connectionString = mongoose.connection.host + ':' + mongoose.connection.port
  const database = mongoose.connection.name
  await mongoose.disconnect()
  await mongoose.connect('mongodb://' + connectionString + '/' + database)
  rotateJWT('synthetic-rotated-jwt-key-for-disposable-tests')
  await login(createApp(), pin).expect(200)
  expect((await credentials(student._id))?.passwordHash).toBe(before?.passwordHash)
})

it('verifies unmigrated PINs through the frozen legacy JWT_SECRET even after session signing rotation', async () => {
  const pin = '00128'
  const { student } = await fixture(pin)
  const before = await credentials(student._id)
  setKey('PIN_LOOKUP_SECRET', primaryKey)
  // JWT_SECRET remains frozen as legacy lookup material, not the active session signer.
  rotateJWT('synthetic-rotated-jwt-key-for-disposable-tests')
  await login(createApp(), pin).expect(200)
  const after = await credentials(student._id)
  expect(after?.passwordHash).toBe(before?.passwordHash)
  expect(after?.pinLookupKeyVersion).toBe('primary')
})

it('requires explicit reset confirmation and atomically retains the audit actor, timestamp and new session version', async () => {
  const oldPin = '00129'
  setKey('PIN_LOOKUP_SECRET', primaryKey)
  const { student, school, token } = await fixture(oldPin)
  const app = createApp()
  const before = await credentials(student._id)
  const endpoint = '/api/students/' + student.id + '/reset-code'
  await request(app).post(endpoint).set('Authorization', 'Bearer ' + token).send({}).expect(400)
  expect((await credentials(student._id))?.passwordHash).toBe(before?.passwordHash)
  const reset = await request(app).post(endpoint).set('Authorization', 'Bearer ' + token).send({ confirmed: true }).expect(200)
  const newPin = reset.body.data.studentCode
  expect(newPin).toMatch(/^\d{5}$/)
  expect(newPin).not.toBe(oldPin)
  expect(reset.body.data.student).not.toHaveProperty('pinCredentialAudit')
  expect(reset.body.data.student).not.toHaveProperty('passwordHash')
  const after = await credentials(student._id)
  expect(after?.pinCredentialAudit).toHaveLength(1)
  expect(after?.pinCredentialAudit?.[0]).toMatchObject({ action: 'reset', actorId: school._id, actorRole: 'SCHOOL_ADMIN', at: expect.any(Date) })
  expect(after?.authVersion).toBe((before?.authVersion ?? 0) + 1)
  expect(await comparePassword(newPin, after!.passwordHash)).toBe(true)
  await login(app, oldPin).expect(401)
  await login(createApp(), newPin).expect(200)
})

it('repairs a missing lookup only with verified existing PIN and correct school role; preserves the credential and session', async () => {
  const pin = '00130'
  const { student, school, token } = await fixture(pin, true)
  setKey('PIN_LOOKUP_SECRET', primaryKey)
  const app = createApp()
  const endpoint = '/api/students/' + student.id + '/repair-pin'
  const before = await credentials(student._id)
  const progress = await Progress.create({ studentId: student._id, classId: new mongoose.Types.ObjectId(), xp: 42, stars: 3, streak: 2 })
  const progressBefore = await Progress.findById(progress._id).lean()
  await login(app, pin).expect(401)
  const stranger = new mongoose.Types.ObjectId().toString()
  const foreignToken = signToken({ sub: stranger, schoolId: stranger, role: 'SCHOOL_ADMIN' })
  const staff = await Teacher.create({ schoolId: school._id, name: 'QA Teacher', email: 'qa@school.test', passwordHash: 'fixture' })
  const teacherToken = signToken({ sub: staff.id, schoolId: school.id, role: 'TEACHER' })
  await request(app).post(endpoint).set('Authorization', 'Bearer ' + foreignToken).send({ pin }).expect(403)
  await request(app).post(endpoint).set('Authorization', 'Bearer ' + teacherToken).send({ pin }).expect(403)
  await request(app).post(endpoint).set('Authorization', 'Bearer ' + token).send({ pin: '12342' }).expect(400)
  expect((await credentials(student._id))?.pinLookup).toBeUndefined()
  const repaired = await request(app).post(endpoint).set('Authorization', 'Bearer ' + token).send({ pin }).expect(200)
  expect(repaired.body.data).toEqual({ repaired: true })
  const after = await credentials(student._id)
  expect(after?.passwordHash).toBe(before?.passwordHash)
  expect(after?.authVersion).toBe(before?.authVersion)
  expect(after?._id).toEqual(before?._id)
  expect(await Progress.findById(progress._id).lean()).toEqual(progressBefore)
  expect(after?.pinCredentialAudit?.[0]).toMatchObject({ action: 'repair', actorId: school._id, actorRole: 'SCHOOL_ADMIN', at: expect.any(Date) })
  await login(createApp(), pin).expect(200)
  const repeat = await request(app).post(endpoint).set('Authorization', 'Bearer ' + token).send({ pin }).expect(200)
  expect(repeat.body.data).toEqual({ repaired: false })
  expect((await credentials(student._id))?.pinCredentialAudit).toHaveLength(1)
})

it('rejects ambiguous cross-key PINs rather than signing in the wrong learner', async () => {
  const pin = '00131'
  const { student, school } = await fixture(pin)
  setKey('PIN_LOOKUP_SECRET', primaryKey)
  await Student.create({ schoolId: school._id, fullName: 'Synthetic other student',
    rollNumber: 'PINQA-2', grade: 4, className: '4A', status: 'active', avatarType: 'BOY',
    passwordHash: await hashPassword(pin), pinLookup: pinLookup(pin) })
  await login(createApp(), pin).expect(401)
  expect((await credentials(student._id))?.pinLookupKeyVersion).toBeUndefined()
})

it('blocks production, remote Atlas and canonical database demo seed targets before any connection', () => {
  expect(() => assertDemoSeedTarget('mongodb://localhost:27017/talkora-dev', 'production')).toThrow()
  expect(() => assertDemoSeedTarget('mongodb+srv://example.invalid/talkora-dev', 'development')).toThrow()
  expect(() => assertDemoSeedTarget('mongodb://localhost:27017/test', 'development')).toThrow()
  expect(() => assertDemoSeedTarget('mongodb://localhost:27017/talkora', 'development')).toThrow()
  expect(() => assertDemoSeedTarget('mongodb://127.0.0.1:27017/talkora-test', 'test')).not.toThrow()
})

it('reports read-only school-scoped credential health and removes successfully recovered accounts from the queue', async () => {
  const pin = '00132'
  const { school, student, token } = await fixture(pin, true)
  const app = createApp()
  const auth = 'Bearer ' + token
  const health = '/api/students/' + student.id + '/pin-health'
  const queue = '/api/students/pin-recovery'
  const repair = '/api/students/' + student.id + '/repair-pin'
  const before = await credentials(student._id)
  const otherSchool = await School.create({ name: 'Other QA school', code: 'PINQA2', status: 'active', passwordHash: 'synthetic' })
  const otherToken = signToken({ sub: otherSchool.id, schoolId: otherSchool.id, role: 'SCHOOL_ADMIN' })
  const staff = await Teacher.create({ schoolId: school._id, name: 'QA Teacher', email: 'pin-health@school.test', passwordHash: 'fixture' })
  const teacherToken = signToken({ sub: staff.id, schoolId: school.id, role: 'TEACHER' })
  await request(app).get(health).expect(401)
  await request(app).get(queue).set('Authorization', 'Bearer ' + teacherToken).expect(403)
  await request(app).get(health).set('Authorization', 'Bearer ' + teacherToken).expect(403)
  await request(app).get(health).set('Authorization', 'Bearer ' + otherToken).expect(404)
  const foreignQueue = await request(app).get(queue).set('Authorization', 'Bearer ' + otherToken).expect(200)
  expect(foreignQueue.body.data.total).toBe(0)
  const first = await request(app).get(health).set('Authorization', auth).expect(200)
  expect(first.headers['cache-control']).toBe('private, no-store')
  expect(first.body.data).toEqual({ status: 'missing_lookup', student: { id: student.id, fullName: student.fullName, rollNumber: student.rollNumber, grade: student.grade } })
  const pending = await request(app).get(queue).set('Authorization', auth).expect(200)
  expect(pending.body.data).toMatchObject({ total: 1, page: 1, limit: 50, students: [{ id: student.id, status: 'missing_lookup' }] })
  expect(pending.body.data.students[0]).not.toHaveProperty('pinLookup')
  expect(pending.body.data.students[0]).not.toHaveProperty('passwordHash')
  expect(pending.body.data.students[0]).not.toHaveProperty('studentCode')
  expect(pending.body.data.students[0]).not.toHaveProperty('pinCredentialAudit')
  expect(await credentials(student._id)).toEqual(before)
  await request(app).get(queue + '?page=0').set('Authorization', auth).expect(400)
  setKey('PIN_LOOKUP_SECRET', primaryKey)
  await request(app).post(repair).set('Authorization', auth).send({ pin }).expect(200)
  const current = await request(app).get(health).set('Authorization', auth).expect(200)
  expect(current.body.data.status).toBe('current_lookup')
  const cleared = await request(app).get(queue).set('Authorization', auth).expect(200)
  expect(cleared.body.data.total).toBe(0)
  expect(cleared.body.data.students).toEqual([])
})

it('distinguishes legacy, malformed and inactive lookup health without writing credentials', async () => {
  const pin = '00133'
  const { student, token } = await fixture(pin)
  setKey('PIN_LOOKUP_SECRET', primaryKey)
  const app = createApp()
  const auth = 'Bearer ' + token
  const health = '/api/students/' + student.id + '/pin-health'
  const queue = '/api/students/pin-recovery'
  const getHealth = async () => (await request(app).get(health).set('Authorization', auth).expect(200)).body.data.status
  const getQueue = async () => (await request(app).get(queue).set('Authorization', auth).expect(200)).body.data
  expect(await getHealth()).toBe('legacy_unverified')
  expect((await getQueue()).total).toBe(0)
  await login(app, pin).expect(200)
  expect(await getHealth()).toBe('current_lookup')
  await Student.updateOne({ _id: student._id }, { $set: { pinLookup: 'malformed' } })
  expect(await getHealth()).toBe('invalid_lookup')
  expect((await getQueue()).students[0].status).toBe('invalid_lookup')
  await Student.updateOne({ _id: student._id }, { $set: { status: 'inactive' } })
  expect(await getHealth()).toBe('inactive')
  expect((await getQueue()).total).toBe(0)
})
