import { Teacher } from '../../src/models/Teacher'
import request from 'supertest'
import mongoose from 'mongoose'
import { createApp } from '../../src/app'
import { env } from '../../src/config/env'
import { School } from '../../src/models/School'
import { Student } from '../../src/models/Student'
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
