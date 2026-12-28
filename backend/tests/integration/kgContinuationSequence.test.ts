import request from 'supertest'
import { createApp } from '../../src/app'
import { KGAlphabetProgress } from '../../src/models/KGAlphabetProgress'
import { KGLevel2Progress } from '../../src/models/KGLevel2Progress'
import { KGContinuationProgress } from '../../src/models/KGContinuationProgress'
import { KGContinuationAttempt } from '../../src/models/KGContinuationAttempt'
import { School } from '../../src/models/School'
import { Student } from '../../src/models/Student'
import { KGSpeechService } from '../../src/services/kg-speech.service'
import { AzureVoiceProvider } from '../../src/providers/voice/AzureVoiceProvider'
import * as KGAzureNarration from '../../src/services/kg-azure-narration.service'
import { getKGContinuationNarration, gradeLevel7StageTranscription } from '../../src/kg/student-continuation-catalog'
import { LEVEL6_LETTERS } from '../../src/kg/level6-content'
import { signToken } from '../../src/utils/jwt'
import { connectTestDatabase, disconnectTestDatabase, clearTestDatabase } from './dbTestUtils'

const app = createApp()
beforeAll(connectTestDatabase)
afterAll(disconnectTestDatabase)
afterEach(async () => { jest.restoreAllMocks(); await clearTestDatabase() })

async function fixture() {
  const school = await School.create({
    name: 'KG Level Continuation', code: 'KGCNT1', passwordHash: 'hash', status: 'active',
  })
  const student = await Student.create({
    schoolId: school._id, fullName: 'KG Explorer', rollNumber: 'continuation-1', grade: 0,
    passwordHash: 'hash', avatarType: 'GIRL', status: 'active', kgAlphabetPilotEnabled: true,
  })
  await KGAlphabetProgress.create({
    studentId: student._id, schoolId: school._id, currentIndex: 8,
    introSeen: true, xp: 100, stars: 3, homeworkStatus: 'pending',
  })
  await KGLevel2Progress.create({
    studentId: student._id, schoolId: school._id, currentIndex: 5,
  })
  const auth = 'Bearer ' + signToken({
    sub: student._id.toString(), schoolId: school._id.toString(), role: 'STUDENT', sv: 0,
  })
  return { student, school, auth }
}
const schoolAdminAuth = (schoolId: string) => 'Bearer ' + signToken({
  sub: schoolId, schoolId, role: 'SCHOOL_ADMIN', sv: 0,
})
const get = (level: number, auth: string) => request(app).get('/api/kg-continuation/' + level + '/state')
  .set('Authorization', auth)
const overview = (auth: string) => request(app).get('/api/kg-continuation/overview')
  .set('Authorization', auth)

it.each([
  [0, 0, [], '/student/kg'],
  [8, 0, [], '/student/kg/level-2'],
  [8, 5, [], '/student/kg/level-2'],
  [8, 6, [], '/student/kg/level-3'],
  [8, 6, [3], '/student/kg/level-4'],
  [8, 6, [3, 4], '/student/kg/level-5'],
  [8, 6, [3, 4, 5], '/student/kg/map'],
  [8, 6, [5], '/student/kg/level-3'],
  [7, 6, [3, 4, 5], '/student/kg'],
] as Array<[number, number, number[], string]>)('resolves fresh KG resume from cursors %s/%s, saved %j', async (kg1, kg2, completed, expected) => {
  const { student, school, auth } = await fixture()
  await KGAlphabetProgress.updateOne({ studentId: student._id }, { $set: { currentIndex: kg1 } })
  await KGLevel2Progress.updateOne({ studentId: student._id }, { $set: { currentIndex: kg2 } })
  for (const level of completed) await KGContinuationProgress.create({
    studentId: student._id, schoolId: school._id, level,
    currentIndex: level === 5 ? 4 : 6, completedAt: new Date(),
  })
  const before = JSON.stringify(await KGContinuationProgress.find({ studentId: student._id }).lean())
  const response = await overview(auth).expect(200)
  expect(response.headers['cache-control']).toBe('private, no-store')
  expect(response.body.data.nextStudentRoute).toBe(expected)
  expect(response.body.data.level6ReleaseApproved).toBe(false)
  expect(response.body.data.level6Unlocked).toBe(false)
  expect(response.body.data.unavailableLevels).toEqual([6, 7, 8, 9, 10])
  expect(JSON.stringify(await KGContinuationProgress.find({ studentId: student._id }).lean())).toBe(before)
})

