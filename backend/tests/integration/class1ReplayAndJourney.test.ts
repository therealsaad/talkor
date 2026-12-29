/** Real JWT/Express and disposable MongoMemoryServer acceptance tests for
 * Class 1 interactive journey map states and isolated Level 1 & Level 2 replay. */
import express from 'express'
import request from 'supertest'
import mongoose from 'mongoose'
import { createHash, randomUUID } from 'node:crypto'
import { MongoMemoryServer } from 'mongodb-memory-server'
import studentRoutes from '../../src/routes/spoken-v2-student.routes'
import * as voiceHandlers from '../../src/routes/spoken-v2-voice-handlers'
import * as speech from '../../src/providers/speech'
import { errorHandler } from '../../src/middleware/error'
import { School } from '../../src/models/School'
import { Student } from '../../src/models/Student'
import { CurriculumClass } from '../../src/models/CurriculumClass'
import { Level } from '../../src/models/Level'
import { Lesson } from '../../src/models/Lesson'
import { GuidedClassroomProgress } from '../../src/models/GuidedClassroomProgress'
import { GuidedReplayProgress } from '../../src/models/GuidedReplayProgress'
import { GuidedSchoolRelease, GuidedStudentConsent } from '../../src/models/GuidedSchoolRelease'
import { GuidedUnitSchoolRelease } from '../../src/models/GuidedUnitSchoolRelease'
import { HELLO_RELEASE_FILTER } from '../../src/services/spoken-v2-release'
import { GUIDED_REVISION, guidedSteps } from '../../src/curriculum/spoken-v2/guided-classroom'
import { COLOURS_LEVEL, coloursDraft, coloursMicroturnNarrationDraft } from '../../src/curriculum/spoken-v2/colours-authoring'
import { coloursProgressKey, coloursSteps } from '../../src/services/colours-guided-progress'
import { S3Service } from '../../src/services/S3Service'
import { StudentCurriculumService } from '../../src/services/student-curriculum.service'
import { replayProgressKey } from '../../src/services/guided-replay-progress'
import { signToken } from '../../src/utils/jwt'

const app = express()
app.use(express.json())
app.use('/student', studentRoutes)
app.use(errorHandler)

const dbName = 'talkora_replay_test_' + randomUUID().replace(/-/g, '')
let memory: MongoMemoryServer | null = null

const flags = [
  'TALKORA_SHARED_RATE_LIMITS',
  'TALKORA_GUIDED_SCHOOL_RELEASE_ENABLED',
  'TALKORA_GUIDED_PILOT_ENABLED',
  'TALKORA_GUIDED_PILOT_STUDENT_IDS',
  'TALKORA_GUIDED_PILOT_REVIEW_HASH',
  'TALKORA_COLOURS_STUDENT_ENABLED',
  'TALKORA_COLOURS_REVIEW_HASH',
  'TALKORA_COLOURS_QWEN_ENABLED',
  'TALKORA_GUIDED_QWEN_ENABLED',
  'TALKORA_GUIDED_CONVERSATION_ENABLED',
  'TALKORA_GUIDED_MEMORY_ENABLED',
] as const
const savedFlags = Object.fromEntries(flags.map(k => [k, process.env[k]]))

const wav = Buffer.alloc(16044)
wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8)
wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22)
wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28); wav.writeUInt16LE(2, 32)
wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(wav.length - 44, 40)
const sha256 = createHash('sha256').update(wav).digest('hex')

const helloReviewHash = createHash('sha256')
  .update(JSON.stringify(guidedSteps.map(({ line }) => ({ key: line.s3Key, sha256, textHash: line.textHash, tempo: line.tempo }))))
  .digest('hex')
const coloursReviewHash = createHash('sha256')
  .update(JSON.stringify(coloursMicroturnNarrationDraft().map(line => ({ key: line.s3Key, sha256, textHash: line.textHash, tempo: line.tempo }))))
  .digest('hex')

beforeAll(async () => {
  memory = await MongoMemoryServer.create({ binary: { version: process.env.MONGOMS_VERSION || '7.0.14' } })
  await mongoose.connect(memory.getUri(), { dbName, serverSelectionTimeoutMS: 15000 })
  await Promise.all([
    GuidedClassroomProgress.init(),
    GuidedReplayProgress.init(),
    GuidedSchoolRelease.init(),
    GuidedStudentConsent.init(),
    GuidedUnitSchoolRelease.init(),
  ])
  process.env.TALKORA_SHARED_RATE_LIMITS = 'true'
  process.env.TALKORA_GUIDED_SCHOOL_RELEASE_ENABLED = 'YES'
  process.env.TALKORA_GUIDED_PILOT_ENABLED = 'NO'
  process.env.TALKORA_GUIDED_PILOT_REVIEW_HASH = helloReviewHash
  process.env.TALKORA_COLOURS_STUDENT_ENABLED = 'YES'
  process.env.TALKORA_COLOURS_REVIEW_HASH = coloursReviewHash
  process.env.TALKORA_COLOURS_QWEN_ENABLED = 'false'
  process.env.TALKORA_GUIDED_QWEN_ENABLED = 'true'
  process.env.TALKORA_GUIDED_CONVERSATION_ENABLED = 'true'
  process.env.TALKORA_GUIDED_MEMORY_ENABLED = 'NO'
}, 90000)

