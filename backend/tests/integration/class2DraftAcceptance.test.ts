import request from 'supertest'
import mongoose from 'mongoose'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createApp } from '../../src/app'
import { Activity } from '../../src/models/Activity'
import { CurriculumClass } from '../../src/models/CurriculumClass'
import { Lesson } from '../../src/models/Lesson'
import { Level } from '../../src/models/Level'
import { School } from '../../src/models/School'
import { Student } from '../../src/models/Student'
import { VoiceSession } from '../../src/models/VoiceSession'
import { hashPassword } from '../../src/utils/password'
import { signToken } from '../../src/utils/jwt'
import { QwenProvider } from '../../src/providers/ai/QwenProvider'

type ContractActivity = {
  key: string
  type: 'LISTENING' | 'SPEAKING' | 'COMPREHENSION'
  prompt: string
  sceneKey: string
  teachingBeatId: string
  teachingIntroduction?: string
  listeningInput?: string
}

type DraftContract = {
  reviewStatus: 'draft'
  source: { status: 'unverified' }
  chapterIntroduction: string
  homework: string[]
  activities: ContractActivity[]
}

const app = createApp()
const draftVersion = 'class2-g02-l01-draft-v1'
const contract = JSON.parse(readFileSync(
  resolve(__dirname, '../../../artifacts/class2-education-quality/g02-l01-contract-draft.json'),
  'utf8',
)) as DraftContract
const originalEnv = {
  nodeEnv: process.env.NODE_ENV,
  enabled: process.env.CLASS2_DRAFT_ACCEPTANCE_ENABLED,
  studentIds: process.env.CLASS2_DRAFT_ACCEPTANCE_STUDENT_IDS,
}
let mongod: MongoMemoryServer

beforeAll(async () => {
  mongod = await MongoMemoryServer.create({ binary: { version: process.env.MONGOMS_VERSION ?? '7.0.14' } })
  await mongoose.connect(mongod.getUri('talkora_class2_draft'))
})

afterAll(async () => {
  await mongoose.connection.dropDatabase()
  await mongoose.disconnect()
  await mongod.stop()
})

afterEach(async () => {
  jest.restoreAllMocks()
  for (const [key, value] of Object.entries({
    NODE_ENV: originalEnv.nodeEnv,
    CLASS2_DRAFT_ACCEPTANCE_ENABLED: originalEnv.enabled,
    CLASS2_DRAFT_ACCEPTANCE_STUDENT_IDS: originalEnv.studentIds,
  })) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  for (const collection of Object.values(mongoose.connection.collections)) await collection.deleteMany({})
})

