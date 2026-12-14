import { afterAll, afterEach, beforeAll, expect, it, jest } from '@jest/globals'
import request from 'supertest'
import { createApp } from '../../src/app'
import { KGAlphabetAttempt } from '../../src/models/KGAlphabetAttempt'
import { KGAlphabetProgress } from '../../src/models/KGAlphabetProgress'
import { KGAlphabetSubmission } from '../../src/models/KGAlphabetSubmission'
import { School } from '../../src/models/School'
import { Student } from '../../src/models/Student'
import { Teacher } from '../../src/models/Teacher'
import { PythonVoiceProvider } from '../../src/providers/voice/PythonVoiceProvider'
import { AzureVoiceProvider } from '../../src/providers/voice/AzureVoiceProvider'
import { KGSpeechService } from '../../src/services/kg-speech.service'
import { ApiError } from '../../src/utils/ApiError'
import { signToken } from '../../src/utils/jwt'
import { clearTestDatabase, connectTestDatabase, disconnectTestDatabase } from './dbTestUtils'

const app = createApp()
const activityWords = [
  ['kg07-listen-find-my', 'MY'],
  ['kg07-repeat-no', 'NO'],
  ['kg07-speak-of', 'OF'],
  ['kg07-match-so', 'SO'],
  ['kg07-missing-to', 'TO'],
  ['kg07-identify-we', 'WE'],
] as const

beforeAll(connectTestDatabase)
afterAll(disconnectTestDatabase)
afterEach(async () => {
  jest.restoreAllMocks()
  await clearTestDatabase()
})

async function makeIdentities() {
  const school = await School.create({ name: 'Level 7 Preview School', code: 'L7PREV01', passwordHash: 'hash' })
  const teacher = await Teacher.create({
    schoolId: school._id, name: 'Level 7 Teacher', email: 'l7@example.test', passwordHash: 'hash',
  })
  const student = await Student.create({
    schoolId: school._id, teacherId: teacher._id, fullName: 'Level 7 Student',
    rollNumber: 'l7-1', grade: 0, passwordHash: 'hash', avatarType: 'GIRL', status: 'active',
  })
  const token = (sub: string, role: 'TEACHER' | 'SCHOOL_ADMIN' | 'STUDENT') =>
    `Bearer ${signToken({ sub, role, schoolId: school._id.toString() })}`
  return {
    school,
    teacherAuthorization: token(teacher._id.toString(), 'TEACHER'),
    adminAuthorization: token(school._id.toString(), 'SCHOOL_ADMIN'),
    studentAuthorization: token(student._id.toString(), 'STUDENT'),
  }
}

