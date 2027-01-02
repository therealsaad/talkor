import request from 'supertest'
import { createApp } from '../../src/app'
import { School } from '../../src/models/School'
import { Student } from '../../src/models/Student'
import { CurriculumClass } from '../../src/models/CurriculumClass'
import { Level } from '../../src/models/Level'
import { Lesson } from '../../src/models/Lesson'
import { Activity } from '../../src/models/Activity'
import { ProgressService } from '../../src/services/progress.service'
import { StudentLessonFastService } from '../../src/services/student-lesson-fast.service'
import { signToken } from '../../src/utils/jwt'
import { GRADE3_ABOUT_ME_CONTRACT } from '../../src/curriculum/grade3-about-me-contract'
import { GRADE3_FAMILY_HOME_CONTRACT } from '../../src/curriculum/grade3-family-home-contract'
import { connectTestDatabase, disconnectTestDatabase, clearTestDatabase } from './dbTestUtils'

const app = createApp()

beforeAll(connectTestDatabase)
afterAll(disconnectTestDatabase)
afterEach(clearTestDatabase)

async function createContractLevel({
  classId,
  number,
  contract,
}: {
  classId: string
  number: 1 | 2
  contract: typeof GRADE3_ABOUT_ME_CONTRACT | typeof GRADE3_FAMILY_HOME_CONTRACT
}) {
  const level = await Level.create({
    classId,
    number,
    order: number,
    title: number === 1 ? 'About Me' : 'My Family and Home',
    place: 'Classroom',
    status: 'active',
    availability: 'PUBLISHED',
  })
  const lesson = await Lesson.create({
    levelId: level._id,
    title: number === 1 ? 'About Me' : 'My Family and Home',
    order: 1,
    status: 'active',
    settings: {
      experienceId: contract.experienceId,
      studentPlayable: true,
    },
  })
  const definitions = [...contract.activities, contract.unitCheck]
  const created = []
  for (const [index, definition] of definitions.entries()) {
    created.push(await Activity.create({
      lessonId: lesson._id,
      activityKey: definition.activityKey,
      type: definition.type,
      stage: definition.stage,
      title: definition.activityKey,
      prompt: definition.activityKey,
      order: index + 1,
      voiceEnabled: definition.voiceEnabled,
      aiEnabled: definition.aiEnabled,
      allowMic: definition.allowMic,
      core: true,
      required: true,
      status: 'active',
      conversationGoal: definition.conversationGoal,
      metadata: definition.metadata,
    }))
  }
  return { level, lesson, activities: created }
}

test('Class 3 Grade 3 published lessons resolve for next, package loading, lock and unlock', async () => {
  const school = await School.create({
    name: 'Grade 3 Memory School',
    code: 'G3MEM',
    passwordHash: 'hash',
    status: 'active',
  })
  const student = await Student.create({
    schoolId: school._id,
    fullName: 'Grade 3 Memory Learner',
    rollNumber: 'g3-memory',
    grade: 3,
    passwordHash: 'hash',
    avatarType: 'BOY',
    status: 'active',
  })
  const curriculumClass = await CurriculumClass.create({
    grade: 3,
    name: 'Class 3',
    order: 3,
    status: 'active',
  })
  const level1 = await createContractLevel({
    classId: curriculumClass._id.toString(),
    number: 1,
    contract: GRADE3_ABOUT_ME_CONTRACT,
  })
  const level2 = await createContractLevel({
    classId: curriculumClass._id.toString(),
    number: 2,
    contract: GRADE3_FAMILY_HOME_CONTRACT,
  })
  const authorization = 'Bearer ' + signToken({
    sub: student._id.toString(),
    schoolId: school._id.toString(),
    role: 'STUDENT',
    sv: 0,
  })

  const next = await request(app).get('/api/students/me/next-lesson')
    .set('Authorization', authorization)
    .expect(200)
  expect(next.body.data).toMatchObject({
    grade: 3,
    lessonId: level1.lesson._id.toString(),
  })

  const level1Package = await request(app).get(`/api/students/me/lessons/${level1.lesson._id}`)
    .set('Authorization', authorization)
    .expect(200)
  expect(level1Package.body.data.experienceId).toBe('g03-l01')
  expect(level1Package.body.data.lesson.title).toBe('About Me')

  await request(app).get(`/api/students/me/lessons/${level2.lesson._id}`)
    .set('Authorization', authorization)
    .expect(422)

  for (const activity of level1.activities) {
    await ProgressService.submitAttempt({
      studentId: student._id.toString(),
      activityId: activity._id.toString(),
      answer: 'completed',
      startedAt: new Date(Date.now() - 1000),
      hintsUsed: 0,
      evaluation: { score: 100, feedback: 'Completed in isolated Grade 3 test fixture' },
      idempotencyKey: `grade3-l1-${activity.activityKey}`,
    })
  }

  const resumed = await StudentLessonFastService.next(student._id.toString())
  expect(resumed.lessonId).toBe(level2.lesson._id.toString())

  const level2Package = await request(app).get(`/api/students/me/lessons/${level2.lesson._id}`)
    .set('Authorization', authorization)
    .expect(200)
  expect(level2Package.body.data.experienceId).toBe('g03-l02')
  expect(level2Package.body.data.lesson.title).toBe('My Family and Home')
})

test('missing active Grade 3 CurriculumClass relationship returns the real unavailable-curriculum condition', async () => {
  const school = await School.create({
    name: 'Unmapped Grade 3 Memory School',
    code: 'G3NONE',
    passwordHash: 'hash',
    status: 'active',
  })
  const student = await Student.create({
    schoolId: school._id,
    fullName: 'Unmapped Grade 3 Learner',
    rollNumber: 'g3-unmapped',
    grade: 3,
    passwordHash: 'hash',
    avatarType: 'BOY',
    status: 'active',
  })
  await expect(StudentLessonFastService.next(student._id.toString()))
    .rejects.toThrow(/Published curriculum is not available for Class 3/)
})