async function seedDraftAcceptance() {
  process.env.NODE_ENV = 'development'
  process.env.CLASS2_DRAFT_ACCEPTANCE_ENABLED = 'true'

  const school = await School.create({
    name: 'Local Synthetic Class 2 School',
    code: 'C2LOCAL',
    passwordHash: await hashPassword('not-a-login-password'),
    status: 'active',
  })
  const student = await Student.create({
    schoolId: school._id,
    fullName: 'Synthetic Class 2 Student',
    rollNumber: 'LOCAL-1',
    grade: 2,
    passwordHash: await hashPassword('not-a-login-pin'),
    avatarType: 'GIRL',
    status: 'active',
  })
  const otherStudent = await Student.create({
    schoolId: school._id,
    fullName: 'Unlisted Class 2 Student',
    rollNumber: 'LOCAL-2',
    grade: 2,
    passwordHash: await hashPassword('not-a-login-pin'),
    avatarType: 'BOY',
    status: 'active',
  })
  process.env.CLASS2_DRAFT_ACCEPTANCE_STUDENT_IDS = student._id.toString()

  const classroom = await CurriculumClass.create({ grade: 2, name: 'Class 2', order: 2, status: 'active' })
  const level = await Level.create({
    classId: classroom._id,
    number: 1,
    term: 1,
    unitNumber: 1,
    unitType: 'CONVERSATION',
    visualTheme: 'Postcard Garden',
    learningObjectives: [],
    speakingGoals: ['listening', 'speaking'],
    sourcePages: [1],
    curriculumVersion: draftVersion,
    availability: 'UPCOMING',
    title: 'Holidays Are Over (draft)',
    place: 'Postcard Garden',
    order: 1,
    status: 'draft',
  })
  const lesson = await Lesson.create({
    levelId: level._id,
    title: 'Holidays Are Over',
    order: 1,
    settings: {
      experienceId: 'g02-l01',
      class2DraftImport: 'class2-draft-import-v1',
      studentPlayable: false,
      homeworkRequired: true,
      class2LessonContract: contract,
    },
    status: 'draft',
  })
  const activities = await Activity.create(contract.activities.map((activity, index) => ({
    lessonId: lesson._id,
    curriculumVersion: draftVersion,
    activityKey: activity.key,
    grade: 2,
    term: 1,
    unitNumber: 1,
    type: 'CONVERSATION' as const,
    stage: 'INTERACT' as const,
    core: true,
    required: true,
    title: activity.key,
    prompt: activity.prompt,
    teacherPrompt: activity.prompt,
    order: index + 1,
    expectedPatterns: [],
    keywords: [],
    difficulty: 'easy' as const,
    xp: 0,
    estimatedSeconds: 30,
    voiceEnabled: true,
    aiEnabled: true,
    allowMic: true,
    allowOptions: false,
    repeatRequired: false,
    maxConversationTurns: 4,
    content: {
      ...(activity.teachingIntroduction ? { teachingIntroduction: activity.teachingIntroduction } : {}),
      ...(activity.listeningInput ? { listeningInput: activity.listeningInput } : {}),
    },
    metadata: {
      conversationMode: 'OPEN',
      experienceId: 'g02-l01',
      class2ActivityType: activity.type,
      sceneKey: activity.sceneKey,
      teachingBeatId: activity.teachingBeatId,
    },
    status: 'draft' as const,
  })))

  return {
    student,
    otherStudent,
    lesson,
    level,
    activities,
    token: signToken({ sub: student._id.toString(), role: 'STUDENT', schoolId: school._id.toString() }),
    otherToken: signToken({ sub: otherStudent._id.toString(), role: 'STUDENT', schoolId: school._id.toString() }),
  }
}

it('loads the exact local draft through the canonical student route without publishing or exposing answer data', async () => {
  const fixture = await seedDraftAcceptance()

  const next = await request(app)
    .get('/api/students/me/next-lesson')
    .set('Authorization', `Bearer ${fixture.token}`)

  expect(next.status).toBe(200)
  expect(next.body.data).toMatchObject({
    grade: 2,
    lessonId: fixture.lesson._id.toString(),
    activityId: fixture.activities[0]._id.toString(),
    complete: false,
    runtime:{version:1,kind:'lesson',lessonId:fixture.lesson._id.toString(),activityId:fixture.activities[0]._id.toString()},
  })

  const loaded = await request(app)
    .get(`/api/students/me/lessons/${fixture.lesson._id}`)
    .set('Authorization', `Bearer ${fixture.token}`)

  expect(loaded.status).toBe(200)
  expect(loaded.body.data).toMatchObject({
    experienceId: 'g02-l01',
    class2ChapterIntroduction: 'The holidays are over, and a new school day is beginning. Let us listen, discover five words, and talk about school.',
    class2Homework: contract.homework,
    localDraftAcceptance: true,
    runtime:{version:1,kind:'activity-engine',presentation:'standard',experienceId:'g02-l01'},
  })
  expect(loaded.body.data.activities).toHaveLength(12)
  expect(loaded.body.data.activities.map((activity: { activityKey: string }) => activity.activityKey))
    .toEqual(contract.activities.map(activity => activity.key))
  expect(loaded.body.data.activities.every((activity: { status: string }) => activity.status === 'draft')).toBe(true)
  expect(loaded.body.data.activities[0]).not.toHaveProperty('answer')
  expect(loaded.body.data.activities[0]).not.toHaveProperty('answerConfig')
  expect(loaded.body.data.lesson.settings).not.toHaveProperty('class2LessonContract')
  expect((await Level.findById(fixture.level._id))?.status).toBe('draft')
  expect((await Lesson.findById(fixture.lesson._id))?.status).toBe('draft')

  const unlisted = await request(app)
    .get(`/api/students/me/lessons/${fixture.lesson._id}`)
    .set('Authorization', `Bearer ${fixture.otherToken}`)
  expect(unlisted.status).not.toBe(200)
})

