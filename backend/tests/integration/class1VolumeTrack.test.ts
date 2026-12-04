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
import * as class1VolumeRegistry from '../../src/curriculum/class1/volumes/registry'
import type { Class1VolumeDefinition } from '../../src/curriculum/class1/volumes/types'

const app = createApp()
const secondVolume: Class1VolumeDefinition = {
  id: 'g01-v02',
  order: 2,
  title: 'Two-Letter Words',
  description: 'Practice simple two-letter words.',
  status: 'published',
  prerequisiteVolumeId: 'g01-v01',
  video: {
    src: '/lessons/class-01/volumes/g01-v02/two-letter-words.mp4',
    mimeType: 'video/mp4',
  },
  learningObjectives: ['Read simple two-letter words.'],
  activities: [{
    id: 'g01-v02-a01',
    order: 1,
    type: 'MCQ',
    stage: 'INTERACT',
    title: 'Choose a word',
    prompt: 'Choose the word am.',
    choices: ['am', 'an'],
    answer: 'am',
    difficulty: 'easy',
    expectedSeconds: 15,
    required: true,
  }],
}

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

describe('Class 1 volume track', () => {
  it('serves the published Vowels track separately without creating or changing level progress', async () => {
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
    expect(catalog.body.data).toHaveLength(1)
    expect(catalog.body.data[0]).toMatchObject({
      id: 'g01-v01',
      status: 'unlocked',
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
    expect(before?.class1Volumes).toHaveLength(1)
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
    await request(app)
      .post('/api/progress/class1/volumes/g01-v01/video-completed')
      .set(headers)
      .send({})
      .expect(200)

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
    expect(saved?.class1Volumes[0].completedActivityIds).toEqual([activity.id])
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

  it('completes Volume 1 after the video and all required activities, then unlocks a registered Volume 2', async () => {
    jest.spyOn(class1VolumeRegistry, 'getPublishedClass1Volumes')
      .mockReturnValue([vowelsVolume, secondVolume])
    jest.spyOn(class1VolumeRegistry, 'findClass1Volume')
      .mockImplementation((volumeId) => [vowelsVolume, secondVolume].find((volume) => volume.id === volumeId))

    const { student, headers } = await createStudent()
    await CurriculumClass.create({ grade: 1, name: 'Class 1', order: 1, status: 'active' })
    await request(app)
      .post('/api/progress/class1/volumes/g01-v01/video-completed')
      .set(headers)
      .send({})
      .expect(200)

    for (const activity of vowelsVolume.activities) {
      const answer = activity.type === 'MCQ' ? activity.answer : activity.acceptedAnswers[0]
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
    await request(app)
      .get('/api/progress/class1/volumes/g01-v02')
      .set(headers)
      .expect(200)
    const saved = await Progress.findOne({ studentId: student._id }).lean()
    expect(saved?.levels).toHaveLength(0)
    expect(saved?.class1Volumes[0].status).toBe('completed')
    expect(saved?.class1Volumes[1].volumeId).toBe('g01-v02')
    expect(saved?.class1Volumes[1].status).toBe('unlocked')
  }, 60000)
})
