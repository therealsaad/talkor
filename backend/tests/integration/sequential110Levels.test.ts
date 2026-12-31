import request from 'supertest'
import { createApp } from '../../src/app'
import { School } from '../../src/models/School'
import { Student } from '../../src/models/Student'
import { CurriculumClass } from '../../src/models/CurriculumClass'
import { Level } from '../../src/models/Level'
import { Lesson } from '../../src/models/Lesson'
import { Activity } from '../../src/models/Activity'
import { Progress } from '../../src/models/Progress'
import { ProgressService } from '../../src/services/progress.service'
import { StudentLessonFastService } from '../../src/services/student-lesson-fast.service'
import { StudentCurriculumService } from '../../src/services/student-curriculum.service'
import { reviewState, reviewReceipt, acknowledgeReview, checkReviewTurn, turns } from '../../src/services/greetings-review'
import { homePractice, toysPractice } from '../../src/services/my-home-practice'
import { signToken } from '../../src/utils/jwt'
import { connectTestDatabase, disconnectTestDatabase, clearTestDatabase } from './dbTestUtils'
const app = createApp()
beforeAll(connectTestDatabase)
afterAll(disconnectTestDatabase)
afterEach(clearTestDatabase)

async function fixture(grade: number) {
  const school = await School.create({
    name: 'Sequential Grades School', code: 'SEQ' + grade, passwordHash: 'hash', status: 'active',
  })
  const student = await Student.create({
    schoolId: school._id, fullName: 'Sequential Learner', rollNumber: 'seq' + grade,
    grade, passwordHash: 'hash', avatarType: 'BOY', status: 'active',
  })
  const klass = await CurriculumClass.create({
    grade, name: 'Class ' + grade, order: grade, status: 'active',
  })
  const add = async (number: number, published = true) => {
    const level = await Level.create({
      classId: klass._id, number, order: number, title: 'Level ' + number,
      place: 'School', status: published ? 'active' : 'draft',
      availability: published ? 'PUBLISHED' : 'UPCOMING',
    })
    const lesson = await Lesson.create({
      levelId: level._id, title: 'Lesson ' + number, order: 1,
      status: published ? 'active' : 'draft',
    })
    const activity = await Activity.create({
      lessonId: lesson._id, type: 'MCQ', stage: 'FINAL_CHALLENGE',
      title: 'Question ' + number, prompt: 'Say yes', order: 1,
      answer: 'YES', xp: 10, required: true, core: true,
      status: published ? 'active' : 'draft',
    })
    return { level, lesson, activity }
  }
  const first = await add(1)
  const second = await add(2)
  const third = await add(3, false)
  const fourth = await add(4)
  const authorization = 'Bearer ' + signToken({
    sub: student._id.toString(), schoolId: school._id.toString(), role: 'STUDENT', sv: 0,
  })
  return { student, school, klass, first, second, third, fourth, authorization }
}