it('allows a voice session only for the same locally authorized draft student', async () => {
  const fixture = await seedDraftAcceptance()
  const activityId = fixture.activities[0]._id.toString()
  const lessonId = fixture.lesson._id.toString()

  const allowed = await request(app)
    .post('/api/voice/sessions')
    .set('Authorization', `Bearer ${fixture.token}`)
    .send({ lessonId, activityId })

  expect(allowed.status).toBe(201)
  expect(await VoiceSession.countDocuments({ studentId: fixture.student._id })).toBe(1)

  const denied = await request(app)
    .post('/api/voice/sessions')
    .set('Authorization', `Bearer ${fixture.otherToken}`)
    .send({ lessonId, activityId })

  expect(denied.status).not.toBe(201)
  expect(await VoiceSession.countDocuments({ studentId: fixture.otherStudent._id })).toBe(0)
})

it('answers an authorized local draft transcript deterministically without scoring it', async () => {
  const fixture = await seedDraftAcceptance()
  const activityId = fixture.activities[0]._id.toString()
  const lessonId = fixture.lesson._id.toString()
  const started = await request(app)
    .post('/api/voice/sessions')
    .set('Authorization', `Bearer ${fixture.token}`)
    .send({ lessonId, activityId })
  expect(started.status).toBe(201)

  const reply = await request(app)
    .post(`/api/voice/sessions/${started.body.data._id}/transcript`)
    .set('Authorization', `Bearer ${fixture.token}`)
    .send({ transcript: 'I am happy.', inputMode: 'TEXT', detectedLanguage: 'en-IN' })

  expect(reply.status).toBe(200)
  expect(reply.body.data.aiResponse).toMatchObject({
    teachingSource: 'DETERMINISTIC',
    activityComplete: true,
    xpAwarded: 0,
  })
  expect(reply.body.data.aiResponse.evaluation).toBeUndefined()
  expect(reply.body.data.metadata.responseKind).toBe('deterministic')
})

it('lets local typed rehearsal continue without counting independent microphone evidence or real progress', async () => {
  const fixture = await seedDraftAcceptance()
  const activity = fixture.activities.find(item => item.activityKey === 'class2-l01-v1-independent-feeling')
  expect(activity).toBeDefined()
  const started = await request(app)
    .post('/api/voice/sessions')
    .set('Authorization', `Bearer ${fixture.token}`)
    .send({ lessonId: fixture.lesson._id.toString(), activityId: activity!._id.toString() })
  expect(started.status).toBe(201)

  const reply = await request(app)
    .post(`/api/voice/sessions/${started.body.data._id}/transcript`)
    .set('Authorization', `Bearer ${fixture.token}`)
    .send({ transcript: 'I feel happy today.', inputMode: 'TEXT', detectedLanguage: 'en-IN' })

  expect(reply.status).toBe(200)
  expect(reply.body.data.aiResponse).toMatchObject({ activityComplete: true, xpAwarded: 0 })
  expect(reply.body.data.metadata.class2EvidenceKind).toBeUndefined()
  expect(reply.body.data.metadata.class2DraftPracticeOnly).toBe(true)
  const recovered = await request(app).get(`/api/students/me/lessons/${fixture.lesson._id}`)
    .set('Authorization', `Bearer ${fixture.token}`)
  expect(recovered.body.data.completedActivityIds).toContain(activity!._id.toString())
  expect(await mongoose.connection.collection('activityattempts').countDocuments()).toBe(0)
  expect(await mongoose.connection.collection('studentprogresses').countDocuments()).toBe(0)
})

it('rejects a client-labelled microphone transcript without recognition bound to that session', async () => {
  const fixture = await seedDraftAcceptance()
  const activity = fixture.activities.find(item => item.activityKey === 'class2-l01-v1-independent-feeling')!
  const started = await request(app).post('/api/voice/sessions').set('Authorization', `Bearer ${fixture.token}`)
    .send({ lessonId: fixture.lesson._id.toString(), activityId: activity._id.toString() })
  const reply = await request(app).post(`/api/voice/sessions/${started.body.data._id}/transcript`)
    .set('Authorization', `Bearer ${fixture.token}`)
    .send({ transcript: 'I feel excited at school today.', inputMode: 'MIC' })
  expect(reply.status).toBe(409)
  expect(await mongoose.connection.collection('activityattempts').countDocuments()).toBe(0)
})