it('resume overview enforces pilot, grade, school and independent student ownership', async () => {
  const { student, school, auth } = await fixture()
  await overview(auth).expect(200)
  await request(app).get('/api/kg-continuation/overview').expect(401)
  const other = await Student.create({ schoolId: school._id, fullName: 'Other synthetic learner',
    rollNumber: 'other', grade: 0, passwordHash: 'hash', status: 'active', avatarType: 'BOY', kgAlphabetPilotEnabled: true })
  const otherToken = signToken({ sub: other._id.toString(), schoolId: school._id.toString(), role: 'STUDENT', sv: 0 })
  expect((await overview('Bearer ' + otherToken).expect(200)).body.data.nextStudentRoute).toBe('/student/kg')
  await Student.updateOne({ _id: student._id }, { $set: { kgAlphabetPilotEnabled: false } })
  await overview(auth).expect(403)
  await Student.updateOne({ _id: student._id }, { $set: { kgAlphabetPilotEnabled: true, grade: 1 } })
  await overview(auth).expect(403)
  const wrongSchool = signToken({ sub: other._id.toString(), schoolId: '111111111111111111111111', role: 'STUDENT', sv: 0 })
  await overview('Bearer ' + wrongSchool).expect(401)
})
async function intro(level: number, auth: string, studentId: unknown) {
  const base = '/api/kg-continuation/' + level
  const started = await request(app).post(base + '/intro/start').set('Authorization', auth).expect(200)
  const playbackId: string = started.body.data.playbackId
  expect(playbackId).toMatch(/^[a-f0-9]{64}$/)
  await request(app).post(base + '/intro/complete').set('Authorization', auth)
    .send({ playbackId, videoEnded: true }).expect(409)
  await KGContinuationProgress.updateOne({ studentId, level }, { $set: { introStartedAt: new Date(Date.now() - (level === 5 ? 61_000 : 91_000)) } })
  await request(app).post(base + '/intro/complete').set('Authorization', auth)
    .send({ playbackId, videoEnded: true }).expect(200)
  return { Authorization: auth, 'X-KG-Continuation-Intro': playbackId }
}

it.each([[3, 90_000], [4, 90_000], [5, 60_000]])(
  'requires the complete packaged Level %s film duration before accepting its ticket', async (level, duration) => {
    const { student, school, auth } = await fixture()
    await KGLevel2Progress.updateOne({ studentId: student._id }, { $set: { currentIndex: 6, completedAt: new Date() } })
    for (let previous = 3; previous < level; previous++) {
      await KGContinuationProgress.create({ studentId: student._id, schoolId: school._id,
        level: previous, currentIndex: 6, completedAt: new Date() })
    }
    const base = '/api/kg-continuation/' + level
    const started = await request(app).post(base + '/intro/start').set('Authorization', auth).expect(200)
    const body = { playbackId: started.body.data.playbackId, videoEnded: true }
    for (const elapsed of [20_000, duration - 5_000]) {
      await KGContinuationProgress.updateOne({ studentId: student._id, level },
        { $set: { introStartedAt: new Date(Date.now() - elapsed) } })
      await request(app).post(base + '/intro/complete').set('Authorization', auth).send(body).expect(409)
      expect((await KGContinuationProgress.findOne({ studentId: student._id, level }))?.introCompletedAt).toBeUndefined()
    }
    await KGContinuationProgress.updateOne({ studentId: student._id, level },
      { $set: { introStartedAt: new Date(Date.now() - duration - 1_000) } })
    await request(app).post(base + '/intro/complete').set('Authorization', auth).send({ ...body, videoEnded: false }).expect(409)
    await request(app).post(base + '/intro/complete').set('Authorization', auth).send(body).expect(200)
  },
)

it('unlocks K–P only after KG Level 2 completion; no bypass of level 4, 5, 6 or staff preview', async () => {
  const { student, auth } = await fixture()
  expect((await overview(auth).expect(200)).body.data).toMatchObject({
    nextLevel: null, levels: [{ level: 3, status: 'LOCKED' }, { level: 4, status: 'LOCKED' },
      { level: 5, status: 'LOCKED' }, { level: 6, status: 'LOCKED' }],
  })
  await get(3, auth).expect(403)
  await get(4, auth).expect(403)
  await get(5, auth).expect(403)
  await get(6, auth).expect(403)
  await get(7, auth).expect(404)
  expect(await KGContinuationProgress.countDocuments({ studentId: student._id })).toBe(0)
  await KGLevel2Progress.updateOne({ studentId: student._id }, { $set: { currentIndex: 6, completedAt: new Date() } })
  expect((await overview(auth).expect(200)).body.data).toMatchObject({
    nextLevel: 3, levels: [{ level: 3, status: 'CURRENT' }, { level: 4, status: 'LOCKED' },
      { level: 5, status: 'LOCKED' }, { level: 6, status: 'LOCKED' }],
  })
  expect((await get(3, auth).expect(200)).body.data).toMatchObject({
    currentIndex: 0, activity: { letter: 'K' }, completed: false,
  })
  await get(4, auth).expect(403)
  await request(app).post('/api/kg-continuation/3/attempt').set('Authorization', auth)
    .send({ letter: 'K', submissionId: 'skip-intro-123456' }).expect(409)
  await request(app).post('/api/kg-level3-preview/attempt').set('Authorization', auth)
    .send({ letter: 'K', noSpeech: true, durationMs: 1000 }).expect(403)
})

