import { afterAll, afterEach, beforeAll, expect, it, jest } from '@jest/globals'
import request from 'supertest'

const originalFlag = process.env.KG_LEVEL7_STUDENT_ENABLED
process.env.KG_LEVEL7_STUDENT_ENABLED = 'true'
jest.resetModules()

const { createApp } = require('../../src/app') as typeof import('../../src/app')
const { KGAlphabetProgress } = require('../../src/models/KGAlphabetProgress') as typeof import('../../src/models/KGAlphabetProgress')
const { KGLevel2Progress } = require('../../src/models/KGLevel2Progress') as typeof import('../../src/models/KGLevel2Progress')
const { KGContinuationProgress } = require('../../src/models/KGContinuationProgress') as typeof import('../../src/models/KGContinuationProgress')
const { KGContinuationAttempt } = require('../../src/models/KGContinuationAttempt') as typeof import('../../src/models/KGContinuationAttempt')
const { Teacher } = require('../../src/models/Teacher') as typeof import('../../src/models/Teacher')
const { School } = require('../../src/models/School') as typeof import('../../src/models/School')
const { Student } = require('../../src/models/Student') as typeof import('../../src/models/Student')
const { KGSpeechService } = require('../../src/services/kg-speech.service') as typeof import('../../src/services/kg-speech.service')
const { gradeLevel7StageTranscription } = require('../../src/kg/student-continuation-catalog') as typeof import('../../src/kg/student-continuation-catalog')
const { ApiError } = require('../../src/utils/ApiError') as typeof import('../../src/utils/ApiError')
const { AzureVoiceProvider } = require('../../src/providers/voice/AzureVoiceProvider') as typeof import('../../src/providers/voice/AzureVoiceProvider')
const { signToken } = require('../../src/utils/jwt') as typeof import('../../src/utils/jwt')
const { connectTestDatabase, disconnectTestDatabase, clearTestDatabase } =
  require('./dbTestUtils') as typeof import('./dbTestUtils')

const app = createApp()
const localeCodes = ['en-IN', 'hi-IN', 'mr-IN'] as const
type Locale = (typeof localeCodes)[number]
type Stage = 'first-letter' | 'second-letter' | 'whole-word'

beforeAll(connectTestDatabase)
afterAll(async () => {
  await disconnectTestDatabase()
  if (originalFlag === undefined) delete process.env.KG_LEVEL7_STUDENT_ENABLED
  else process.env.KG_LEVEL7_STUDENT_ENABLED = originalFlag
})
afterEach(async () => {
  jest.restoreAllMocks()
  await clearTestDatabase()
})

it('publishes Level 7 in the student catalog by default and retains an explicit disable switch', () => {
  const previous = process.env.KG_LEVEL7_STUDENT_ENABLED
  let defaultLevels: number[] = []
  let disabledLevels: number[] = []
  try {
    delete process.env.KG_LEVEL7_STUDENT_ENABLED
    jest.isolateModules(() => {
      const catalog = require('../../src/kg/student-continuation-catalog') as typeof import('../../src/kg/student-continuation-catalog')
      defaultLevels = [...catalog.KG_CONTINUATION_LEVELS]
    })
    process.env.KG_LEVEL7_STUDENT_ENABLED = 'false'
    jest.isolateModules(() => {
      const catalog = require('../../src/kg/student-continuation-catalog') as typeof import('../../src/kg/student-continuation-catalog')
      disabledLevels = [...catalog.KG_CONTINUATION_LEVELS]
    })
  } finally {
    if (previous === undefined) delete process.env.KG_LEVEL7_STUDENT_ENABLED
    else process.env.KG_LEVEL7_STUDENT_ENABLED = previous
  }
  expect(defaultLevels).toEqual([3, 4, 5, 6, 7])
  expect(disabledLevels).toEqual([3, 4, 5, 6])
})

