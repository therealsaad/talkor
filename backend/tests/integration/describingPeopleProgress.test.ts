/** Only disposable, synthetic Mongo data. Never connect to a hosted database. */
import mongoose from 'mongoose'
import { randomUUID } from 'node:crypto'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { School } from '../../src/models/School'
import { Student } from '../../src/models/Student'
import { CurriculumClass } from '../../src/models/CurriculumClass'
import { Level } from '../../src/models/Level'
import { Lesson } from '../../src/models/Lesson'
import { Progress } from '../../src/models/Progress'
import { describingPeoplePractice as practice, DESCRIBING_PEOPLE_RELEASE } from '../../src/services/describing-people-practice'
import { DESCRIBING_PEOPLE_DATA, DESCRIBING_PEOPLE_LEVEL_ID } from '../../src/curriculum/spoken-v2/describing-people'

const dbName = 'class5_receipts_' + randomUUID().replace(/-/g, '')
let memory: MongoMemoryServer | undefined
beforeAll(async () => {
  memory = await MongoMemoryServer.create({ binary: { version: process.env.MONGOMS_VERSION || '7.0.14' } })
  await mongoose.connect(memory.getUri(), { dbName, serverSelectionTimeoutMS: 15000 })
}, 90000)
afterAll(async () => {
  if (mongoose.connection.readyState === 1 && mongoose.connection.name === dbName) {
    await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  }
  await memory?.stop()
}, 90000)

it('binds receipts to learner, attempt and session; saves trusted rubric once; keeps replay isolated', async () => {
  const school = await School.create({ name: 'Class 5 Synthetic School', code: 'C5FIX', passwordHash: 'fixture', status: 'active' })
  const cls = await CurriculumClass.create({ grade: 5, name: 'Class 5', order: 5, status: 'active' })
  const level = await Level.create({ classId: cls._id, number: 1, unitNumber: 1, order: 1, title: 'Describing People', place: 'Campus', status: 'active', availability: 'PUBLISHED' })
  await Lesson.create({ levelId: level._id, order: 1, title: 'Describing People', status: 'active', settings: {
    experienceId: DESCRIBING_PEOPLE_LEVEL_ID, spokenV2Release: DESCRIBING_PEOPLE_RELEASE, studentPlayable: true,
  } })
  const first = await Student.create({ schoolId: school._id, grade: 5, fullName: 'Synthetic One', rollNumber: '1', passwordHash: 'fixture', status: 'active' })
  const second = await Student.create({ schoolId: school._id, grade: 5, fullName: 'Synthetic Two', rollNumber: '2', passwordHash: 'fixture', status: 'active' })
  const actor = { role: 'STUDENT', id: first._id.toString(), schoolId: school._id.toString() }
  const other = { ...actor, id: second._id.toString() }
  const rubric = { vocabulary: 3, grammar: 2, fluency: null, decisionSource: 'DETERMINISTIC_FALLBACK' }
  const sessions = DESCRIBING_PEOPLE_DATA.sessions
  expect((await practice.readState(actor, 'start')).cursor).toBe(0)
  await practice.readState(other, 'start')
  const ticket = await practice.receipt(actor, sessions[0].id, 'learning', rubric)
  await expect(practice.acknowledge(other, sessions[0].id, ticket)).rejects.toThrow()
  await expect(practice.acknowledge(actor, sessions[1].id, ticket)).rejects.toThrow()
  expect((await practice.acknowledge(actor, sessions[0].id, ticket)).cursor).toBe(1)
  expect((await practice.acknowledge(actor, sessions[0].id, ticket)).cursor).toBe(1)
  expect((await practice.readState(actor)).lastRubric).toMatchObject({ vocabulary: 3, grammar: 2, fluency: null })
  expect((await practice.readState(other)).cursor).toBe(0)
  for (const step of sessions.slice(1)) {
    const ack = await practice.receipt(actor, step.id, 'learning', rubric)
    await practice.acknowledge(actor, step.id, ack)
    if (step.order === sessions.length) expect((await practice.acknowledge(actor, step.id, ack)).cursor).toBe(sessions.length)
  }
  const before = await Progress.findOne({ studentId: actor.id, classId: cls._id }).lean()
  expect(before?.describingPeoplePractice?.cursor).toBe(sessions.length)
  expect((await practice.readState(actor, 'replay')).cursor).toBe(0)
  const reviewTicket = await practice.receipt(actor, sessions[0].id, 'replay', rubric)
  expect((await practice.acknowledge(actor, sessions[0].id, reviewTicket, 'replay')).cursor).toBe(1)
  const after = await Progress.findOne({ studentId: actor.id, classId: cls._id }).lean()
  expect(after?.xp).toBe(before?.xp)
  expect(after?.describingPeoplePractice?.cursor).toBe(sessions.length)
  expect(after?.describingPeopleReview?.cursor).toBe(1)
}, 60000)