it('keeps Level 6 gated, validates its playback ticket, and advances vowels only after feedback ACK', async () => {
  const { student, school, auth } = await fixture()
  await KGLevel2Progress.updateOne({ studentId: student._id },
    { $set: { currentIndex: 6, completedAt: new Date() } })
  for (const [level, count] of [[3, 6], [4, 6], [5, 4]] as const) {
    await KGContinuationProgress.create({
      studentId: student._id, schoolId: school._id, level, currentIndex: count, completedAt: new Date(),
    })
  }
  await request(app).post('/api/kg-continuation/6/intro/start').expect(401)
  const unreadyStudent = await Student.create({
    schoolId: school._id, fullName: 'Unready KG learner', rollNumber: 'unready-kg6',
    grade: 0, passwordHash: 'hash', avatarType: 'BOY', status: 'active', kgAlphabetPilotEnabled: true,
  })
  const unreadyAuth = 'Bearer ' + signToken({
    sub: unreadyStudent._id.toString(), schoolId: school._id.toString(), role: 'STUDENT', sv: 0,
  })
  expect(unreadyStudent.kgLevel6ReleaseApproved).toBe(false)
  await request(app).post('/api/kg-continuation/6/intro/start').set('Authorization', unreadyAuth).expect(403)
  expect(await KGContinuationProgress.countDocuments({ studentId: unreadyStudent._id, level: 6 })).toBe(0)
  await request(app).patch(`/api/students/${unreadyStudent._id}/kg-level6-release`)
    .set('Authorization', schoolAdminAuth(school._id.toString())).send({ enabled: true }).expect(200)
  await get(6, unreadyAuth).expect(403)
  await request(app).post('/api/kg-continuation/6/intro/start').set('Authorization', unreadyAuth).expect(403)

  const heldOverview = await overview(auth).expect(200)
  expect(heldOverview.body.data.levels.map((level: { level: number; status: string }) =>
    ({ level: level.level, status: level.status }))).toEqual([
    { level: 3, status: 'COMPLETED' },
    { level: 4, status: 'COMPLETED' },
    { level: 5, status: 'COMPLETED' },
    { level: 6, status: 'LOCKED' },
  ])
  expect(heldOverview.body.data.unavailableLevels).toEqual([6, 7, 8, 9, 10])
  await get(6, auth).expect(403)
  await request(app).post('/api/kg-continuation/6/intro/start').set('Authorization', auth).expect(403)

  const otherSchool = await School.create({
    name: 'Other KG School', code: 'KGCNT2', passwordHash: 'hash', status: 'active',
  })
  const releasePath = `/api/students/${student._id}/kg-level6-release`
  await request(app).patch(releasePath).set('Authorization', auth).send({ enabled: true }).expect(403)
  await request(app).patch(releasePath)
    .set('Authorization', schoolAdminAuth(otherSchool._id.toString())).send({ enabled: true }).expect(404)
  const released = await request(app).patch(releasePath)
    .set('Authorization', schoolAdminAuth(school._id.toString())).send({ enabled: true }).expect(200)
  expect(released.body.data).toEqual({ studentId: student._id.toString(), enabled: true })

  const overviewBeforeIntro = await overview(auth).expect(200)
  expect(overviewBeforeIntro.body.data.levels).toContainEqual(expect.objectContaining({
    level: 6, title: 'Vowels A, E, I, O and U', status: 'CURRENT', totalActivities: 5,
  }))
  const base = '/api/kg-continuation/6'
  const started = await request(app).post('/api/kg-continuation/6/intro/start')
    .set('Authorization', auth).expect(200)
  const playbackId: string = started.body.data.playbackId
  expect(playbackId).toMatch(/^[a-f0-9]{64}$/)
  const playback = await request(app).get(base + '/video/playback').set('Authorization', auth).expect(200)
  expect(playback.body.data.url).toBe('/lessons/kg/level-06/vowels-introduction.mp4')
  const videoTicket: string = playback.body.data.ticket
  expect(videoTicket).toMatch(/^v1\./)

  const introHeaders = { Authorization: auth, 'X-KG-Continuation-Intro': playbackId }
  const introBody = { playbackId, videoEnded: true, videoTicket }
  await request(app).post('/api/kg-continuation/6/intro/complete').set(introHeaders)
    .send(introBody).expect(409)
  await KGContinuationProgress.updateOne({ studentId: student._id, level: 6 },
    { $set: { introStartedAt: new Date(Date.now() - 110_000) } })
  await request(app).post('/api/kg-continuation/6/intro/complete').set(introHeaders)
    .send({ ...introBody, videoTicket: 'v1.forged.invalid' }).expect(409)
  await request(app).post('/api/kg-continuation/6/intro/complete').set(introHeaders)
    .send(introBody).expect(200)

  const transcripts = ['letter a', 'E', 'eye', 'oh', 'you']
  const speech = jest.spyOn(KGSpeechService, 'transcribe')
  jest.spyOn(AzureVoiceProvider.prototype, 'synthesizeUncached').mockResolvedValue({
    audio: Buffer.alloc(500, 65), contentType: 'audio/mpeg',
  })
  speech.mockResolvedValueOnce({
    available: true, provider: 'sarvam', transcript: 'bee', languageCode: 'en-IN',
  } as never)
  const incorrectId = 'kg6-vowel-A-retry-1234'
  const incorrect = await request(app).post(base + '/attempt').set(introHeaders).send({
    letter: 'A', submissionId: incorrectId, durationMs: 1000,
    audioBase64: 'Y'.repeat(160), mimeType: 'audio/webm',
  }).expect(200)
  expect(incorrect.body.data.outcome).toBe('incorrect')
  expect(incorrect.body.data.state.currentIndex).toBe(0)
  const retryAudio = await request(app).get(base + '/attempt/' + incorrectId + '/feedback-audio')
    .set(introHeaders).expect(200)
  const retryAck = await request(app).post(base + '/attempt/' + incorrectId + '/feedback-played')
    .set(introHeaders).send({ feedbackReceipt: retryAudio.headers['x-kg-feedback-receipt'] }).expect(200)
  expect(retryAck.body.data).toMatchObject({ currentIndex: 0, activity: { letter: 'A' } })

  for (const [index, letter] of ['A', 'E', 'I', 'O', 'U'].entries()) {
    speech.mockResolvedValueOnce({
      available: true, provider: 'sarvam', transcript: transcripts[index], languageCode: 'en-IN',
    } as never)
    const submissionId = `kg6-vowel-${letter}-1234`
    const submitted = await request(app).post(base + '/attempt').set(introHeaders).send({
      letter, submissionId, durationMs: 1000, audioBase64: 'Y'.repeat(160), mimeType: 'audio/webm',
    }).expect(200)
    expect(submitted.body.data.outcome).toBe('correct')
    expect(submitted.body.data.state.currentIndex).toBe(index)

    if (letter === 'A') {
      await request(app).post(base + '/attempt').set(introHeaders).send({
        letter: 'E', submissionId: 'kg6-vowel-skip-1234', durationMs: 1000,
        audioBase64: 'Y'.repeat(160), mimeType: 'audio/webm',
      }).expect(409)
    }

    await request(app).post(base + '/attempt/' + submissionId + '/feedback-played').set(introHeaders)
      .send({ feedbackReceipt: 'forged' }).expect(409)
    const audio = await request(app).get(base + '/attempt/' + submissionId + '/feedback-audio')
      .set(introHeaders).expect(200)
    const finished = await request(app).post(base + '/attempt/' + submissionId + '/feedback-played')
      .set(introHeaders).send({ feedbackReceipt: audio.headers['x-kg-feedback-receipt'] }).expect(200)
    expect(finished.body.data.currentIndex).toBe(index + 1)
    if (letter === 'A') {
      const resumedAuth = 'Bearer ' + signToken({
        sub: student._id.toString(), schoolId: school._id.toString(), role: 'STUDENT', sv: 0,
      })
      expect((await overview(resumedAuth).expect(200)).body.data.nextLevel).toBe(6)
      expect((await get(6, resumedAuth).expect(200)).body.data)
        .toMatchObject({ currentIndex: 1, activity: { letter: 'E' } })
    }
  }

  const finalState = await get(6, auth).expect(200)
  expect(finalState.body.data).toMatchObject({ completed: true, currentIndex: 5, activity: null })
  expect(finalState.body.data.reward).toBeUndefined()
  expect(await KGContinuationAttempt.countDocuments({ studentId: student._id, schoolId: school._id, level: 6 })).toBe(6)
})