async function fixture() {
  const school = await School.create({
    name: 'KG Level 7 Students', code: 'KG7STU01', passwordHash: 'hash', status: 'active',
  })
  const student = await Student.create({
    schoolId: school._id, fullName: 'KG Learner', rollNumber: 'kg7-student',
    grade: 0, passwordHash: 'hash', avatarType: 'GIRL', status: 'active', kgAlphabetPilotEnabled: true,
  })
  const completedAt = new Date()
  await KGAlphabetProgress.create({ studentId: student._id, schoolId: school._id, currentIndex: 8 })
  await KGLevel2Progress.create({ studentId: student._id, schoolId: school._id, currentIndex: 6, completedAt })
  for (const [level, count] of [[3, 6], [4, 6], [5, 4]] as const) {
    await KGContinuationProgress.create({
      studentId: student._id, schoolId: school._id, level, currentIndex: count, completedAt,
    })
  }
  const authorization = 'Bearer ' + signToken({
    sub: student._id.toString(), schoolId: school._id.toString(), role: 'STUDENT', sv: 0,
  })
  return { student, school, authorization }
}

async function intro(authorization: string, studentId: unknown, level = 7) {
  const base = `/api/kg-continuation/${level}`
  const started = await request(app).post(base + '/intro/start').set('Authorization', authorization).expect(200)
  const playbackId: string = started.body.data.playbackId
  await KGContinuationProgress.updateOne(
    { studentId, level }, { $set: { introStartedAt: new Date(Date.now() - (level === 5 ? 61_000 : 91_000)) } },
  )
  await request(app).post(base + '/intro/complete').set('Authorization', authorization)
    .send({ playbackId, videoEnded: true }).expect(200)
  return { Authorization: authorization, 'X-KG-Continuation-Intro': playbackId }
}

function transcriptFor(target: string, language: Locale) {
  if (language === 'en-IN') return target
  const script: Record<string, string> = {
    M: 'एम', Y: 'वाई', N: 'एन', O: 'ओ', F: 'एफ़', S: 'एस', T: 'टी', W: 'डब्ल्यू', E: 'ई',
    MY: 'माय', NO: 'नो', OF: 'ऑफ़', SO: 'सो', TO: 'तू', WE: 'वी',
  }
  return script[target]
}

async function acknowledge(headers: Record<string, string>, submissionId: string, level = 7) {
  const feedback = await request(app)
    .get(`/api/kg-continuation/${level}/attempt/${submissionId}/feedback-audio`)
    .set(headers).expect(200)
  expect(feedback.headers['x-voice-provider']).toBe('azure')
  expect(feedback.headers['x-kg-feedback-receipt']).toMatch(/^v1\./)
  return request(app).post(`/api/kg-continuation/${level}/attempt/${submissionId}/feedback-played`)
    .set(headers).send({ feedbackReceipt: feedback.headers['x-kg-feedback-receipt'] }).expect(200)
}

it('serves the Level 7 student map entry only after the current Level 5 prerequisite', async () => {
  const { student, school, authorization } = await fixture()
  const overview = await request(app).get('/api/kg-continuation/overview').set('Authorization', authorization).expect(200)
  expect(overview.body.data).toMatchObject({
    nextLevel: 7,
    unavailableLevels: [6, 8, 9, 10],
  })
  expect(overview.body.data.levels.at(-1)).toMatchObject({
    level: 7, title: 'Two-Letter Words', status: 'CURRENT',
  })
  await request(app).get('/api/kg-continuation/7/state').expect(401)
  await request(app).get('/api/kg-continuation/7/state')
    .set('Authorization', 'Bearer ' + signToken({
      sub: (await Teacher.create({ schoolId: school._id, name: 'QA Teacher', email: 'qa@school.test', passwordHash: 'fixture' })).id, schoolId: school._id.toString(), role: 'TEACHER', sv: 0,
    })).expect(403)

  await KGContinuationProgress.updateOne({ studentId: student._id, level: 5 }, { $unset: { completedAt: 1 } })
  await request(app).get('/api/kg-continuation/7/state').set('Authorization', authorization).expect(403)
})

it('requires approved students to finish the five vowels before Level 7', async () => {
  const { student, school, authorization } = await fixture()
  await Student.updateOne({ _id: student._id }, { $set: { kgLevel6ReleaseApproved: true } })
  const overview = () => request(app).get('/api/kg-continuation/overview').set('Authorization', authorization)
  const state = () => request(app).get('/api/kg-continuation/7/state').set('Authorization', authorization)
  const before = (await overview().expect(200)).body.data
  expect(before.nextLevel).toBe(6)
  expect(before.levels.at(-1)).toMatchObject({ level: 7, status: 'LOCKED' })
  await state().expect(403)
  const progress = await KGContinuationProgress.create({
    studentId: student._id, schoolId: school._id, level: 6, currentIndex: 4,
  })
  await state().expect(403)
  await KGContinuationProgress.updateOne({ _id: progress._id }, {
    $set: { currentIndex: 5, completedAt: new Date() },
  })
  expect((await overview().expect(200)).body.data.nextLevel).toBe(7)
  await state().expect(200)
})