it('serves only fixed Level 7 narration through existing educator-only audio preview', async () => {
  const { teacherAuthorization, adminAuthorization, studentAuthorization } = await makeIdentities()
  const synthesizeAzure = jest.spyOn(AzureVoiceProvider.prototype, 'synthesizeUncached').mockResolvedValue({
    audio: Buffer.alloc(500, 65),
    contentType: 'audio/mpeg',
  })
  const synthesizePython = jest.spyOn(PythonVoiceProvider.prototype, 'synthesize')

  await request(app).get('/api/kg-alphabet/preview/audio/v1/kg07-teach-my').expect(401)
  await request(app).get('/api/kg-alphabet/preview/audio/v1/kg07-teach-my')
    .set('Authorization', studentAuthorization).expect(403)

  for (const id of [
    'kg07-greeting',
    ...['my', 'no', 'of', 'so', 'to', 'we'].flatMap((word) => [
      `kg07-stage-first-${word}`,
      `kg07-stage-second-${word}`,
    ]),
    'kg07-teach-my', 'kg07-explain-my', 'kg07-prompt-my',
    'kg07-teach-no', 'kg07-explain-no', 'kg07-prompt-no',
    'kg07-teach-of', 'kg07-explain-of', 'kg07-prompt-of',
    'kg07-teach-so', 'kg07-explain-so', 'kg07-prompt-so',
    'kg07-teach-to', 'kg07-explain-to', 'kg07-prompt-to',
    'kg07-teach-we', 'kg07-explain-we', 'kg07-prompt-we',
    'kg07-correct', 'kg07-retry', 'kg07-language-switch',
  ]) {
    await request(app).get(`/api/kg-alphabet/preview/audio/v1/${id}`)
      .set('Authorization', teacherAuthorization)
      .expect('Cache-Control', 'private, no-store')
      .expect('X-Voice-Provider', 'azure-neural')
      .expect('X-Voice-Locale', 'en-IN')
      .expect(200)
  }
  await request(app).get('/api/kg-alphabet/preview/audio/v1/custom-text')
    .set('Authorization', teacherAuthorization).expect(404)
  await request(app).get('/api/kg-alphabet/preview/audio/v2/kg07-teach-my')
    .set('Authorization', teacherAuthorization).expect(404)
  await request(app).get('/api/kg-alphabet/preview/audio/v1/kg07-correct')
    .set('Authorization', adminAuthorization).expect(200)
  await request(app).get('/api/kg-alphabet/preview/audio/v1/kg07-teach-my-hi-IN')
    .set('Authorization', teacherAuthorization)
    .expect('X-Voice-Provider', 'azure-neural')
    .expect('X-Voice-Locale', 'hi-IN')
    .expect(200)
  await request(app).get('/api/kg-alphabet/preview/audio/v1/kg07-teach-my-mr-IN')
    .set('Authorization', teacherAuthorization)
    .expect('X-Voice-Provider', 'azure-neural')
    .expect('X-Voice-Locale', 'mr-IN')
    .expect(200)
  await request(app).get('/api/kg-alphabet/preview/audio/v1/kg07-help-my-first-letter-hi-IN')
    .set('Authorization', teacherAuthorization)
    .expect('X-Voice-Locale', 'hi-IN')
    .expect(200)
  await request(app).get('/api/kg-alphabet/preview/audio/v1/kg07-help-my-first-letter-mr-IN')
    .set('Authorization', teacherAuthorization)
    .expect('X-Voice-Locale', 'mr-IN')
    .expect(200)
  await request(app).get('/api/kg-alphabet/preview/audio/v1/kg07-language-switch-hi-IN')
    .set('Authorization', teacherAuthorization)
    .expect('X-Voice-Locale', 'hi-IN')
    .expect(200)
  await request(app).get('/api/kg-alphabet/preview/audio/v1/kg07-language-switch-mr-IN')
    .set('Authorization', teacherAuthorization)
    .expect('X-Voice-Locale', 'mr-IN')
    .expect(200)
  expect(synthesizeAzure).toHaveBeenCalledTimes(41)
  expect(synthesizeAzure.mock.calls[0]?.[1]).toEqual({ language: 'en-IN' })
  expect(synthesizeAzure.mock.calls[35]?.[1]).toEqual({ language: 'hi-IN' })
  expect(synthesizeAzure.mock.calls[36]?.[1]).toEqual({ language: 'mr-IN' })
  expect(synthesizeAzure.mock.calls[37]?.[1]).toEqual({ language: 'hi-IN' })
  expect(synthesizeAzure.mock.calls[37]?.[0]).toContain('Say M.')
  expect(synthesizeAzure.mock.calls[38]?.[1]).toEqual({ language: 'mr-IN' })
  expect(synthesizeAzure.mock.calls[39]?.[1]).toEqual({ language: 'hi-IN' })
  expect(synthesizeAzure.mock.calls[40]?.[1]).toEqual({ language: 'mr-IN' })
  expect(synthesizePython).not.toHaveBeenCalled()
})

it('serves localized first and second letter prompts for all six words', async () => {
  const { teacherAuthorization } = await makeIdentities()
  const synthesizeAzure = jest.spyOn(AzureVoiceProvider.prototype, 'synthesizeUncached').mockResolvedValue({
    audio: Buffer.alloc(500, 65),
    contentType: 'audio/mpeg',
  })

  for (const language of ['hi-IN', 'mr-IN'] as const) {
    for (const [, word] of activityWords) {
      for (const [stage, letter] of [
        ['first', word.slice(0, 1)],
        ['second', word.slice(1, 2)],
      ] as const) {
        await request(app)
          .get(`/api/kg-alphabet/preview/audio/v1/kg07-stage-${stage}-${word.toLowerCase()}-${language}`)
          .set('Authorization', teacherAuthorization)
          .expect('X-Voice-Provider', 'azure-neural')
          .expect('X-Voice-Locale', language)
          .expect(200)
      }
    }
  }

  expect(synthesizeAzure).toHaveBeenCalledTimes(24)
  expect(synthesizeAzure.mock.calls[0]?.[0]).toContain('पहला अक्षर एम')
  expect(synthesizeAzure.mock.calls[0]?.[0]).toContain('Say M.')
  expect(synthesizeAzure.mock.calls[0]?.[1]).toEqual({ language: 'hi-IN' })
  expect(synthesizeAzure.mock.calls[12]?.[0]).toContain('पहिले अक्षर एम')
  expect(synthesizeAzure.mock.calls[12]?.[0]).toContain('Say M.')
  expect(synthesizeAzure.mock.calls[12]?.[1]).toEqual({ language: 'mr-IN' })
})