it('verified final letter opens the exact next continuation level; resumes after a new PIN login and ends safely after Z', async () => {
  const { student, school, auth } = await fixture()
  await KGLevel2Progress.updateOne({ studentId: student._id }, { $set: { currentIndex: 6, completedAt: new Date() } })
  const earlierRewards = await request(app).get('/api/kg-rewards/mine').set('Authorization', auth).expect(200)
  expect(earlierRewards.body.data.newlyAwardedLevels).toEqual([1, 2])
  jest.spyOn(AzureVoiceProvider.prototype, 'synthesizeUncached').mockResolvedValue({
    audio: Buffer.alloc(500, 65), contentType: 'audio/mpeg',
  })
  const stt = jest.spyOn(KGSpeechService, 'transcribe')
  for (const part of [
    { level: 3, index: 5, letter: 'P', transcript: 'pee', next: 4 },
    { level: 4, index: 5, letter: 'V', transcript: 'vee', next: 5 },
    { level: 5, index: 3, letter: 'Z', transcript: 'zee', next: null },
  ] as const) {
    const base = '/api/kg-continuation/' + part.level
    const ready = await get(part.level, auth).expect(200)
    expect(ready.body.data.currentIndex).toBe(0)
    await KGContinuationProgress.updateOne({ studentId: student._id, level: part.level },
      { $set: { currentIndex: part.index } }) // Synthetic fixture only: earlier letters were completed.
    const headers = await intro(part.level, auth, student._id)
    stt.mockResolvedValueOnce({
      available: true, provider: 'sarvam', transcript: part.transcript, languageCode: 'en-IN',
    } as never)
    const id = 'next-level-' + part.level + '-12345'
    const post = () => request(app).post(base + '/attempt').set(headers).send({
      letter: part.letter, submissionId: id, durationMs: 1000,
      audioBase64: 'Y'.repeat(160), mimeType: 'audio/webm',
    })
    const correct = await post().expect(200)
    expect(correct.body.data.outcome).toBe('correct')
    expect((await get(part.level, auth).expect(200)).body.data.currentIndex).toBe(part.index)
    expect((await post().expect(200)).body.data.duplicate).toBe(true)
    await request(app).post(base + '/attempt/' + id + '/feedback-played').set(headers)
      .send({ feedbackReceipt: 'forged' }).expect(409)
    expect((await get(part.level, auth).expect(200)).body.data.pendingFeedback).toMatchObject({ submissionId: id })
    const audio = await request(app).get(base + '/attempt/' + id + '/feedback-audio').set(headers).expect(200)
    expect(audio.headers['x-voice-provider']).toBe('azure')
    expect(audio.headers['x-kg-feedback-receipt']).toMatch(/^v1\./)
    const finished = await request(app).post(base + '/attempt/' + id + '/feedback-played').set(headers)
      .send({ feedbackReceipt: audio.headers['x-kg-feedback-receipt'] }).expect(200)
    expect(finished.body.data).toMatchObject({ completed: true, currentIndex: part.index + 1, activity: null })
    expect(finished.body.data.reward?.newlyAwardedLevels).toEqual([part.level])
    const reloaded = await get(part.level, auth).expect(200)
    expect(reloaded.body.data.completed).toBe(true)
    expect((await overview(auth).expect(200)).body.data.nextLevel).toBe(part.next)
    const attempt = await KGContinuationAttempt.findOne({ studentId: student._id, level: part.level, submissionId: id }).lean()
    expect(attempt?.feedbackAcknowledgedAt).toBeTruthy()
    expect(attempt).not.toHaveProperty('audioBase64')
    expect(attempt).not.toHaveProperty('transcript')
    await request(app).post(base + '/attempt/' + id + '/feedback-played').set(headers)
      .send({ feedbackReceipt: audio.headers['x-kg-feedback-receipt'] }).expect(404)
    const savedRewards = await KGAlphabetProgress.findOne({ studentId: student._id }).lean()
    expect(savedRewards?.kgRewards.filter((reward) => reward.level === part.level)).toHaveLength(1)
  }
  expect((await overview(auth).expect(200)).body.data).toMatchObject({
    nextLevel: null, level6ReleaseApproved: false, level6Unlocked: false,
    unavailableLevels: [6, 7, 8, 9, 10],
  })
  // A fresh authenticated session must see the same saved progress.
  const nextAuth = 'Bearer ' + signToken({
    sub: student._id.toString(), schoolId: school._id.toString(), role: 'STUDENT', sv: 0,
  })
  expect((await overview(nextAuth).expect(200)).body.data.nextLevel).toBeNull()
  expect(await KGContinuationProgress.countDocuments({ studentId: student._id, schoolId: school._id })).toBe(3)
  expect(await KGContinuationAttempt.countDocuments({ studentId: student._id })).toBe(3)
})