it('grades every word stage in English, Hindi, and Marathi and rejects uncertain exact transcripts', () => {
  const words = ['MY', 'NO', 'OF', 'SO', 'TO', 'WE'] as const
  const stages: Stage[] = ['first-letter', 'second-letter', 'whole-word']
  for (const word of words) {
    for (const stage of stages) {
      const target = stage === 'first-letter' ? word[0] : stage === 'second-letter' ? word[1] : word
      for (const language of localeCodes) {
        expect(gradeLevel7StageTranscription(transcriptFor(target, language), word, stage, false)).toBe('correct')
      }
      expect(gradeLevel7StageTranscription(target, word, stage, true)).toBe('unclear')
    }
  }
})

it('unlocks Level 7 immediately after server-acknowledged completion of Level 5', async () => {
  const { student, authorization } = await fixture()
  await KGContinuationProgress.updateOne(
    { studentId: student._id, level: 5 }, { $set: { currentIndex: 3 }, $unset: { completedAt: 1 } },
  )
  const headers = await intro(authorization, student._id, 5)
  jest.spyOn(AzureVoiceProvider.prototype, 'synthesizeUncached')
    .mockResolvedValue({ audio: Buffer.alloc(512, 65), contentType: 'audio/mpeg' })
  jest.spyOn(KGSpeechService, 'transcribe').mockResolvedValue({
    transcript: 'zee', available: true, provider: 'sarvam', languageCode: 'en-IN',
  } as never)
  const submissionId = 'kg5-final-z-12345'
  const attempt = await request(app).post('/api/kg-continuation/5/attempt').set(headers).send({
    letter: 'Z', submissionId, durationMs: 1000, mimeType: 'audio/webm', audioBase64: 'Y'.repeat(160),
  }).expect(200)
  expect(attempt.body.data.outcome).toBe('correct')
  const completed = await acknowledge(headers, submissionId, 5)
  expect(completed.body.data).toMatchObject({ completed: true, currentIndex: 4 })

  const overview = await request(app).get('/api/kg-continuation/overview')
    .set('Authorization', authorization).expect(200)
  expect(overview.body.data.nextLevel).toBe(7)
  expect(overview.body.data.levels.at(-1)).toMatchObject({ level: 7, status: 'CURRENT' })
  expect((await request(app).get('/api/kg-continuation/7/state')
    .set('Authorization', authorization).expect(200)).body.data).toMatchObject({
    currentIndex: 0, currentStage: 'first-letter', activity: { letter: 'MY' },
  })
})

it('persists each correct word stage only after audio acknowledgement across English, Hindi, and Marathi', async () => {
  const { student, authorization } = await fixture()
  const headers = await intro(authorization, student._id)
  const synthesize = jest.spyOn(AzureVoiceProvider.prototype, 'synthesizeUncached')
    .mockResolvedValue({ audio: Buffer.alloc(512, 65), contentType: 'audio/mpeg' })
  const transcribe = jest.spyOn(KGSpeechService, 'transcribe')
  const words = ['MY', 'NO', 'OF', 'SO', 'TO', 'WE'] as const
  const stages: Stage[] = ['first-letter', 'second-letter', 'whole-word']
  let submissions = 0

  for (const word of words) {
    for (const stage of stages) {
      const target = stage === 'first-letter' ? word[0] : stage === 'second-letter' ? word[1] : word
      const language = localeCodes[submissions % localeCodes.length]
      const submissionId = `kg7-flow-${String(submissions).padStart(3, '0')}-answer`
      transcribe.mockResolvedValueOnce({
        transcript: transcriptFor(target, language), available: true, provider: 'sarvam', languageCode: language,
      } as never)
      const body = {
        letter: word, stage, submissionId, durationMs: 1000, languageCode: language,
        mimeType: 'audio/webm', audioBase64: 'Y'.repeat(160),
      }
      const attempt = await request(app).post('/api/kg-continuation/7/attempt').set(headers).send(body).expect(200)
      expect(attempt.body.data).toMatchObject({
        outcome: 'correct', languageCode: language,
        state: { currentIndex: words.indexOf(word), currentStage: stage },
      })
      expect(transcribe).toHaveBeenLastCalledWith(expect.objectContaining({ languageCode: language }))
      const duplicate = await request(app).post('/api/kg-continuation/7/attempt').set(headers).send(body).expect(200)
      expect(duplicate.body.data.duplicate).toBe(true)
      expect(transcribe).toHaveBeenCalledTimes(submissions + 1)

      const response = await acknowledge(headers, submissionId)
      const nextStage = stage === 'first-letter' ? 'second-letter'
        : stage === 'second-letter' ? 'whole-word' : 'first-letter'
      expect(response.body.data).toMatchObject({
        currentIndex: words.indexOf(word) + (stage === 'whole-word' ? 1 : 0),
        currentStage: nextStage,
      })
      expect(synthesize).toHaveBeenLastCalledWith(expect.any(String), { language })
      submissions += 1
    }
  }

  expect(submissions).toBe(18)
  expect(transcribe).toHaveBeenCalledTimes(18)
  expect(await KGContinuationAttempt.countDocuments({ studentId: student._id, level: 7 })).toBe(18)
  expect(await KGContinuationProgress.findOne({ studentId: student._id, level: 7 })).toMatchObject({
    currentIndex: 6, currentStage: 'first-letter',
  })
})