it('surfaces Azure preview failures without silently switching providers', async () => {
  const { teacherAuthorization } = await makeIdentities()
  jest.spyOn(AzureVoiceProvider.prototype, 'synthesizeUncached')
    .mockRejectedValue(new ApiError(503, 'TTS_SERVICE_UNAVAILABLE', 'Azure TTS is unavailable'))
  const synthesizePython = jest.spyOn(PythonVoiceProvider.prototype, 'synthesize')

  await request(app).get('/api/kg-alphabet/preview/audio/v1/kg07-greeting')
    .set('Authorization', teacherAuthorization)
    .expect(503)
  expect(synthesizePython).not.toHaveBeenCalled()
})

it('grades the six real Level 7 transcripts through staff preview without saving student progress', async () => {
  const { teacherAuthorization, school } = await makeIdentities()
  const transcribe = jest.spyOn(KGSpeechService, 'transcribe')
  for (const [, word] of activityWords) {
    transcribe.mockResolvedValueOnce({ transcript: word, available: true, provider: 'test' } as never)
  }
  transcribe
    .mockResolvedValueOnce({ transcript: 'MY book', available: true, provider: 'test' } as never)
    .mockResolvedValueOnce({ transcript: 'banana', confidence: 0.1, uncertain: true, available: true, provider: 'test' } as never)
    .mockResolvedValueOnce({ transcript: 'Mai', confidence: 0.2, uncertain: true, available: true, provider: 'test' } as never)

  const submit = (activityId: string, extra: Record<string, unknown> = {}) => request(app)
    .post('/api/kg-alphabet/preview/attempt')
    .set('Authorization', teacherAuthorization)
    .send({
      activityId, durationMs: 1000, mimeType: 'audio/webm',
      audioBase64: 'Y'.repeat(160), outcome: 'correct', transcript: 'forged', ...extra,
    })

  for (const [activityIndex, [activityId, word]] of activityWords.entries()) {
    const languageCode = (['en-IN', 'hi-IN', 'mr-IN'] as const)[activityIndex % 3]
    const response = await submit(activityId, { languageCode }).expect(200)
    expect(response.body.data).toMatchObject({
      outcome: 'correct', advance: true, transcript: word, feedbackAudioId: 'kg07-correct', preview: true,
    })
  }
  const incorrect = await submit(activityWords[0][0]).expect(200)
  expect(incorrect.body.data).toMatchObject({
    outcome: 'incorrect', advance: false, transcript: 'MY book', feedbackAudioId: 'kg07-retry',
  })
  const unclear = await submit(activityWords[5][0]).expect(200)
  expect(unclear.body.data).toMatchObject({
    outcome: 'unclear', advance: false, transcript: 'banana', feedbackAudioId: 'kg07-retry',
  })
  const myVariant = await submit(activityWords[0][0]).expect(200)
  expect(myVariant.body.data).toMatchObject({
    outcome: 'correct', advance: true, transcript: 'Mai', feedbackAudioId: 'kg07-correct',
  })
  await submit(activityWords[0][0], { noSpeech: true, audioBase64: undefined, mimeType: undefined })
    .expect(200)
    .expect((response) => expect(response.body.data).toMatchObject({
      outcome: 'unclear', advance: false, transcript: '', preview: true,
    }))
  expect(transcribe).toHaveBeenCalledTimes(9)
  expect(transcribe.mock.calls.slice(0, 6).map(([input]) => input.languageCode)).toEqual([
    'en-IN', 'hi-IN', 'mr-IN', 'en-IN', 'hi-IN', 'mr-IN',
  ])
  expect(await KGAlphabetAttempt.countDocuments()).toBe(0)
  expect(await KGAlphabetProgress.countDocuments({ schoolId: school._id })).toBe(0)
  expect(await KGAlphabetSubmission.countDocuments()).toBe(0)
})

