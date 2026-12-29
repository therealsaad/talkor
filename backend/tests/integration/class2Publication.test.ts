import { homePrompts } from '../../src/curriculum/spoken-v2/my-home'
import { toyPrompts } from '../../src/curriculum/spoken-v2/toys-and-play'
import request from 'supertest'
import { createApp } from '../../src/app'
import { CurriculumClass } from '../../src/models/CurriculumClass'
import { Level } from '../../src/models/Level'
import { Lesson } from '../../src/models/Lesson'
import { Activity } from '../../src/models/Activity'
import { Student } from '../../src/models/Student'
import { School } from '../../src/models/School'
import { Progress } from '../../src/models/Progress'
import { class2Release } from '../../src/scripts/inspect-class2-release'
import { acknowledgeReview, reviewReceipt, reviewState, turns } from '../../src/services/greetings-review'
import { homePractice, toysPractice } from '../../src/services/my-home-practice'
import { VoiceWarmupService } from '../../src/services/voice-warmup.service'
import { pinLookup } from '../../src/utils/student-pin'
import { hashPassword } from '../../src/utils/password'
import { connectReplicaSetTestDatabase, clearTestDatabase, disconnectTestDatabase } from './dbTestUtils'

beforeAll(connectReplicaSetTestDatabase, 90000)
afterEach(async () => { jest.restoreAllMocks(); await clearTestDatabase() })
afterAll(disconnectTestDatabase, 60000)

// Only the disposable replica set receives these test inputs.
async function fixtureApprovals() {
  const { snapshot } = await class2Release(false)
  return Object.fromEntries(['CURRICULUM','MEDIA','ASSESSMENT','DEVICE','PUBLICATION']
    .map(key => ['TALKORA_CLASS2_' + key + '_APPROVED', snapshot]))
}

it('reports missing and draft classes, rejects stale approval and competing lessons without writes', async () => {
  expect((await class2Release(false)).classStatus).toBe('missing')
  await expect(class2Release(true, {})).rejects.toThrow('blocked')
  expect(await CurriculumClass.countDocuments()).toBe(0)
  const stale = await fixtureApprovals()
  const grade = await CurriculumClass.create({ grade: 2, name: 'Class 2', order: 2, status: 'draft' })
  await expect(class2Release(true, stale)).rejects.toThrow('blocked')
  const level = await Level.create({ classId: grade.id, title: 'Greetings and Manners', number: 1,
    place: 'Classroom', order: 1, status: 'draft', availability: 'UPCOMING' })
  const lesson = await Lesson.collection.insertOne({ levelId: level._id, status: 'active' })
  await Activity.collection.insertOne({ lessonId: lesson.insertedId, status: 'draft' })
  const report = await class2Release(false)
  expect(report.classStatus).toBe('draft')
  expect(report.rows[0]).toMatchObject({ lessons: { total: 1, active: 1 }, activities: { total: 1, active: 0 } })
  await expect(class2Release(true, await fixtureApprovals())).rejects.toThrow('blocked')
  await Lesson.updateOne({ _id: lesson.insertedId }, { $set: { status: 'draft' } })
  expect((await class2Release(false)).blockers).toEqual(['Existing required activities need assessment reconciliation for level 1'])
  await expect(class2Release(true, await fixtureApprovals())).rejects.toThrow('blocked')
  expect((await CurriculumClass.findById(grade.id))?.status).toBe('draft')
  expect(await Level.countDocuments()).toBe(1)
})

it('aborts activation if any planned level cannot be written', async () => {
  const grade = await CurriculumClass.create({ grade: 2, name: 'Class 2', order: 2, status: 'draft' })
  jest.spyOn(Level.prototype, 'save').mockRejectedValueOnce(new Error('interrupted release'))
  await expect(class2Release(true, await fixtureApprovals())).rejects.toThrow('interrupted release')
  expect((await CurriculumClass.findById(grade.id))?.status).toBe('draft')
  expect(await Level.countDocuments()).toBe(0)
})

