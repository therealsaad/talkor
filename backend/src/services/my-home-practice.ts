import { createHash, randomUUID } from 'node:crypto'
import { homePrompts } from '../curriculum/spoken-v2/my-home'
import { CurriculumClass } from '../models/CurriculumClass'
import { Level } from '../models/Level'
import { Progress } from '../models/Progress'
import { School } from '../models/School'
import { Student } from '../models/Student'
import { ApiError } from '../utils/ApiError'
import { guidedTicket, verifyGuidedTicket } from './guided-classroom-access'

type Actor = { role: string; id: string; schoolId?: string }

// Practice cannot publish a lesson, award mastery or unlock another level.
async function scopeFor(actor?: Actor) {
  if (actor?.role !== 'STUDENT' || !actor.schoolId) throw ApiError.forbidden()
  const [grade, active, school] = await Promise.all([
    CurriculumClass.findOne({grade: 2, status: 'active'}).select('_id').lean(),
    Student.exists({_id: actor.id, schoolId: actor.schoolId, grade: 2, status: 'active'}),
    School.exists({_id: actor.schoolId, status: 'active'}),
  ])
  if (!grade || !active || !school) throw ApiError.forbidden()
  const levels = await Level.find({
    classId: grade._id, number: {$in: [1, 2]}, status: 'active', availability: 'PUBLISHED',
  }).select('number title requiredLevelId').lean()
  const first = levels.find(level => level.number === 1)
  const home = levels.find(level => level.number === 2)
  if (!first || !home || home.title.trim().toLowerCase() !== 'my home' ||
      (home.requiredLevelId && !first._id.equals(home.requiredLevelId))) throw ApiError.forbidden()
  const filter = {
    studentId: actor.id, classId: grade._id,
    levels: {$all: [
      {$elemMatch: {levelId: first._id, status: 'completed', completedAt: {$type: 'date'}}},
      {$elemMatch: {levelId: home._id, status: {$in: ['unlocked', 'in-progress', 'completed']}}},
    ]},
  }
  return {filter, levelId: home._id}
}

export async function homeState(actor?: Actor, action: 'read'|'start'|'finish' = 'read', attempt?: unknown) {
  const {filter, levelId} = await scopeFor(actor)
  if (action === 'start') {
    await Progress.updateOne({...filter, $or: [
      {'homePractice.watched': {$ne: true}}, {'homePractice.levelId': {$ne: levelId}},
    ]}, {$set: {homePractice: {levelId, started: new Date(), watched: false, cursor: 0, attempt: randomUUID()}}})
  }
  if (action === 'finish') {
    if (typeof attempt !== 'string') throw ApiError.forbidden()
    const result = await Progress.updateOne({...filter, 'homePractice.levelId': levelId,
      'homePractice.attempt': attempt, 'homePractice.watched': false,
      'homePractice.started': {$lte: new Date(Date.now() - 80000)},
    }, {$set: {'homePractice.watched': true}})
    if (!result.modifiedCount) throw ApiError.conflict('Introduction incomplete')
  }
  const row = await Progress.findOne(filter).select('homePractice').lean()
  if (!row) throw ApiError.forbidden()
  const state = row.homePractice?.levelId?.equals(levelId) ? row.homePractice : undefined
  const cursor = state?.cursor ?? 0
  return {cursor, watched: state?.watched === true, attempt: state?.attempt,
    sessionId: homePrompts[cursor]?.id ?? null}
}

export async function checkHomeTurn(actor: Actor | undefined, id: string) {
  const state = await homeState(actor)
  if (!state.watched || !state.attempt || !id || state.sessionId !== id) throw ApiError.forbidden()
  return state
}

function receiptScope(id: string, authorization: string, attempt: string) {
  if (!authorization) throw ApiError.forbidden()
  return {id: 'home:' + createHash('sha256').update(authorization + attempt).digest('hex'),
    cursor: homePrompts.findIndex(p => p.id === id), step: {id}}
}

export async function homeReceipt(actor: Actor | undefined, id: string, authorization: string) {
  const state = await checkHomeTurn(actor, id)
  return guidedTicket(receiptScope(id, authorization, state.attempt!), 'accepted')
}

export async function acknowledgeHome(actor: Actor | undefined, authorization: string, id: string, ticket: unknown) {
  const state = await checkHomeTurn(actor, id)
  verifyGuidedTicket(receiptScope(id, authorization, state.attempt!), ticket, ['accepted'])
  const {filter, levelId} = await scopeFor(actor)
  const result = await Progress.updateOne({...filter, 'homePractice.levelId': levelId,
    'homePractice.watched': true, 'homePractice.attempt': state.attempt, 'homePractice.cursor': state.cursor,
  }, {$inc: {'homePractice.cursor': 1}})
  if (!result.modifiedCount) throw ApiError.conflict('Reload practice')
  return homeState(actor)
}