it('keeps speech checking educator-only and rejects unapproved Level 7 activities or invalid recordings', async () => {
  const { teacherAuthorization, studentAuthorization } = await makeIdentities()
  const transcribe = jest.spyOn(KGSpeechService, 'transcribe')
    .mockResolvedValue({ transcript: 'MY', available: true, provider: 'test' } as never)

  await request(app).post('/api/kg-alphabet/preview/attempt')
    .send({ activityId: activityWords[0][0], durationMs: 1000, noSpeech: true }).expect(401)
  await request(app).post('/api/kg-alphabet/preview/attempt')
    .set('Authorization', studentAuthorization)
    .send({ activityId: activityWords[0][0], durationMs: 1000, noSpeech: true }).expect(403)
  await request(app).post('/api/kg-alphabet/preview/attempt')
    .set('Authorization', teacherAuthorization)
    .send({ activityId: 'kg07-unapproved', durationMs: 1000, noSpeech: true }).expect(400)
  await request(app).post('/api/kg-alphabet/preview/attempt')
    .set('Authorization', teacherAuthorization)
    .send({
      activityId: activityWords[0][0], durationMs: 12001,
      audioBase64: 'Y'.repeat(160), mimeType: 'audio/webm', outcome: 'correct',
    }).expect(400)
  await request(app).post('/api/kg-alphabet/preview/attempt')
    .set('Authorization', teacherAuthorization)
    .send({
      activityId: activityWords[0][0], durationMs: 1000,
      audioBase64: '***', mimeType: 'audio/webm', outcome: 'correct',
    }).expect(400)
  expect(transcribe).not.toHaveBeenCalled()
})

it('validates MY first, second and whole-word stages through the real preview pipeline', async () => {
  const { teacherAuthorization } = await makeIdentities()
  const transcribe = jest.spyOn(KGSpeechService, 'transcribe')
    .mockResolvedValueOnce({ transcript: 'em', available: true, provider: 'test' } as never)
    .mockResolvedValueOnce({ transcript: 'why', available: true, provider: 'test' } as never)
    .mockResolvedValueOnce({ transcript: 'Mai', available: true, provider: 'test' } as never)

  for (const [stage, outcome] of [
    ['first-letter', 'correct'],
    ['second-letter', 'correct'],
    ['whole-word', 'correct'],
  ] as const) {
    const response = await request(app).post('/api/kg-alphabet/preview/attempt')
      .set('Authorization', teacherAuthorization)
      .send({
        activityId: activityWords[0][0],
        stage,
        durationMs: 1000,
        mimeType: 'audio/webm',
        audioBase64: 'Y'.repeat(160),
      })
      .expect(200)
    expect(response.body.data).toMatchObject({ outcome, advance: true })
  }
  expect(transcribe).toHaveBeenCalledTimes(3)
})

it('validates English and Devanagari letter and word transcripts for all six Level 7 words', async () => {
  const { teacherAuthorization } = await makeIdentities()
  const transcripts = [
    'एम', 'वाई', 'माय',
    'एन', 'ओ', 'नो',
    'ओ', 'एफ', 'ऑफ',
    'एस', 'ओ', 'सो',
    'टी', 'ओ', 'टू',
    'डब्ल्यू', 'ई', 'वी',
  ]
  const transcribe = jest.spyOn(KGSpeechService, 'transcribe')
  for (const transcript of transcripts) {
    transcribe.mockResolvedValueOnce({ transcript, available: true, provider: 'test' } as never)
  }
  const languageCodes = ['en-IN', 'hi-IN', 'mr-IN'] as const
  let languageIndex = 0
  for (const [activityId] of activityWords) {
    for (const stage of ['first-letter', 'second-letter', 'whole-word'] as const) {
      const response = await request(app).post('/api/kg-alphabet/preview/attempt')
        .set('Authorization', teacherAuthorization)
        .send({
          activityId,
          stage,
          languageCode: languageCodes[languageIndex++ % languageCodes.length],
          durationMs: 1000,
          mimeType: 'audio/webm',
          audioBase64: 'Y'.repeat(160),
        })
        .expect(200)
      expect(response.body.data.outcome).toBe('correct')
    }
  }
  expect(transcribe).toHaveBeenCalledTimes(18)
  expect(transcribe.mock.calls.map(([input]) => input.languageCode)).toEqual(
    Array.from({ length: 18 }, (_, index) => languageCodes[index % languageCodes.length]),
  )
})

