import { afterAll, afterEach, beforeAll, expect, it, jest } from '@jest/globals'
import request from 'supertest'
import { createApp } from '../../src/app'
import { LEVEL6_NARRATION } from '../../src/kg/level6-content'
import { School } from '../../src/models/School'
import { Student } from '../../src/models/Student'
import { Teacher } from '../../src/models/Teacher'
import { AzureVoiceProvider } from '../../src/providers/voice/AzureVoiceProvider'
import { KGSpeechService } from '../../src/services/kg-speech.service'
import { signToken } from '../../src/utils/jwt'
import { clearTestDatabase, connectTestDatabase, disconnectTestDatabase } from './dbTestUtils'

const app = createApp()

beforeAll(connectTestDatabase)
afterAll(disconnectTestDatabase)
afterEach(async () => {
  jest.restoreAllMocks()
  await clearTestDatabase()
})

async function makeIdentities() {
  const school = await School.create({ name: 'Level 6 Preview School', code: 'L6PREV01', passwordHash: 'hash' })
  const teacher = await Teacher.create({ schoolId: school._id, name: 'Level 6 Teacher', email: 'l6@example.test', passwordHash: 'hash' })
  const student = await Student.create({
    schoolId: school._id, teacherId: teacher._id, fullName: 'Level 6 Student',
    rollNumber: 'l6-1', grade: 0, passwordHash: 'hash', avatarType: 'GIRL', status: 'active',
  })
  const token = (sub: string, role: 'TEACHER' | 'SCHOOL_ADMIN' | 'STUDENT') =>
    `Bearer ${signToken({ sub, role, schoolId: school._id.toString() })}`
  return {
    teacherAuthorization: token(teacher._id.toString(), 'TEACHER'),
    adminAuthorization: token(school._id.toString(), 'SCHOOL_ADMIN'),
    studentAuthorization: token(student._id.toString(), 'STUDENT'),
  }
}

it('keeps Level 6 preview endpoints staff-only', async () => {
  const { teacherAuthorization, adminAuthorization, studentAuthorization } = await makeIdentities()
  await request(app).get('/api/kg-level6-preview/narration/letter-a').expect(401)
  await request(app).post('/api/kg-level6-preview/attempt').send({ letter: 'A' }).expect(401)
  await request(app).get('/api/kg-level6-preview/narration/letter-a')
    .set('Authorization', studentAuthorization).expect(403)
  await request(app).post('/api/kg-level6-preview/attempt')
    .set('Authorization', studentAuthorization).send({ letter: 'A', durationMs: 1000, noSpeech: true }).expect(403)

  jest.spyOn(AzureVoiceProvider.prototype, 'synthesizeUncached')
    .mockResolvedValue({ audio: Buffer.from('audio'), contentType: 'audio/mpeg' })
  await request(app).get('/api/kg-level6-preview/narration/letter-a')
    .set('Authorization', teacherAuthorization).expect(200)
  await request(app).get('/api/kg-level6-preview/narration/letter-a')
    .set('Authorization', adminAuthorization).expect(200)
})

it('serves the local Level 6 MP4 only through staff-issued playback tickets', async () => {
  const { teacherAuthorization, studentAuthorization } = await makeIdentities()
  await request(app).get('/api/kg-level6-preview/video/playback').expect(401)
  await request(app)
    .get('/api/kg-level6-preview/video/playback')
    .set('Authorization', studentAuthorization)
    .expect(403)

  const playback = await request(app)
    .get('/api/kg-level6-preview/video/playback')
    .set('Authorization', teacherAuthorization)
    .expect(200)
  expect(playback.body.data.url).toMatch(/^\/api\/kg-level6-preview\/video\/stream\/v1\./)
  expect(playback.body.data.contentType).toBe('video/mp4')

  await request(app)
    .get(playback.body.data.url)
    .set('Range', 'bytes=0-99')
    .expect(206)
    .expect('Content-Type', 'video/mp4')
    .expect('Accept-Ranges', 'bytes')
    .expect('Cross-Origin-Resource-Policy', 'cross-origin')
})

it('serves only fixed Level 6 vowel narration', async () => {
  const { teacherAuthorization } = await makeIdentities()
  const synthesize = jest.spyOn(AzureVoiceProvider.prototype, 'synthesizeUncached')
    .mockResolvedValue({ audio: Buffer.from('audio'), contentType: 'audio/mpeg' })
  for (const id of Object.keys(LEVEL6_NARRATION)) {
    await request(app).get(`/api/kg-level6-preview/narration/${id}`)
      .set('Authorization', teacherAuthorization)
      .expect('Cache-Control', 'private, no-store')
      .expect(200)
  }
  await request(app).get('/api/kg-level6-preview/narration/custom-text')
    .set('Authorization', teacherAuthorization).expect(404)
  expect(synthesize.mock.calls.map(([text]) => text)).toEqual(Object.values(LEVEL6_NARRATION))
})

it('grades the exact vowel server-side and rejects an untrusted outcome', async () => {
  const { teacherAuthorization } = await makeIdentities()
  const transcribe = jest.spyOn(KGSpeechService, 'transcribe')
    .mockResolvedValueOnce({ transcript: 'the vowel A', available: true, provider: 'test' } as never)
    .mockResolvedValueOnce({ transcript: 'A', available: true, provider: 'test' } as never)

  const submit = (letter: string, outcome: string) => request(app)
    .post('/api/kg-level6-preview/attempt')
    .set('Authorization', teacherAuthorization)
    .send({ letter, durationMs: 1000, mimeType: 'audio/webm', audioBase64: 'Y'.repeat(160), outcome })

  expect((await submit('A', 'incorrect').expect(200)).body.data).toEqual({ outcome: 'correct' })
  expect((await submit('E', 'correct').expect(200)).body.data).toEqual({ outcome: 'incorrect' })
  expect(transcribe).toHaveBeenCalledTimes(2)

  await request(app).post('/api/kg-level6-preview/attempt')
    .set('Authorization', teacherAuthorization)
    .send({ letter: 'X', durationMs: 1000, noSpeech: true }).expect(400)
})