afterAll(async () => {
  jest.restoreAllMocks()
  for (const k of flags) {
    if (savedFlags[k] === undefined) delete process.env[k]
    else process.env[k] = savedFlags[k]
  }
  if (mongoose.connection.readyState === 1 && mongoose.connection.name === dbName) {
    await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  }
  if (memory) await memory.stop()
}, 90000)

it('supports permanent unlock, isolated Level 1 & Level 2 replay, cross-mode ticket rejection, idempotent ACKs and resume safety', async () => {
  jest.spyOn(S3Service, 'headAudio').mockResolvedValue({
    contentLength: wav.length,
    contentType: 'audio/wav',
    cacheControl: null,
    serverSideEncryption: 'AES256',
    sha256,
  })
  jest.spyOn(S3Service, 'getAudio').mockResolvedValue(wav)
  jest.spyOn(voiceHandlers, 'checkProvider').mockImplementation(() => { })
  jest.spyOn(voiceHandlers, 'azure').mockResolvedValue({
    audioBase64: wav.toString('base64'),
    provider: 'azure',
    contentType: 'audio/wav',
  })
  let mockTranscript = 'red'
  jest.spyOn(speech, 'getSpeechProvider').mockReturnValue({
    name: 'sarvam',
    transcribe: jest.fn(async () => ({ available: true, transcript: mockTranscript, languageCode: 'en-IN' as const })),
  })

  const school = await School.create({ name: 'Replay Test School', code: 'RPLY1', passwordHash: 'fixture', status: 'active' })
  const cls = await CurriculumClass.create({ grade: 1, name: 'Class 1', order: 1, status: 'active' })
  const level1 = await Level.create({ classId: cls._id, number: 1, unitNumber: 1, order: 1, title: 'Hello and Me', place: 'Garden', status: 'active', availability: 'PUBLISHED' })
  const level2 = await Level.create({ classId: cls._id, number: 2, unitNumber: 2, order: 2, title: 'Colours', place: 'Workshop', status: 'active', availability: 'PUBLISHED' })
  const level3 = await Level.create({ classId: cls._id, number: 3, unitNumber: 3, order: 3, title: 'Family', place: 'Home', status: 'active', availability: 'UPCOMING' })
  const hello = await Lesson.create({
    levelId: level1._id, order: 1, title: 'Hello', status: 'active',
    settings: {
      experienceId: HELLO_RELEASE_FILTER['settings.experienceId'],
      spokenV2Release: HELLO_RELEASE_FILTER['settings.spokenV2Release'],
      narrationRevision: 'v2',
      studentPlayable: true,
    },
  })
  const coloursLesson = await Lesson.create({
    levelId: level2._id, order: 1, title: 'Colours', status: 'active',
    settings: { experienceId: COLOURS_LEVEL, guidedRevision: coloursDraft.revision, studentPlayable: true },
  })
  const student = await Student.create({ schoolId: school._id, grade: 1, fullName: 'Synthetic Learner', rollNumber: '1', passwordHash: 'fixture' })
  const expiresAt = new Date(Date.now() + 3600_000)
  const evidence = {
    educatorReview: 'fixture-educator', consentReview: 'fixture-consent', liveVoiceReview: 'fixture-voice', safetyReview: 'fixture-safety', capacityReview: 'fixture-capacity',
  }
  await GuidedSchoolRelease.create({ _id: school._id, revision: GUIDED_REVISION, status: 'APPROVED', reviewHash: helloReviewHash, expiresAt, ...evidence })
  await GuidedStudentConsent.create({ schoolId: school._id, studentId: student._id, revision: GUIDED_REVISION, status: 'APPROVED', expiresAt })
  await GuidedUnitSchoolRelease.create({ schoolId: school._id, lessonId: coloursLesson._id, revision: coloursDraft.revision, status: 'APPROVED', reviewHash: coloursReviewHash, expiresAt, ...evidence })
  await GuidedStudentConsent.create({ schoolId: school._id, studentId: student._id, revision: coloursDraft.revision, status: 'APPROVED', expiresAt })

  const token = signToken({ sub: String(student._id), schoolId: String(school._id), role: 'STUDENT', sv: student.authVersion })
  const staffToken = signToken({ sub: String(school._id), schoolId: String(school._id), role: 'SCHOOL_ADMIN' })
  const auth = { Authorization: 'Bearer ' + token }

  // 1. New student: L1 CURRENT (0%), L2 UPCOMING/locked (not unlocked yet), L3 UPCOMING
  const initialMap = await StudentCurriculumService.get(String(student._id))
  expect(initialMap.units.find(u => u.unitNumber === 1)).toMatchObject({ status: 'CURRENT', progress: 0 })
  expect(initialMap.units.find(u => u.unitNumber === 2)?.status).toBe('UPCOMING')
  expect(initialMap.units.find(u => u.unitNumber === 3)?.status).toBe('UPCOMING')

  // Staff preview CANNOT call student replay endpoint
  await request(app).post('/student/guided/replay/start').set({ Authorization: 'Bearer ' + staffToken }).expect(403)

  // 2. Complete Level 1 -> Level 1 COMPLETED (100%), Level 2 unlocked (CURRENT, 0%)
  const helloId = [school._id, student._id, cls._id, hello._id, GUIDED_REVISION].join(':')
  await GuidedClassroomProgress.create({ _id: helloId, cursor: guidedSteps.length })
  const afterL1 = await StudentCurriculumService.get(String(student._id))
  expect(afterL1.units.find(u => u.unitNumber === 1)).toMatchObject({ status: 'COMPLETED', progress: 100 })
  expect(afterL1.units.find(u => u.unitNumber === 2)).toMatchObject({ status: 'CURRENT', progress: 0 })

  // 3. Start replay of completed Level 1 -> cursor 0, canonical stays at total
  const startL1 = await request(app).post('/student/guided/replay/start').set(auth).expect(200)
  expect(startL1.body.data.mode).toBe('replay')
  expect(startL1.body.data.guidedState.cursor).toBe(0)
  expect(startL1.body.data.canonicalProgress.cursor).toBe(guidedSteps.length)
  expect(startL1.body.data.canonicalProgress.complete).toBe(true)

  // 4. Advance step 0 in replay mode with real JWT ticket; verify cross-mode rejection & idempotency
  const step0 = guidedSteps[0]
  const promptL1 = await request(app).post('/student/guided/prompt').set(auth).send({ sessionId: step0.id, locale: 'en', mode: 'replay' }).expect(200)
  const replayTicket = promptL1.body.data.ticket
  expect(replayTicket).toBeTruthy()
  // Replay ticket MUST be rejected by canonical /guided/ack
  await request(app).post('/student/guided/ack').set(auth).send({ sessionId: step0.id, locale: 'en', ticket: replayTicket }).expect(409)
  // Valid replay ACK advances ONLY replay cursor (canonical untouched!)
  const ack1 = await request(app).post('/student/guided/ack').set(auth).send({ sessionId: step0.id, locale: 'en', ticket: replayTicket, mode: 'replay' }).expect(200)
  expect(ack1.body.data.cursor).toBe(1)
  // Duplicate replay ACK is idempotent (multi-tab safety)
  const ackDup = await request(app).post('/student/guided/ack').set(auth).send({ sessionId: step0.id, locale: 'en', ticket: replayTicket, mode: 'replay' }).expect(200)
  expect(ackDup.body.data.cursor).toBe(1)

  // 5. Refreshing ?mode=replay restores replay cursor 1, while Level 1 stays COMPLETED and Level 2 stays unlocked!
  const refreshed = await request(app).get('/student/availability?mode=replay').set(auth).expect(200)
  expect(refreshed.body.data.guidedState.cursor).toBe(1)
  expect(refreshed.body.data.canonicalProgress.cursor).toBe(guidedSteps.length)
  const mapDuringReplay = await StudentCurriculumService.get(String(student._id))
  expect(mapDuringReplay.units.find(u => u.unitNumber === 1)).toMatchObject({ status: 'COMPLETED', progress: 100 })
  expect(mapDuringReplay.units.find(u => u.unitNumber === 2)?.status).toBe('CURRENT')

  // 6. Partially complete Level 2 (canonical cursor 10), then start practice-from-beginning replay!
  const coloursId = coloursProgressKey(String(school._id), String(student._id), String(cls._id), String(coloursLesson._id), coloursReviewHash)
  await GuidedClassroomProgress.create({ _id: coloursId, cursor: 10 })
  const coloursStart = await request(app).post('/student/colours/guided/replay/start').set(auth).expect(200)
  expect(coloursStart.body.data.guidedState.cursor).toBe(0)
  expect(coloursStart.body.data.canonicalProgress.cursor).toBe(10)
  const cStep0 = coloursSteps[0]
  const cPrompt = await request(app).post('/student/colours/guided/prompt').set(auth).send({ sessionId: cStep0.id, locale: 'en', mode: 'replay' }).expect(200)
  // Replay ticket rejected by canonical Colours ACK
  await request(app).post('/student/colours/guided/ack').set(auth).send({ sessionId: cStep0.id, locale: 'en', ticket: cPrompt.body.data.ticket }).expect(409)
  // Valid replay ACK moves ONLY replay cursor to 1; permanent cursor stays 10!
  await request(app).post('/student/colours/guided/ack').set(auth).send({ sessionId: cStep0.id, locale: 'en', ticket: cPrompt.body.data.ticket, mode: 'replay' }).expect(200)
  const canonicalColours = await GuidedClassroomProgress.findById(coloursId).lean()
  const replayColours = await GuidedReplayProgress.findById(replayProgressKey(coloursId)).lean()
  expect(canonicalColours?.cursor).toBe(10)
  expect(replayColours?.cursor).toBe(1)

  // 7. Completing final replay step requires a verified accepted speaking ticket (prompt ticket alone is rejected)
  //    and increments replayCount exactly once without mutating canonical progress
  await GuidedReplayProgress.updateOne({ _id: replayProgressKey(helloId) }, { $set: { cursor: guidedSteps.length - 1, replayCount: 0 } })
  const lastStep = guidedSteps[guidedSteps.length - 1]
  const lastPrompt = await request(app).post('/student/guided/prompt').set(auth).send({ sessionId: lastStep.id, locale: 'en', mode: 'replay' }).expect(200)
  await request(app).post('/student/guided/ack').set(auth).send({ sessionId: lastStep.id, locale: 'en', ticket: lastPrompt.body.data.ticket, mode: 'replay' }).expect(409)
  mockTranscript = 'goodbye'
  const lastTurn = await request(app)
    .post('/student/guided/turn')
    .set(auth)
    .field('sessionId', lastStep.id)
    .field('locale', 'en')
    .field('ticket', lastPrompt.body.data.ticket)
    .field('durationMs', '1000')
    .field('mode', 'replay')
    .attach('audio', wav, { filename: 'speech.wav', contentType: 'audio/wav' })
    .expect(200)
  expect(lastTurn.body.data.advance).toBe(true)
  expect(lastTurn.body.data.mode).toBe('replay')
  const lastAcceptedTicket = lastTurn.body.data.ticket
  expect(lastAcceptedTicket).toBeTruthy()
  // Replay accepted ticket must NOT be accepted by canonical ACK
  await request(app).post('/student/guided/ack').set(auth).send({ sessionId: lastStep.id, locale: 'en', ticket: lastAcceptedTicket }).expect(409)
  const [finalAck1, finalAck2] = await Promise.all([
    request(app).post('/student/guided/ack').set(auth).send({ sessionId: lastStep.id, locale: 'en', ticket: lastAcceptedTicket, mode: 'replay' }),
    request(app).post('/student/guided/ack').set(auth).send({ sessionId: lastStep.id, locale: 'en', ticket: lastAcceptedTicket, mode: 'replay' }),
  ])
  expect([finalAck1.status, finalAck2.status]).toEqual([200, 200])
  const finishedReplay = await GuidedReplayProgress.findById(replayProgressKey(helloId)).lean()
  expect(finishedReplay?.cursor).toBe(guidedSteps.length)
  expect(finishedReplay?.replayCount).toBe(1)
  expect((await GuidedClassroomProgress.findById(helloId).lean())?.cursor).toBe(guidedSteps.length)

  // Starting another replay resets cursor to 0 while preserving replayCount and canonical completion
  const restartL1 = await request(app).post('/student/guided/replay/start').set(auth).expect(200)
  expect(restartL1.body.data.guidedState.cursor).toBe(0)
  expect(restartL1.body.data.replayCount).toBe(1)
  expect(restartL1.body.data.canonicalProgress.complete).toBe(true)

  // 8. Complete Level 2 -> both Level 1 and Level 2 stay permanently COMPLETED & replayable; L3 stays UPCOMING (not published)
  await GuidedClassroomProgress.updateOne({ _id: coloursId }, { $set: { cursor: coloursSteps.length } })
  const afterL2 = await StudentCurriculumService.get(String(student._id))
  expect(afterL2.units.find(u => u.unitNumber === 1)).toMatchObject({ status: 'COMPLETED', progress: 100 })
  expect(afterL2.units.find(u => u.unitNumber === 2)).toMatchObject({ status: 'COMPLETED', progress: 100 })
  expect(afterL2.units.find(u => u.unitNumber === 3)?.status).toBe('UPCOMING')
  expect(String(level3._id)).toBeTruthy()
})