it('reports Level 6 unlocked only after Level 5 completion and explicit release approval', async () => {
  const { student, school, auth } = await fixture()
  await KGLevel2Progress.updateOne({ studentId: student._id }, { $set: { currentIndex: 6, completedAt: new Date() } })
  for (const level of [3, 4, 5]) {
    await KGContinuationProgress.create({
      studentId: student._id,
      schoolId: school._id,
      level,
      currentIndex: level === 5 ? 4 : 6,
      completedAt: new Date(),
    })
  }
  expect((await overview(auth).expect(200)).body.data).toMatchObject({
    level6ReleaseApproved: false,
    level6Unlocked: false,
  })
  await get(6, auth).expect(403)
  await Student.updateOne({ _id: student._id }, { $set: { kgLevel6ReleaseApproved: true } })
  expect((await overview(auth).expect(200)).body.data).toMatchObject({
    level6ReleaseApproved: true,
    level6Unlocked: true,
    nextLevel: 6,
  })
  expect((await get(6, auth).expect(200)).body.data).toMatchObject({
    currentIndex: 0, activity: { letter: 'A' }, completed: false,
  })
  await request(app).get('/api/lesson-videos/kg-level-06-vowels-introduction/playback-url')
    .set('Authorization', auth).expect(404)
})

it('gates Level 6 by Level 5 completion and approval, resumes A–U, retries, and awards completion once', async () => {
  const { student, school, auth } = await fixture()
  await KGLevel2Progress.updateOne({ studentId: student._id }, {
    $set: { currentIndex: 6, completedAt: new Date() },
  })
  await Student.updateOne({ _id: student._id }, { $set: { kgLevel6ReleaseApproved: true } })
  await get(6, auth).expect(403)
  expect(await KGContinuationProgress.countDocuments({ studentId: student._id, level: 6 })).toBe(0)
  for (const level of [3, 4, 5]) {
    await KGContinuationProgress.create({
      studentId: student._id, schoolId: school._id, level,
      currentIndex: level === 5 ? 4 : 6, completedAt: new Date(),
    })
  }
  const ready = await get(6, auth).expect(200)
  expect(ready.body.data).toMatchObject({
    level: 6, title: 'Vowels A, E, I, O and U', currentIndex: 0,
    activity: { letter: 'A', mode: 'speak' }, completed: false,
  })
  expect((await overview(auth).expect(200)).body.data).toMatchObject({
    nextLevel: 6, nextStudentRoute: '/student/kg/level-6', level6Unlocked: true,
  })

  jest.spyOn(AzureVoiceProvider.prototype, 'synthesizeUncached').mockResolvedValue({
    audio: Buffer.alloc(512, 65), contentType: 'audio/mpeg',
  })
  const stt = jest.spyOn(KGSpeechService, 'transcribe')
  const base = '/api/kg-continuation/6'
  const started = await request(app).post(base + '/intro/start').set('Authorization', auth).expect(200)
  const playbackId: string = started.body.data.playbackId
  const playback = await request(app).get(base + '/video/playback').set('Authorization', auth).expect(200)
  expect(playback.body.data.url).toBe('/lessons/kg/level-06/vowels-introduction.mp4')
  const videoTicket = playback.body.data.ticket
  expect(videoTicket).toMatch(/^v1\./)
  await request(app).post(base + '/intro/complete').set('Authorization', auth)
    .send({ playbackId, videoEnded: true, videoTicket }).expect(409)
  await request(app).post(base + '/intro/complete').set('Authorization', auth)
    .send({ playbackId, videoEnded: false, videoTicket }).expect(409)
  await request(app).post(base + '/intro/complete').set('Authorization', auth)
    .send({ playbackId, videoEnded: true, videoTicket: 'v1.forged.invalid' }).expect(409)
  await KGContinuationProgress.updateOne({ studentId: student._id, level: 6 },
    { $set: { introStartedAt: new Date(Date.now() - 101_000) } })
  await request(app).post(base + '/intro/complete').set('Authorization', auth)
    .send({ playbackId, videoEnded: true, videoTicket }).expect(200)
  const headers = { Authorization: auth, 'X-KG-Continuation-Intro': playbackId }
  await request(app).get(base + '/narration/letter-a').set(headers).expect(200)

  await request(app).get('/api/kg-rewards/mine').set('Authorization', auth).expect(200)
  async function attempt(letter: string, transcript: string, submissionId: string) {
    stt.mockResolvedValueOnce({
      available: true, provider: 'sarvam', transcript, languageCode: 'en-IN',
    } as never)
    const result = await request(app).post(base + '/attempt').set(headers).send({
      letter, submissionId, durationMs: 1000, audioBase64: 'Y'.repeat(160), mimeType: 'audio/webm',
    }).expect(200)
    expect(result.body.data.outcome).toBe(transcript === 'bee' ? 'incorrect' : 'correct')
    const unchanged = await get(6, auth).expect(200)
    expect(unchanged.body.data.currentIndex).toBe(LEVEL6_LETTERS.indexOf(letter as typeof LEVEL6_LETTERS[number]))
    const audio = await request(app).get(base + '/attempt/' + submissionId + '/feedback-audio')
      .set(headers).expect(200)
    expect(audio.headers['x-kg-feedback-receipt']).toMatch(/^v1\./)
    return request(app).post(base + '/attempt/' + submissionId + '/feedback-played').set(headers)
      .send({ feedbackReceipt: audio.headers['x-kg-feedback-receipt'] }).expect(200)
  }

  await attempt('A', 'bee', 'kg6-a-retry-12345')
  expect((await get(6, auth).expect(200)).body.data.activity.letter).toBe('A')
  const correctVowelNames = ['ay', 'ee', 'eye', 'oh', 'you']
  let completionResponse: Awaited<ReturnType<typeof attempt>> | undefined
  for (let index = 0; index < LEVEL6_LETTERS.length; index += 1) {
    const letter = LEVEL6_LETTERS[index]
    const finished = await attempt(letter, correctVowelNames[index], 'kg6-vowel-' + letter + '-12345')
    if (letter === 'U') completionResponse = finished
    const expectedIndex = index + 1
    expect(finished.body.data.currentIndex).toBe(expectedIndex)
    expect(finished.body.data.completed).toBe(index === LEVEL6_LETTERS.length - 1)
  }
  const resumed = await get(6, 'Bearer ' + signToken({
    sub: student._id.toString(), schoolId: school._id.toString(), role: 'STUDENT', sv: 0,
  })).expect(200)
  expect(resumed.body.data).toMatchObject({ currentIndex: 5, completed: true, activity: null })
  expect(completionResponse?.body.data.reward?.newlyAwardedLevels).toEqual([6])
  expect((await overview(auth).expect(200)).body.data).toMatchObject({
    nextLevel: null, nextStudentRoute: '/student/kg/map',
  })
  expect(await KGContinuationAttempt.countDocuments({ studentId: student._id, level: 6 })).toBe(6)

  const completedProgressBeforeReplay = await KGContinuationProgress.findOne({
    studentId: student._id, schoolId: school._id, level: 6,
  }).lean()
  const attemptsBeforeReplay = await KGContinuationAttempt.countDocuments({ studentId: student._id, level: 6 })
  const replay = await request(app).post(base + '/review/attempt').set('Authorization', auth)
    .send({ letter: 'A', durationMs: 1000, noSpeech: true }).expect(200)
  expect(replay.body.data).toMatchObject({ outcome: 'unclear', replay: true })
  expect(await KGContinuationProgress.findOne({ studentId: student._id, schoolId: school._id, level: 6 }).lean())
    .toMatchObject({
      currentIndex: completedProgressBeforeReplay?.currentIndex,
      completedAt: completedProgressBeforeReplay?.completedAt,
    })
  expect(await KGContinuationAttempt.countDocuments({ studentId: student._id, level: 6 })).toBe(attemptsBeforeReplay)
})