it('publishes only the three spoken levels and resumes a new PIN through signed sequential progress', async () => {
  const app = createApp()
  jest.spyOn(VoiceWarmupService, 'schedule').mockImplementation(() => undefined)
  const other = await CurriculumClass.create({ grade: 4, name: 'Class 4', order: 4, status: 'draft' })
  const school = await School.create({ name: 'Test school', code: 'TESTC2', passwordHash: 'fixture' })
  const pin = '48291'
  const student = await Student.create({ schoolId: school.id, fullName: 'Test learner', grade: 2,
    rollNumber: '1', passwordHash: await hashPassword(pin), pinLookup: pinLookup(pin) })
  const actor = { role: 'STUDENT', id: student.id, schoolId: school.id }
  const login = async () => 'Bearer ' + (await request(app).post('/api/auth/student/pin-login').send({ pin }).expect(200)).body.data.token
  let auth = await login()
  const next = () => request(app).get('/api/students/me/next-lesson').set('Authorization', auth)
  const map = async () => (await request(app).get('/api/students/me/curriculum').set('Authorization', auth)
    .expect(200)).body.data.units.map((u: {status:string}) => u.status)
  const pending = (await next().expect(200)).body.data
  expect(pending).toMatchObject({grade:2,blocked:true,complete:false,lessonId:null,activityId:null,
    blockedMessage:'Published curriculum is not available for Class 2'})
  expect(pending.studentRoute).toBeUndefined()
  await class2Release(true, await fixtureApprovals())
  expect(await Level.countDocuments()).toBe(3)
  expect((await CurriculumClass.findById(other.id))?.status).toBe('draft')
  expect((await next().expect(200)).body.data.studentRoute).toBe('/student/greetings')
  expect(await map()).toEqual(['CURRENT','LOCKED','LOCKED'])
  await expect(homePractice.readState(actor)).rejects.toThrow()
  await expect(toysPractice.readState(actor)).rejects.toThrow()
  expect((await reviewState(actor, 'start')).watched).toBe(false)
  await expect(reviewState(actor, 'finish')).rejects.toThrow('Introduction incomplete')
  await Progress.updateOne({ studentId: student.id }, { $set: { 'greetingsReview.started': new Date(Date.now()-91000) } })
  expect((await reviewState(actor, 'finish')).watched).toBe(true)
  for (const [index, turn] of turns.entries()) {
    if (index === 1) {
      auth = await login()
      expect((await reviewState(actor)).cursor).toBe(1)
      await expect(homePractice.readState(actor)).rejects.toThrow()
    }
    await acknowledgeReview(actor, auth, turn.id, await reviewReceipt(actor, turn.id, auth))
  }
  expect(await map()).toEqual(['COMPLETED','CURRENT','LOCKED'])
  expect((await next().expect(200)).body.data.studentRoute).toBe('/student/my-home')
  await expect(toysPractice.readState(actor)).rejects.toThrow()
  for (const [practice, prompts, field] of [
    [homePractice, homePrompts, 'homePractice'], [toysPractice, toyPrompts, 'toysPractice'],
  ] as const) {
    const intro = await practice.readState(actor, 'start')
    expect(intro.watched).toBe(false)
    await expect(practice.readState(actor, 'finish', intro.attempt)).rejects.toThrow('Introduction incomplete')
    await Progress.updateOne({ studentId: student.id }, { $set: { [field + '.started']: new Date(Date.now()-81000) } })
    await practice.readState(actor, 'finish', intro.attempt)
    for (const prompt of prompts) {
      await practice.acknowledge(actor, auth, prompt.id, await practice.receiptFor(actor, prompt.id, auth))
    }
    if (field === 'homePractice') {
      expect(await map()).toEqual(['COMPLETED','COMPLETED','CURRENT'])
      expect((await next().expect(200)).body.data.studentRoute).toBe('/student/toys-and-play')
    }
  }
  expect(await map()).toEqual(['COMPLETED','COMPLETED','COMPLETED'])
  const saved = await Progress.findOne({ studentId: student.id }).lean()
  await class2Release(true, await fixtureApprovals())
  expect(await Progress.findOne({ studentId: student.id }).lean()).toEqual(saved)
  expect(await Level.countDocuments()).toBe(3)
}, 90000)