it('returns the recognized locale for auto-detected Level 7 preview speech', async () => {
  const { teacherAuthorization } = await makeIdentities()
  jest.spyOn(KGSpeechService, 'transcribe').mockResolvedValue({
    transcript: 'माय',
    available: true,
    provider: 'sarvam',
    languageCode: 'hi-IN',
  } as never)

  const response = await request(app).post('/api/kg-alphabet/preview/attempt')
    .set('Authorization', teacherAuthorization)
    .send({
      activityId: activityWords[0][0],
      stage: 'whole-word',
      durationMs: 1000,
      mimeType: 'audio/webm',
      audioBase64: 'Y'.repeat(160),
    })
    .expect(200)

  expect(response.body.data).toMatchObject({
    outcome: 'correct',
    advance: true,
    languageCode: 'hi-IN',
  })
})

it('explains Hindi and Marathi support requests without grading them as correct or advancing', async () => {
  const { teacherAuthorization } = await makeIdentities()
  const transcribe = jest.spyOn(KGSpeechService, 'transcribe')
    .mockResolvedValueOnce({
      transcript: 'मुझे समझ नहीं आया',
      available: true,
      provider: 'sarvam',
      languageCode: 'hi-IN',
    } as never)
    .mockResolvedValueOnce({
      transcript: 'मला समजले नाही',
      available: true,
      provider: 'sarvam',
      languageCode: 'mr-IN',
    } as never)

  for (const [languageCode, activityId, stage, feedbackAudioId] of [
    ['hi-IN', activityWords[0][0], 'first-letter', 'kg07-help-my-first-letter'],
    ['mr-IN', activityWords[1][0], 'second-letter', 'kg07-help-no-second-letter'],
  ] as const) {
    const response = await request(app).post('/api/kg-alphabet/preview/attempt')
      .set('Authorization', teacherAuthorization)
      .send({
        activityId,
        stage,
        durationMs: 1000,
        mimeType: 'audio/webm',
        audioBase64: 'Y'.repeat(160),
      })
      .expect(200)

    expect(response.body.data).toMatchObject({
      outcome: 'unclear',
      advance: false,
      supportRequested: true,
      feedbackAudioId,
      languageCode,
    })
  }
  expect(transcribe).toHaveBeenCalledTimes(2)
})

it('honors spoken English, Hindi, and Marathi teaching-language requests without advancing', async () => {
  const { teacherAuthorization } = await makeIdentities()
  const transcribe = jest.spyOn(KGSpeechService, 'transcribe')
    .mockResolvedValueOnce({
      transcript: 'Teach me in English',
      available: true,
      provider: 'sarvam',
      languageCode: 'mr-IN',
    } as never)
    .mockResolvedValueOnce({
      transcript: 'मुझे हिंदी में सिखाओ',
      available: true,
      provider: 'sarvam',
      languageCode: 'en-IN',
    } as never)
    .mockResolvedValueOnce({
      transcript: 'मला मराठीत शिकवा',
      available: true,
      provider: 'sarvam',
      languageCode: 'hi-IN',
    } as never)

  for (const [locale, transcriptLocale] of [
    ['en-IN', 'mr-IN'],
    ['hi-IN', 'en-IN'],
    ['mr-IN', 'hi-IN'],
  ] as const) {
    const response = await request(app).post('/api/kg-alphabet/preview/attempt')
      .set('Authorization', teacherAuthorization)
      .send({
        activityId: activityWords[0][0],
        stage: 'first-letter',
        languageCode: transcriptLocale,
        durationMs: 1000,
        mimeType: 'audio/webm',
        audioBase64: 'Y'.repeat(160),
      })
      .expect(200)

    expect(response.body.data).toMatchObject({
      outcome: 'unclear',
      advance: false,
      languageChangeRequested: true,
      requestedLanguageCode: locale,
      feedbackAudioId: 'kg07-language-switch',
    })
  }
  expect(transcribe).toHaveBeenCalledTimes(3)
})

it('keeps Level 7 unavailable to students by default', async () => {
  const { studentAuthorization } = await makeIdentities()
  await request(app).get('/api/kg-continuation/7/state')
    .set('Authorization', studentAuthorization)
    .expect(404)
  await request(app).post('/api/kg-continuation/7/attempt')
    .set('Authorization', studentAuthorization)
    .send({ letter: 'MY', durationMs: 1000, noSpeech: true })
    .expect(404)
})