it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])(
  'Class %i enforces published 1→2 and blocks unpublished-gap 3→4 even by direct request',
  async (grade) => {
    const { student, klass, first, second, fourth, authorization } = await fixture(grade)
    const id = student._id.toString(), classId = klass._id.toString()
    const before = await ProgressService.getForStudent(id, classId)
    const state = (levelId: string) => before.levels.find((p) => p.levelId.toString() === levelId)?.status
    expect(state(first.level._id.toString())).toBe('unlocked')
    expect(state(second.level._id.toString())).toBe('locked')
    expect(state(fourth.level._id.toString())).toBe('locked')

    const next = await request(app).get('/api/students/me/next-lesson')
      .set('Authorization', authorization).expect(200)
    expect(next.body.data).toMatchObject({ lessonId: first.lesson._id.toString(), complete: false })
    if (grade===4) {
      await request(app).get('/api/students/me/lessons/' + first.lesson._id).set('Authorization', authorization).expect(200)
      const map=await StudentCurriculumService.get(id)
      expect(map.units.find(unit=>unit.id===first.level.id)).toMatchObject({status:'CURRENT',lessonCount:1})
    }

    await request(app).get('/api/students/me/lessons/' + second.lesson._id)
      .set('Authorization', authorization).expect(422)
    await request(app).get('/api/students/me/lessons/' + fourth.lesson._id)
      .set('Authorization', authorization).expect(422)

    // Neither a forged deep-link nor direct answer submission unlocks future levels.
    await expect(ProgressService.submitAttempt({
      studentId: id, activityId: second.activity._id.toString(),
      answer: 'YES', startedAt: new Date(Date.now() - 1000), hintsUsed: 0,
    })).rejects.toThrow(/previous published level/i)

    await ProgressService.submitAttempt({
      studentId: id, activityId: first.activity._id.toString(),
      answer: 'YES', startedAt: new Date(Date.now() - 1000), hintsUsed: 0,
      idempotencyKey: 'first-' + grade,
    })
    const afterFirst = await ProgressService.getForStudent(id, classId)
    expect(afterFirst.levels.find((p) => p.levelId.equals(first.level._id))?.status).toBe('completed')
    expect(afterFirst.levels.find((p) => p.levelId.equals(second.level._id))?.status).toBe('unlocked')
    expect(afterFirst.levels.find((p) => p.levelId.equals(fourth.level._id))?.status).toBe('locked')
    const resumed = await StudentLessonFastService.next(id)
    expect(resumed).toMatchObject({ lessonId: second.lesson._id.toString(), complete: false })

    await ProgressService.submitAttempt({
      studentId: id, activityId: second.activity._id.toString(),
      answer: 'YES', startedAt: new Date(Date.now() - 1000), hintsUsed: 0,
      idempotencyKey: 'second-' + grade,
    })
    const afterSecond = await ProgressService.getForStudent(id, classId)
    expect(afterSecond.levels.find((p) => p.levelId.equals(second.level._id))?.status).toBe('completed')
    expect(afterSecond.levels.find((p) => p.levelId.equals(fourth.level._id))?.status).toBe('locked')
    const waiting = await StudentLessonFastService.next(id)
    expect(waiting).toMatchObject({ lessonId: null, complete: false, blocked: true })
    await request(app).get('/api/students/me/lessons/' + fourth.lesson._id)
      .set('Authorization', authorization).expect(422)
    expect((await Progress.findOne({ studentId: student._id, classId: klass._id }))?.levels
      .find((p) => p.levelId.equals(fourth.level._id))?.status).toBe('locked')
  },
)

it.each([
  ['My Favourite Things','class4-term1-v1'],
  ['Likes and Dislikes','talkora-syllabus-v1'],
])('Class 4 holds the registered Level 1 (%s) until approved publication',async(title,curriculumVersion)=>{
  const {student,first,authorization}=await fixture(4)
  await Level.updateOne({_id:first.level._id},{$set:{title,curriculumVersion}})
  const next=await request(app).get('/api/students/me/next-lesson').set('Authorization',authorization).expect(200)
  expect(next.body.data).toMatchObject({lessonId:null,complete:false,blocked:true})
  const denied=await request(app).get('/api/students/me/lessons/'+first.lesson._id).set('Authorization',authorization).expect(403)
  expect(denied.body.error).toMatchObject({code:'ACTIVITY_NOT_AVAILABLE'})
  const map=await StudentCurriculumService.get(student.id)
  expect(map.units.find(unit=>unit.id===first.level.id)).toMatchObject({status:'UPCOMING',lessonCount:0,lessons:[]})
})
 
it('a published lesson with no required activities never self-completes to unlock the next class level', async () => {
  const { student, klass, second } = await fixture(2)
  await Activity.deleteMany({ lessonId: (await Lesson.findOne({ levelId: (await Level.findOne({ classId: klass._id, number: 1 }))?._id }))?._id })
  const saved = await ProgressService.getForStudent(student._id.toString(), klass._id.toString())
  expect(saved.levels.find((p) => p.levelId.equals(second.level._id))?.status).toBe('locked')
})