it('uses reviewed fixed narration cache only after the KG3 intro and does not call live Azure', async () => {
  const { student, auth } = await fixture()
  await KGLevel2Progress.updateOne({ studentId: student._id },
    { $set: { currentIndex: 6, completedAt: new Date() } })
  const headers = await intro(3, auth, student._id)
  const bytes = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(380, 0x30)])
  const cached = jest.spyOn(KGAzureNarration, 'getKGAzureNarrationAudio')
    .mockResolvedValue({ audio: bytes, contentType: 'audio/mpeg', source: 's3', storedInS3: true })
  const liveAzure = jest.spyOn(AzureVoiceProvider.prototype, 'synthesizeUncached')
    .mockRejectedValue(new Error('Live Azure must not run for a cache hit'))
  const old = process.env.TALKORA_KG_FIXED_NARRATION_CACHE
  process.env.TALKORA_KG_FIXED_NARRATION_CACHE = 'true'
  try {
    const endpoint = '/api/kg-continuation/3/narration/word-k'
    await request(app).get(endpoint).set('Authorization', auth).expect(409)
    await request(app).get(endpoint).set(headers).expect(200)
      .expect('Cache-Control', 'private, no-store')
      .expect('Content-Type', /audio\/mpeg/)
      .expect('X-Voice-Provider', 'azure-s3')
    expect(cached).toHaveBeenCalledTimes(1)
    expect(cached).toHaveBeenCalledWith({
      level: 3, id: 'word-k', text: getKGContinuationNarration(3, 'word-k'),
    })

    expect(liveAzure).not.toHaveBeenCalled()
    await request(app).get('/api/kg-continuation/4/narration/letter-q').set(headers).expect(403)
    expect(cached).toHaveBeenCalledTimes(1)
  } finally {
    if (old === undefined) delete process.env.TALKORA_KG_FIXED_NARRATION_CACHE
    else process.env.TALKORA_KG_FIXED_NARRATION_CACHE = old
  }
})

