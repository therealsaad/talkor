import request from 'supertest'

import { createApp } from '../../src/app'
import { connectTestDatabase, disconnectTestDatabase, clearTestDatabase } from './dbTestUtils'
import { CurriculumClass } from '../../src/models/CurriculumClass'
import { Level } from '../../src/models/Level'
import { Progress } from '../../src/models/Progress'
import { School } from '../../src/models/School'
import { Student } from '../../src/models/Student'
import { hashPassword } from '../../src/utils/password'
import { signToken } from '../../src/utils/jwt'
import { vowelsVolume } from '../../src/curriculum/class1/volumes/g01-v01'
import { twoLetterWordsVolume } from '../../src/curriculum/class1/volumes/g01-v02'

function approvedAnswer(activity: typeof twoLetterWordsVolume.activities[number]): string {
  if (activity.type === 'MCQ') return activity.answer
  if (activity.type === 'LISTENING_CHOICE' || activity.type === 'MISSING_LETTER' || activity.type === 'SENTENCE_COMPLETION') {
    return JSON.stringify({ optionId: activity.answerOptionId })
  }
  if (activity.type === 'LETTER_ORDER') return JSON.stringify({ order: activity.answer })
  if (activity.type === 'MULTIPLE_SELECT') return JSON.stringify({ optionIds: activity.answerOptionIds })
  if (activity.type === 'MATCHING') return JSON.stringify({ pairs: activity.pairs })
  if (activity.type === 'SPEAK_PROMPT') return activity.acceptedAnswers[0]
  if (activity.type === 'SEQUENTIAL_SPEAK') {
    return JSON.stringify({ steps: activity.acceptedAnswers.map((forms) => forms[0]) })
  }
  return ''
}

const app = createApp()

beforeAll(async () => connectTestDatabase())
afterAll(async () => disconnectTestDatabase())
afterEach(async () => {
  jest.restoreAllMocks()
  await clearTestDatabase()
})

async function createStudent(grade = 1) {
  const school = await School.create({
    name: 'Volume Track Test School',
    code: `VOL${Date.now().toString().slice(-6)}`,
    passwordHash: await hashPassword('test-password'),
    status: 'active',
  })
  const student = await Student.create({
    schoolId: school._id,
    fullName: 'Volume Track Learner',
    rollNumber: '1',
    grade,
    passwordHash: await hashPassword('test-pin'),
    avatarType: 'GIRL',
    status: 'active',
  })
  const token = signToken({
    sub: student._id.toString(),
    role: 'STUDENT',
    schoolId: school._id.toString(),
  })
  return { school, student, token, headers: { Authorization: `Bearer ${token}` } }
}

async function completeNaturalVideo(studentId: any, headers: Record<string, string>, volumeId: string, durationSeconds = 90) {
  const lesson = await request(app)
    .get(`/api/progress/class1/volumes/${volumeId}`)
    .set(headers)
    .expect(200)
  await Progress.updateOne(
    { studentId, 'class1Volumes.volumeId': volumeId },
    { $set: { 'class1Volumes.$[volume].videoPlaybackStartedAt': new Date(Date.now() - (durationSeconds + 1) * 1000) } },
    { arrayFilters: [{ 'volume.volumeId': volumeId }] },
  )
  const response = await request(app)
    .post(`/api/progress/class1/volumes/${volumeId}/video-completed`)
    .set(headers)
    .send({
      playbackId: lesson.body.data.playbackId,
      videoEnded: true,
      watchedSeconds: durationSeconds,
      durationSeconds,
    })
  if (response.status !== 200) throw new Error(`Video completion failed (${response.status}): ${JSON.stringify(response.body)}`)
  return response
}