it.each([2, 6])(
  'Class %i resumes exactly Level 3 after its syllabus is published and unlocks Level 4 only after it is mastered',
  async (grade) => {
    const { student, klass, first, second, third, fourth } = await fixture(grade)
    const studentId = student._id.toString()
    const classId = klass._id.toString()
    const submit = async (activityId: string, key: string) =>
      ProgressService.submitAttempt({
        studentId, activityId, answer: 'YES',
        startedAt: new Date(Date.now() - 1000), hintsUsed: 0, idempotencyKey: key,
      })
    await submit(first.activity._id.toString(), 'published-first-' + grade)
    await submit(second.activity._id.toString(), 'published-second-' + grade)
    expect(await StudentLessonFastService.next(studentId)).toMatchObject({ blocked: true })

    // An educator publishing a complete, real lesson is an external change;
    // previously saved completions must not be discarded.
    await Level.updateOne({ _id: third.level._id }, {
      $set: { status: 'active', availability: 'PUBLISHED' },
    })
    await Lesson.updateOne({ _id: third.lesson._id }, { $set: { status: 'active' } })
    await Activity.updateOne({ _id: third.activity._id }, { $set: { status: 'active' } })
    const afterPublishing = await ProgressService.getForStudent(studentId, classId)
    expect(afterPublishing.levels.find((entry) => entry.levelId.equals(third.level._id))?.status).toBe('unlocked')
    expect(afterPublishing.levels.find((entry) => entry.levelId.equals(fourth.level._id))?.status).toBe('locked')
    expect((await StudentLessonFastService.next(studentId)).lessonId).toBe(third.lesson._id.toString())

    await submit(third.activity._id.toString(), 'published-third-' + grade)
    const afterThird = await ProgressService.getForStudent(studentId, classId)
    expect(afterThird.levels.find((entry) => entry.levelId.equals(third.level._id))?.status).toBe('completed')
    expect(afterThird.levels.find((entry) => entry.levelId.equals(fourth.level._id))?.status).toBe('unlocked')
    expect((await StudentLessonFastService.next(studentId)).lessonId).toBe(fourth.lesson._id.toString())
  },
)


it('opens the correct Class 2 practice only after the required published assessment passes', async () => {
  const {student, klass, first, second, third, authorization} = await fixture(2)
  const titles = ['Greetings and Manners', 'My Home', 'Toys and Play']
  const units = [first, second, third]
  // Isolated curriculum with real required assessments. No fabricated progress or unlocks.
  for (const [index, unit] of units.entries()) {
    await Level.updateOne({_id:unit.level.id}, {$set:{
      title:titles[index], status:'active', availability:'PUBLISHED',
      requiredLevelId:units[index-1]?.level._id ?? null,
    }})
    await Lesson.updateOne({_id:unit.lesson.id}, {$set:{status:'active'}})
    await Activity.updateOne({_id:unit.activity.id}, {$set:{status:'active'}})
  }
  const studentId = student.id
  const next = () => request(app).get('/api/students/me/next-lesson').set('Authorization',authorization).expect(200)
  const start = (name:string) => request(app).post('/api/spoken-v2-student/'+name+'/start')
    .set('Authorization',authorization).send({})
  const assess = (index:number, answer:string) => ProgressService.submitAttempt({
    studentId, activityId:units[index].activity.id, answer, startedAt:new Date(Date.now()-1500),
    hintsUsed:0, idempotencyKey:'grade-two-'+index+'-'+answer,
  })
  await ProgressService.getForStudent(studentId,klass.id)
  await start('home').expect(403)
  await start('toys').expect(403)
  await assess(0,'NO')
  await start('home').expect(403)
  for (const [index, unit] of units.entries()) {
    expect((await next()).body.data.lessonId).toBe(unit.lesson.id)
    if (index === 1) {
      expect((await start('home').expect(200)).body.data).toMatchObject({watched:false,cursor:0})
      await start('toys').expect(403)
    }
    if (index === 2) {
      await start('home').expect(403)
      const state = (await start('toys').expect(200)).body.data
      expect(state).toMatchObject({watched:false,cursor:0,sessionId:'spoken-v2-g02-l03-s01'})
      await request(app).post('/api/spoken-v2-student/toys/finish').set('Authorization',authorization)
        .send({attempt:state.attempt}).expect(409)
      await Level.updateOne({_id:unit.level.id},{$set:{availability:'UPCOMING'}})
      await start('toys').expect(403)
      await Level.updateOne({_id:unit.level.id},{$set:{availability:'PUBLISHED'}})
    }
    await assess(index,'YES')
    const saved = await ProgressService.getForStudent(studentId,klass.id)
    expect(saved.levels.find(row=>row.levelId.equals(unit.level._id))?.status).toBe('completed')
  }
  await start('toys').expect(403)
})