it('rejects invalid cached narration bytes, with no unusable audio response', async () => {
  const { student, auth } = await fixture()
  await KGLevel2Progress.updateOne({ studentId: student._id },
    { $set: { currentIndex: 6, completedAt: new Date() } })
  const headers = await intro(3, auth, student._id)
  const cached = jest.spyOn(KGAzureNarration, 'getKGAzureNarrationAudio')
    .mockResolvedValue({ audio: Buffer.alloc(0), contentType: 'audio/mpeg', source: 's3', storedInS3: true })
  const old = process.env.TALKORA_KG_FIXED_NARRATION_CACHE
  process.env.TALKORA_KG_FIXED_NARRATION_CACHE = 'true'
  try {
    await request(app).get('/api/kg-continuation/3/narration/letter-k').set(headers).expect(502)
    expect(cached).toHaveBeenCalledTimes(1)
  } finally {
    if (old === undefined) delete process.env.TALKORA_KG_FIXED_NARRATION_CACHE
    else process.env.TALKORA_KG_FIXED_NARRATION_CACHE = old
  }
})

it('KG3 sher teaches lion in Hindi, saves replay locale and never advances before an English letter + audio ACK', async () => {
  const { student, auth } = await fixture()
  await KGLevel2Progress.updateOne({ studentId: student._id }, { $set: { currentIndex: 6, completedAt: new Date() } })
  await get(3, auth).expect(200)
  // Earlier K was completed in this disposable fixture; L is the current checkpoint.
  await KGContinuationProgress.updateOne({ studentId: student._id, level: 3 }, { $set: { currentIndex: 1 } })
  const headers = await intro(3, auth, student._id)
  const speech = jest.spyOn(KGSpeechService, 'transcribe')
    .mockResolvedValueOnce({ transcript: 'sher', available: true, provider: 'sarvam', languageCode: 'en-IN' } as never)
    .mockResolvedValueOnce({ transcript: 'lion', available: true, provider: 'sarvam', languageCode: 'en-IN' } as never)
    .mockResolvedValueOnce({ transcript: 'el', available: true, provider: 'sarvam', languageCode: 'en-IN' } as never)
  const azure = jest.spyOn(AzureVoiceProvider.prototype, 'synthesizeUncached')
    .mockResolvedValue({ audio: Buffer.alloc(512, 65), contentType: 'audio/mpeg' })
  const submit = (id: string) => request(app).post('/api/kg-continuation/3/attempt').set(headers).send({
    letter: 'L', submissionId: id, durationMs: 1000, mimeType: 'audio/webm', audioBase64: 'Y'.repeat(160),
  })
  const translationId = 'kg3-sher-lion-12345'
  const translated = await submit(translationId).expect(200)
  expect(translated.body.data.outcome).toBe('incorrect')
  expect(translated.body.data.feedbackText).toContain('शेर')
  expect(translated.body.data.feedbackText).toContain('lion')
  expect(translated.body.data.feedbackText).toContain('Say lion.')
  let persisted = await KGContinuationAttempt.findOne({ studentId: student._id, level: 3, submissionId: translationId }).lean()
  expect(persisted?.feedbackLanguageCode).toBe('hi-IN')
  expect(persisted?.feedbackAcknowledgedAt).toBeUndefined()
  expect((await get(3, auth).expect(200)).body.data.currentIndex).toBe(1)
  const audio = await request(app).get('/api/kg-continuation/3/attempt/' + translationId + '/feedback-audio')
    .set(headers).expect(200)
  expect(azure).toHaveBeenCalledWith(expect.stringContaining('lion'), { language: 'hi-IN' })
  expect(audio.headers['x-kg-feedback-receipt']).toMatch(/^v1\./)
  await request(app).post('/api/kg-continuation/3/attempt/' + translationId + '/feedback-played')
    .set(headers).send({ feedbackReceipt: audio.headers['x-kg-feedback-receipt'] }).expect(200)
  // A Hindi translation is understanding evidence, NOT English letter mastery.
  expect((await get(3, auth).expect(200)).body.data.currentIndex).toBe(1)
  // The child now repeats the NEW English picture word; it is praised and
  // then the original, separately assessed letter task is shown.
  const repeatId = 'kg3-repeat-lion-12345'
  const repeated = await submit(repeatId).expect(200)
  expect(repeated.body.data.outcome).toBe('incorrect') // Word is not letter mastery.
  expect(repeated.body.data.feedbackText).toContain('lion')
  expect(repeated.body.data.feedbackText).toContain('letter L')
  const repeatedAudio = await request(app).get('/api/kg-continuation/3/attempt/' + repeatId + '/feedback-audio')
    .set(headers).expect(200)
  await request(app).post('/api/kg-continuation/3/attempt/' + repeatId + '/feedback-played')
    .set(headers).send({ feedbackReceipt: repeatedAudio.headers['x-kg-feedback-receipt'] }).expect(200)
  expect((await get(3, auth).expect(200)).body.data.currentIndex).toBe(1)
  const englishId = 'kg3-letter-l-123456'
  const correct = await submit(englishId).expect(200)
  expect(correct.body.data.outcome).toBe('correct')
  const englishAudio = await request(app).get('/api/kg-continuation/3/attempt/' + englishId + '/feedback-audio')
    .set(headers).expect(200)
  await request(app).post('/api/kg-continuation/3/attempt/' + englishId + '/feedback-played')
    .set(headers).send({ feedbackReceipt: englishAudio.headers['x-kg-feedback-receipt'] }).expect(200)
  expect((await get(3, auth).expect(200)).body.data.currentIndex).toBe(2)
  expect(speech).toHaveBeenCalledTimes(3)
  persisted = await KGContinuationAttempt.findOne({ studentId: student._id, level: 3, submissionId: translationId }).lean()
  expect(persisted?.feedbackAcknowledgedAt).toBeTruthy()
})