it('keeps silence, wrong speech, and provider failures retryable without skipping the saved stage', async () => {
  const { student, authorization } = await fixture()
  const headers = await intro(authorization, student._id)
  jest.spyOn(AzureVoiceProvider.prototype, 'synthesizeUncached')
    .mockResolvedValue({ audio: Buffer.alloc(512, 65), contentType: 'audio/mpeg' })
  const transcribe = jest.spyOn(KGSpeechService, 'transcribe')
    .mockResolvedValueOnce({ transcript: 'M', uncertain: true, available: true, provider: 'sarvam' } as never)
    .mockResolvedValueOnce({ transcript: 'banana', available: true, provider: 'sarvam' } as never)
    .mockRejectedValueOnce(ApiError.provider('provider unavailable'))
    .mockResolvedValueOnce({ transcript: 'एम', available: true, provider: 'sarvam', languageCode: 'hi-IN' } as never)
  let number = 0
  const submit = (body: Record<string, unknown>) => {
    number += 1
    return request(app).post('/api/kg-continuation/7/attempt').set(headers).send({
      letter: 'MY', durationMs: 1000, languageCode: 'hi-IN',
      submissionId: `kg7-retry-${String(number).padStart(3, '0')}`,
      ...body,
    })
  }

  const silence = await submit({ stage: 'first-letter', noSpeech: true }).expect(200)
  expect(silence.body.data.outcome).toBe('unclear')
  await acknowledge(headers, silence.body.data.submissionId)
  expect((await request(app).get('/api/kg-continuation/7/state').set('Authorization', authorization).expect(200))
    .body.data.currentStage).toBe('first-letter')

  const uncertain = await submit({ stage: 'first-letter', mimeType: 'audio/webm', audioBase64: 'Y'.repeat(160) }).expect(200)
  expect(uncertain.body.data.outcome).toBe('unclear')
  await acknowledge(headers, uncertain.body.data.submissionId)

  const wrong = await submit({ stage: 'first-letter', mimeType: 'audio/webm', audioBase64: 'Y'.repeat(160) }).expect(200)
  expect(wrong.body.data.outcome).toBe('incorrect')
  await acknowledge(headers, wrong.body.data.submissionId)
  await submit({ stage: 'first-letter', mimeType: 'audio/webm', audioBase64: 'Y'.repeat(160) }).expect(502)
  expect((await KGContinuationAttempt.find({ studentId: student._id, level: 7 })).map((attempt) => attempt.outcome))
    .toEqual(['unclear', 'unclear', 'incorrect'])

  const correct = await submit({ stage: 'first-letter', mimeType: 'audio/webm', audioBase64: 'Y'.repeat(160) }).expect(200)
  expect(correct.body.data.outcome).toBe('correct')
  await acknowledge(headers, correct.body.data.submissionId)
  expect((await request(app).get('/api/kg-continuation/7/state').set('Authorization', authorization).expect(200))
    .body.data.currentStage).toBe('second-letter')
})