it('resumes the published Class 2 spoken lessons in order when no generic lesson records exist', async () => {
  const {student, klass, first, second, third, authorization} = await fixture(2)
  const units = [first, second, third]
  const titles = ['Greetings and Manners', 'My Home', 'Toys and Play']
  for (const [index, unit] of units.entries()) {
    await Level.updateOne({_id:unit.level.id}, {$set:{
      title:titles[index], status:'active', availability:'PUBLISHED',
      requiredLevelId:units[index-1]?.level._id ?? null,
    }})
  }
  await Lesson.deleteMany({levelId: {$in: units.map(unit => unit.level._id)}})
  await ProgressService.getForStudent(student.id, klass.id)

  const next = () => request(app).get('/api/students/me/next-lesson').set('Authorization',authorization)
  const start = (name:string) => request(app).post('/api/spoken-v2-student/'+name+'/start')
    .set('Authorization',authorization).send({})
  const actor = {role:'STUDENT',id:student.id,schoolId:student.schoolId.toString()}
  expect((await next().expect(200)).body.data).toMatchObject({
    grade:2, lessonId:null, studentRoute:'/student/greetings', complete:false,
  })
  await start('greetings').expect(200)
  await start('home').expect(403)
  await start('toys').expect(403)

  await reviewState(actor,'start')
  await Progress.updateOne({studentId:student.id}, {$set:{
    'greetingsReview.started':new Date(Date.now()-91_000),
  }})
  await reviewState(actor,'finish')
  for (const {id} of turns) {
    await checkReviewTurn(actor,id)
    await acknowledgeReview(actor,authorization,id,await reviewReceipt(actor,id,authorization))
  }

  expect((await next().expect(200)).body.data).toMatchObject({
    grade:2, lessonId:null, studentRoute:'/student/my-home', complete:false,
  })
  await start('toys').expect(403)
  const home = await homePractice.readState(actor,'start')
  await Progress.updateOne({studentId:student.id}, {$set:{
    'homePractice.started':new Date(Date.now()-81_000),
  }})
  await homePractice.readState(actor,'finish',home.attempt)
  while (true) {
    const state = await homePractice.readState(actor)
    if (!state.sessionId) break
    const ticket = await homePractice.receiptFor(actor,state.sessionId,authorization)
    await homePractice.acknowledge(actor,authorization,state.sessionId,ticket)
  }

  expect((await next().expect(200)).body.data).toMatchObject({
    grade:2, lessonId:null, studentRoute:'/student/toys-and-play', complete:false,
  })
  await start('toys').expect(200)
  expect((await Progress.findOne({studentId:student.id, classId:klass.id}))?.levels
    .filter(level => level.levelId.equals(first.level._id) || level.levelId.equals(second.level._id))
    .map(level => level.status)).toEqual(['completed','completed'])
})