it('includes the target letter in Level 7 first- and second-letter narration', () => {
  expect(getKGContinuationNarration(7, 'kg07-stage-first-my')).toContain('first letter in MY is M')
  expect(getKGContinuationNarration(7, 'kg07-stage-second-my')).toContain('second letter in MY is Y')
  expect(getKGContinuationNarration(7, 'kg07-stage-first-we')).toContain('first letter in WE is W')
  expect(getKGContinuationNarration(7, 'kg07-stage-second-we')).toContain('second letter in WE is E')
})

it.each([
  ['MY', 'एम', 'वाई', 'माय'],
  ['NO', 'एन', 'ओ', 'नो'],
  ['OF', 'ओ', 'एफ़', 'ऑफ़'],
  ['SO', 'एस', 'ओ', 'सो'],
  ['TO', 'टी', 'ओ', 'तू'],
  ['WE', 'डब्ल्यू', 'ई', 'वी'],
] as const)('grades the first letter, second letter, and whole word for %s without scoring unclear or wrong speech', (
  word, first, second, whole,
) => {
  expect(gradeLevel7StageTranscription(first, word, 'first-letter', false)).toBe('correct')
  expect(gradeLevel7StageTranscription(second, word, 'second-letter', false)).toBe('correct')
  expect(gradeLevel7StageTranscription(whole, word, 'whole-word', false)).toBe('correct')
  expect(gradeLevel7StageTranscription('', word, 'whole-word', false)).toBe('unclear')
  expect(gradeLevel7StageTranscription('banana', word, 'whole-word', false)).toBe('incorrect')
})