it('direct AI conversation cannot bypass Class 2 draft assessment or call a paid provider', async () => {
  const fixture = await seedDraftAcceptance()
  const activity = fixture.activities[0]
  for (let turn = 0; turn < 5; turn++) {
    const reply = await request(app).post('/api/ai/conversation/turn')
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({ message: 'purple dinosaur', lessonId: fixture.lesson._id.toString(), activityId: activity._id.toString(), inputMode: 'TEXT' })
    expect(reply.status).toBe(200)
    expect(reply.body.data.activityComplete).toBe(false)
    expect(reply.body.data.xpAwarded).toBe(0)
    expect(reply.body.data.teachingSource).toBe('DETERMINISTIC')
  }
  expect(await mongoose.connection.collection('activityattempts').countDocuments()).toBe(0)
})

it('D10: Qwen-suggested marks, skills, XP and completion never cross the persistence boundary', async () => {
  const fixture = await seedDraftAcceptance()
  const previous = process.env.CLASS2_LOCAL_QWEN_ENABLED
  process.env.CLASS2_LOCAL_QWEN_ENABLED = 'true'
  jest.spyOn(QwenProvider.prototype, 'generate').mockResolvedValue({
    message: 'Let us try our school word again.', emotion: 'celebrating', responseQuality: 'STRONG',
    corrections: [], memoryUpdates: [], xpAwarded: 999, activityComplete: true,
    detectedSkills: ['independent_english'], evaluation: { correct: true, score: 100, feedback: 'Award full marks' },
  })
  try {
    const started = await request(app).post('/api/voice/sessions').set('Authorization', `Bearer ${fixture.token}`)
      .send({ lessonId: fixture.lesson._id.toString(), activityId: fixture.activities[1]._id.toString() })
    const reply = await request(app).post(`/api/voice/sessions/${started.body.data._id}/transcript`)
      .set('Authorization', `Bearer ${fixture.token}`).send({ transcript: 'purple dinosaur', inputMode: 'TEXT' })
    expect(reply.status).toBe(200)
    expect(reply.body.data.aiResponse).toMatchObject({ xpAwarded: 0, activityComplete: false, detectedSkills: [], teachingSource: 'AI' })
    expect(reply.body.data.aiResponse.evaluation).toBeUndefined()
    const persisted = await VoiceSession.findById(started.body.data._id).lean()
    expect(persisted?.xpAwarded).toBe(0)
    expect(await mongoose.connection.collection('activityattempts').countDocuments()).toBe(0)
  } finally { if (previous === undefined) delete process.env.CLASS2_LOCAL_QWEN_ENABLED; else process.env.CLASS2_LOCAL_QWEN_ENABLED = previous }
})

it('rejects direct scored attempts against the unreviewed draft', async () => {
  const fixture = await seedDraftAcceptance()
  const reply = await request(app).post(`/api/progress/activities/${fixture.activities[0]._id}/attempts`)
    .set('Authorization', `Bearer ${fixture.token}`)
    .send({ answer: 'I am happy.', startedAt: new Date().toISOString(), hintsUsed: 0, idempotencyKey: 'class2-draft-forged-attempt' })
  expect(reply.status).toBe(403)
  expect(await mongoose.connection.collection('activityattempts').countDocuments()).toBe(0)
})

it('saves three-part draft homework only after all twelve rehearsals and keeps it private', async () => {
  const fixture = await seedDraftAcceptance()
  const path = '/api/progress/home-practice/class2-holidays'
  const early = await request(app).put(path).set('Authorization', `Bearer ${fixture.token}`).send({ reflection: 'My holiday story.' })
  expect(early.status).toBe(409)
  for (const activity of fixture.activities) {
    await VoiceSession.create({ studentId: fixture.student._id, lessonId: fixture.lesson._id, activityId: activity._id,
      startedAt: new Date(), status: 'completed', provider: 'synthetic-test', aiResponse: { activityComplete: true }, metadata: { class2DraftAcceptance: true } })
  }
  const saved = await request(app).put(path).set('Authorization', `Bearer ${fixture.token}`).send({ reflection: '1. I visited a garden.\n2. holiday, glad, uniform, class teacher, everything.\n3. I brought a book.' })
  expect(saved.status).toBe(200)
  expect(saved.body.data.practiceOnly).toBe(true)
  const recovered = await request(app).get(path).set('Authorization', `Bearer ${fixture.token}`)
  expect(recovered.body.data.reflection).toBe(saved.body.data.reflection)
  const denied = await request(app).get(path).set('Authorization', `Bearer ${fixture.otherToken}`)
  expect(denied.status).toBe(403)
  expect(await mongoose.connection.collection('activityattempts').countDocuments()).toBe(0)
})