describe('Class 1 volume track', () => {
  it('serves both published volumes separately without changing existing level progress', async () => {
    const { school, student, headers } = await createStudent()
    const curriculumClass = await CurriculumClass.create({
      grade: 1,
      name: 'Class 1',
      order: 1,
      status: 'active',
    })
    const level = await Level.create({
      classId: curriculumClass._id,
      number: 1,
      order: 1,
      title: 'First Day',
      place: 'First Day Meadow',
      availability: 'PUBLISHED',
      status: 'active',
    })
    await Progress.create({
      studentId: student._id,
      classId: curriculumClass._id,
      curriculumVersion: 'existing-class1-level-progress',
      levels: [{
        levelId: level._id,
        status: 'unlocked',
        lessons: [],
        accuracy: 80,
        totalTimeMs: 1200,
      }],
      xp: 45,
      stars: 2,
      streak: 3,
    })

    const catalog = await request(app)
      .get('/api/progress/class1/volumes')
      .set(headers)
      .expect(200)
    expect(catalog.body.data).toHaveLength(2)
    expect(catalog.body.data[0]).toMatchObject({
      id: 'g01-v01',
      status: 'unlocked',
      activityCount: 25,
      completedActivityCount: 0,
    })
    expect(catalog.body.data[1]).toMatchObject({
      id: 'g01-v02',
      status: 'locked',
      activityCount: 25,
      completedActivityCount: 0,
    })

    const lesson = await request(app)
      .get('/api/progress/class1/volumes/g01-v01')
      .set(headers)
      .expect(200)
    expect(lesson.body.data.activities).toHaveLength(25)
    expect(lesson.body.data.activities[0]).toMatchObject({
      id: 'g01-v01-a01',
      type: 'MCQ',
      choices: expect.arrayContaining(['A']),
    })
    expect(lesson.body.data.activities[0]).not.toHaveProperty('answer')
    expect(lesson.body.data.activities[15]).not.toHaveProperty('acceptedAnswers')

    const before = await Progress.findOne({ studentId: student._id, classId: curriculumClass._id }).lean()
    expect(before?.curriculumVersion).toBe('existing-class1-level-progress')
    expect(before?.levels).toHaveLength(1)
    expect(before?.levels[0].levelId.toString()).toBe(level._id.toString())
    expect(before?.xp).toBe(45)
    expect(before?.stars).toBe(2)
    expect(before?.streak).toBe(3)
    expect(before?.class1Volumes).toHaveLength(2)
    expect(school._id).toBeDefined()
  })

  it('requires the video event, checks answers on the server, and records retries idempotently', async () => {
    const { student, headers } = await createStudent()
    await CurriculumClass.create({ grade: 1, name: 'Class 1', order: 1, status: 'active' })
    const activity = vowelsVolume.activities[0]
    const attempt = (answer: string, idempotencyKey: string) => request(app)
      .post(`/api/progress/class1/volumes/g01-v01/activities/${activity.id}/attempts`)
      .set(headers)
      .send({
        answer,
        startedAt: new Date(Date.now() - 1500).toISOString(),
        hintsUsed: 0,
        idempotencyKey,
      })

    await attempt('A', 'before-video').expect(422)
    await completeNaturalVideo(student._id, headers, 'g01-v01', 100)

    const incorrect = await attempt('B', 'retry-1').expect(200)
    expect(incorrect.body.data.attempt.correct).toBe(false)
    expect(incorrect.body.data.progress.completedActivityCount).toBe(0)

    const correct = await attempt('A.', 'retry-2').expect(200)
    expect(correct.body.data.attempt.correct).toBe(true)
    expect(correct.body.data.progress.completedActivityCount).toBe(1)

    const replay = await attempt('A.', 'retry-2').expect(200)
    expect(replay.body.data.alreadyProcessed).toBe(true)

    const refreshed = await request(app)
      .get('/api/progress/class1/volumes/g01-v01')
      .set(headers)
      .expect(200)
    expect(refreshed.body.data.completedActivityIds).toContain(activity.id)

    const saved = await Progress.findOne({ studentId: student._id }).lean()
    expect(saved?.levels).toHaveLength(0)
    expect(saved?.class1Volumes[0].attempts).toHaveLength(2)
    expect(saved?.class1Volumes[0].completedActivityIdsByVersion
      ?.find((entry) => entry.contentVersion === 'g01-v01-v1')
      ?.completedActivityIds).toContain(activity.id)
  })

  it('does not expose the Class 1 volume API to other student grades', async () => {
    for (const grade of [0, 2]) {
      const { headers } = await createStudent(grade)
      const response = await request(app)
        .get('/api/progress/class1/volumes')
        .set(headers)
        .expect(403)
      expect(response.body.error.code).toBe('CURRICULUM_ACCESS_DENIED')
    }
  })

  it('migrates legacy progress and resets completion when a volume content version changes', async () => {
    const { student, headers } = await createStudent()
    await CurriculumClass.create({ grade: 1, name: 'Class 1', order: 1, status: 'active' })
    await request(app).get('/api/progress/class1/volumes').set(headers).expect(200)

    const legacyCompletedIds = vowelsVolume.activities.map((activity) => activity.id)
    await Progress.updateOne(
      { studentId: student._id, 'class1Volumes.volumeId': 'g01-v01' },
      {
        $set: {
          'class1Volumes.$[volume].status': 'completed',
          'class1Volumes.$[volume].completedActivityIds': legacyCompletedIds,
          'class1Volumes.$[volume].contentVersion': null,
          'class1Volumes.$[volume].videoCompletedAt': new Date(),
          'class1Volumes.$[volume].completedAt': new Date(),
        },
        $unset: { 'class1Volumes.$[volume].completedActivityIdsByVersion': 1 },
      },
      { arrayFilters: [{ 'volume.volumeId': 'g01-v01' }] },
    )

    const migratedCatalog = await request(app)
      .get('/api/progress/class1/volumes')
      .set(headers)
      .expect(200)
    expect(migratedCatalog.body.data[0]).toMatchObject({
      id: 'g01-v01',
      status: 'completed',
      completedActivityCount: legacyCompletedIds.length,
    })

    await Progress.updateOne(
      { studentId: student._id, 'class1Volumes.volumeId': 'g01-v01' },
      {
        $set: {
          'class1Volumes.$[volume].status': 'completed',
          'class1Volumes.$[volume].contentVersion': 'older-content',
        },
        $unset: { 'class1Volumes.$[volume].completedActivityIdsByVersion': 1 },
      },
      { arrayFilters: [{ 'volume.volumeId': 'g01-v01' }] },
    )

    const updatedCatalog = await request(app)
      .get('/api/progress/class1/volumes')
      .set(headers)
      .expect(200)
    expect(updatedCatalog.body.data[0]).toMatchObject({
      id: 'g01-v01',
      status: 'in-progress',
      completedActivityCount: 0,
    })

    const saved = await Progress.findOne({ studentId: student._id }).lean()
    const savedVolume = saved?.class1Volumes.find((volume) => volume.volumeId === 'g01-v01')
    expect(savedVolume?.status).toBe('in-progress')
    expect(savedVolume?.completedActivityIdsByVersion).toEqual([{
      contentVersion: vowelsVolume.contentVersion,
      completedActivityIds: [],
    }])
  })

  it('enforces the video-first prerequisite, persists both volumes, and isolates student progress', async () => {
    const { student, headers } = await createStudent()
    await CurriculumClass.create({ grade: 1, name: 'Class 1', order: 1, status: 'active' })
    const lockedLesson = await request(app)
      .get('/api/progress/class1/volumes/g01-v02')
      .set(headers)
      .expect(423)
    expect(lockedLesson.body.error.code).toBe('UNIT_LOCKED')
    await request(app)
      .post('/api/progress/class1/volumes/g01-v02/video-completed')
      .set(headers)
      .send({ playbackId: '0'.repeat(64), videoEnded: true, watchedSeconds: 90, durationSeconds: 90 })
      .expect(423)
    await request(app)
      .post('/api/progress/class1/volumes/g01-v02/activities/g01-v02-a01/attempts')
      .set(headers)
      .send({
        answer: 'MY',
        startedAt: new Date(Date.now() - 1500).toISOString(),
        hintsUsed: 0,
        idempotencyKey: 'locked-volume-attempt',
      })
      .expect(423)

    await completeNaturalVideo(student._id, headers, 'g01-v01', 100)

    for (const activity of vowelsVolume.activities) {
      let answer = ''
      if (activity.type === 'MCQ') answer = activity.answer
      else if (activity.type === 'SPEAK_PROMPT') answer = activity.acceptedAnswers[0]
      const response = await request(app)
        .post(`/api/progress/class1/volumes/g01-v01/activities/${activity.id}/attempts`)
        .set(headers)
        .send({
          answer,
          startedAt: new Date(Date.now() - 1500).toISOString(),
          hintsUsed: 0,
          idempotencyKey: `complete-${activity.id}`,
        })
        .expect(200)
      expect(response.body.data.attempt.correct).toBe(true)
    }

    const finalProgress = await request(app)
      .get('/api/progress/class1/volumes')
      .set(headers)
      .expect(200)
    expect(finalProgress.body.data).toMatchObject([
      { id: 'g01-v01', status: 'completed', completedActivityCount: 25 },
      { id: 'g01-v02', status: 'unlocked', completedActivityCount: 0 },
    ])
    const v2Lesson = await request(app)
      .get('/api/progress/class1/volumes/g01-v02')
      .set(headers)
      .expect(200)
    expect(v2Lesson.body.data.activities).toHaveLength(25)
    expect(v2Lesson.body.data.contentVersion).toBe('g01-v02-v2')
    expect(v2Lesson.body.data.activities[0]).not.toHaveProperty('answer')
    expect(v2Lesson.body.data.activities[18]).not.toHaveProperty('acceptedAnswers')
    expect(v2Lesson.body.data.activities[0]).toMatchObject({
      type: 'LISTENING_CHOICE',
      prompt: 'Which word did you hear?',
      spokenPrompt: 'MY',
    })
    expect(v2Lesson.body.data.activities[17].spokenPrompt).toBe('This is my bag.')
    expect(v2Lesson.body.data.activities[12]).not.toHaveProperty('answer')
    const preVideoAttempt = await request(app)
      .post('/api/progress/class1/volumes/g01-v02/activities/g01-v02-a01/attempts')
      .set(headers)
      .send({
        answer: approvedAnswer(twoLetterWordsVolume.activities[0]),
        startedAt: new Date(Date.now() - 1500).toISOString(),
        hintsUsed: 0,
        idempotencyKey: 'v2-before-video',
      })
      .expect(422)
    expect(preVideoAttempt.body.error.code).toBe('BUSINESS_RULE_ERROR')
    await completeNaturalVideo(student._id, headers, 'g01-v02')

    const firstActivity = twoLetterWordsVolume.activities[0]
    if (firstActivity.type !== 'LISTENING_CHOICE') throw new Error('Expected Volume 2 to begin with listening.')
    const wrongChoice = firstActivity.choices.find((choice) => choice.id !== firstActivity.answerOptionId)
    if (!wrongChoice) throw new Error('Expected a listening distractor.')
    const wrongAttempt = await request(app)
      .post(`/api/progress/class1/volumes/g01-v02/activities/${firstActivity.id}/attempts`)
      .set(headers)
      .send({
        answer: JSON.stringify({ optionId: wrongChoice.id }),
        startedAt: new Date(Date.now() - 1500).toISOString(),
        hintsUsed: 0,
        idempotencyKey: 'v2-retry-wrong',
      })
      .expect(200)
    expect(wrongAttempt.body.data.attempt.correct).toBe(false)
    const correctAttempt = await request(app)
      .post(`/api/progress/class1/volumes/g01-v02/activities/${firstActivity.id}/attempts`)
      .set(headers)
      .send({
        answer: approvedAnswer(firstActivity),
        startedAt: new Date(Date.now() - 1500).toISOString(),
        hintsUsed: 0,
        idempotencyKey: 'v2-retry-correct',
      })
      .expect(200)
    expect(correctAttempt.body.data.attempt.correct).toBe(true)

    for (const activity of twoLetterWordsVolume.activities.slice(1)) {
      const answer = approvedAnswer(activity)
      if (activity.type === 'MULTIPLE_SELECT') {
        const duplicateSelection = JSON.stringify({
          optionIds: [...activity.answerOptionIds, activity.answerOptionIds[0]],
        })
        const invalid = await request(app)
          .post(`/api/progress/class1/volumes/${twoLetterWordsVolume.id}/activities/${activity.id}/attempts`)
          .set(headers)
          .send({
            answer: duplicateSelection,
            startedAt: new Date(Date.now() - 1500).toISOString(),
            hintsUsed: 0,
            idempotencyKey: `duplicate-${activity.id}`,
          })
          .expect(200)
        expect(invalid.body.data.attempt.correct).toBe(false)
      }
      if (activity.type === 'MATCHING') {
        const duplicatePair = JSON.stringify({
          pairs: [activity.pairs[0], activity.pairs[0], activity.pairs[0]],
        })
        const invalid = await request(app)
          .post(`/api/progress/class1/volumes/${twoLetterWordsVolume.id}/activities/${activity.id}/attempts`)
          .set(headers)
          .send({
            answer: duplicatePair,
            startedAt: new Date(Date.now() - 1500).toISOString(),
            hintsUsed: 0,
            idempotencyKey: `duplicate-${activity.id}`,
          })
          .expect(200)
        expect(invalid.body.data.attempt.correct).toBe(false)
      }
      const response = await request(app)
        .post(`/api/progress/class1/volumes/g01-v02/activities/${activity.id}/attempts`)
        .set(headers)
        .send({
          answer,
          startedAt: new Date(Date.now() - 1500).toISOString(),
          hintsUsed: 0,
          idempotencyKey: `complete-${activity.id}`,
        })
        .expect(200)
      expect(response.body.data.attempt.correct).toBe(true)
    }

    const completedCatalog = await request(app)
      .get('/api/progress/class1/volumes')
      .set(headers)
      .expect(200)
    expect(completedCatalog.body.data).toMatchObject([
      { id: 'g01-v01', status: 'completed', completedActivityCount: 25 },
      { id: 'g01-v02', status: 'completed', completedActivityCount: 25 },
    ])
    const saved = await Progress.findOne({ studentId: student._id }).lean()
    expect(saved?.levels).toHaveLength(0)
    expect(saved?.class1Volumes[0].status).toBe('completed')
    expect(saved?.class1Volumes[1].volumeId).toBe('g01-v02')
    expect(saved?.class1Volumes[1].status).toBe('completed')

    const otherStudent = await Student.create({
      schoolId: student.schoolId,
      fullName: 'Another Volume Learner',
      rollNumber: '2',
      grade: 1,
      passwordHash: await hashPassword('test-pin'),
      avatarType: 'BOY',
      status: 'active',
    })
    const otherHeaders = {
      Authorization: `Bearer ${signToken({
        sub: otherStudent._id.toString(),
        role: 'STUDENT',
        schoolId: student.schoolId.toString(),
      })}`,
    }
    const otherCatalog = await request(app)
      .get('/api/progress/class1/volumes')
      .set(otherHeaders)
      .expect(200)
    expect(otherCatalog.body.data).toMatchObject([
      { id: 'g01-v01', status: 'unlocked', completedActivityCount: 0 },
      { id: 'g01-v02', status: 'locked', completedActivityCount: 0 },
    ])
    const otherProgress = await Progress.findOne({ studentId: otherStudent._id }).lean()
    expect(otherProgress?.class1Volumes.map((volume) => volume.status)).toEqual(['unlocked', 'locked'])
  }, 120000)
})
