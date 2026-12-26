import { practiceRetry } from './class-two-retry'
import { createHash, randomUUID } from 'node:crypto'
import type { TeachingPrompt } from '../curriculum/spoken-v2/teaching-feedback'
import { CurriculumClass } from '../models/CurriculumClass'
import { Level } from '../models/Level'
import { Progress } from '../models/Progress'
import { School } from '../models/School'
import { Student } from '../models/Student'
import { ApiError } from '../utils/ApiError'
import { guidedTicket, verifyGuidedTicket } from './guided-classroom-access'
import { ProgressService } from './progress.service'

type Actor = { role: string; id: string; schoolId?: string }

// Only server-owned curriculum definitions can configure a release.
export function classTwoPractice(config: {
  number: 2 | 3; title: string; field: 'homePractice' | 'toysPractice' | 'homeReplay' | 'toysReplay'
  prefix: 'home' | 'toys'; prompts: TeachingPrompt[]
  accepted: boolean; duration: number | null; replayOnly?: boolean
}) {
  const {number, title, field, prefix, prompts, accepted, duration, replayOnly = false} = config
  async function scopeFor(actor?: Actor, allowCompleted = false) {
    if (!accepted || !duration || !Number.isFinite(duration) || duration <= 0) throw ApiError.forbidden()
    if (actor?.role !== 'STUDENT' || !actor.schoolId) throw ApiError.forbidden()
    const [grade, active, school] = await Promise.all([
      CurriculumClass.findOne({grade: 2, status: 'active'}).select('_id').lean(),
      Student.exists({_id: actor.id, schoolId: actor.schoolId, grade: 2, status: 'active'}),
      School.exists({_id: actor.schoolId, status: 'active'}),
    ])
    if (!grade || !active || !school) throw ApiError.forbidden()
    const levels = await Level.find({
      classId: grade._id, number: {$gte: 1, $lte: number}, status: 'active', availability: 'PUBLISHED',
    }).select('number title requiredLevelId').lean()
    const titles = ['greetings and manners', 'my home', title]
    const chain = levels.sort((a,b) => a.number - b.number)
    if (chain.length !== number || chain.some((level, index) =>
      level.number !== index + 1 ||
      level.title.trim().toLowerCase() !== (level.number === number ? title : titles[index]) ||
      (level.requiredLevelId && !chain[index - 1]?._id.equals(level.requiredLevelId))
    )) throw ApiError.forbidden()
    const current = chain[number - 1]
    const filter = {
      studentId: actor.id, classId: grade._id,
      levels: {$all: [
        ...chain.slice(0,-1).map(prerequisite => ({
          $elemMatch: {levelId: prerequisite._id, status: 'completed', completedAt: {$type: 'date'}},
        })),
        {$elemMatch: {levelId: current._id, status: {$in: replayOnly
          ? ['completed']
          : allowCompleted ? ['unlocked', 'in-progress', 'completed'] : ['unlocked', 'in-progress']}}},
      ]},
    }
    return {filter, levelId: current._id, durationMs: duration * 1000, classId: grade._id.toString()}
  }

  async function readState(actor?: Actor, action: 'read'|'start'|'finish' = 'read', attempt?: unknown) {
    const {filter, levelId, durationMs, classId} = await scopeFor(actor, replayOnly || action === 'read')
    if (action === 'start') {
      await Progress.updateOne({...filter, ...(replayOnly ? {} : {$or: [
        {[field + '.watched']: {$ne: true}}, {[field + '.levelId']: {$ne: levelId}},
      ]})}, {$set: {[field]: {levelId, started: new Date(), watched: false, cursor: 0, attempt: randomUUID()}}})
    }
    if (action === 'finish') {
      if (typeof attempt !== 'string') throw ApiError.forbidden()
      const result = await Progress.updateOne({...filter, [field + '.levelId']: levelId,
        [field + '.attempt']: attempt, [field + '.watched']: false,
        [field + '.started']: {$lte: new Date(Date.now() - durationMs)},
      }, {$set: {[field + '.watched']: true}})
      if (!result.modifiedCount) throw ApiError.conflict('Introduction incomplete')
    }
    const row = await Progress.findOne(filter).select(field + ' levels.levelId levels.status').lean()
    if (!row) throw ApiError.forbidden()
    const state = row[field]?.levelId?.equals(levelId) ? row[field] : undefined
    const cursor = state?.cursor ?? 0
    const levelStatus = row.levels.find(l => l.levelId.equals(levelId))?.status
    if(!replayOnly&&levelStatus==='completed'&&(!state?.watched||cursor!==prompts.length))throw ApiError.forbidden()
    // A final signed ACK may have committed the cursor just before a process
    // restart or DB error. Reconcile that exact server-owned evidence on read,
    // without replaying speech or granting XP or premature completion.
    if(!replayOnly&&state?.watched&&cursor===prompts.length&&levelStatus!=='completed'&&actor){
      const progress=await ProgressService.getForStudent(actor.id,classId)
      const levelProgress=progress.levels.find(item=>item.levelId.equals(levelId))
      if(levelProgress&&['unlocked','in-progress'].includes(levelProgress.status)){
        levelProgress.status='completed'
        levelProgress.completedAt ||= new Date()
        await ProgressService._unlockNextLevel(progress,classId,levelId.toString())
        await progress.save()
      }
    }
    return {cursor, watched: state?.watched === true, attempt: state?.attempt,
      sessionId: prompts[cursor]?.id ?? null}
  }

  async function checkTurn(actor: Actor | undefined, id: string) {
    const state = await readState(actor)
    if (!state.watched || !state.attempt || !id || state.sessionId !== id) throw ApiError.forbidden()
    return state
  }

  function receiptScope(id: string, authorization: string, attempt: string) {
    if (!authorization) throw ApiError.forbidden()
    return {id: prefix + ':' + createHash('sha256').update(authorization + attempt).digest('hex'),
      cursor: prompts.findIndex(p => p.id === id), step: {id}}
  }

  async function receiptFor(actor: Actor | undefined, id: string, authorization: string) {
    const state = await checkTurn(actor, id)
    return guidedTicket(receiptScope(id, authorization, state.attempt!), 'accepted')
  }

  async function acknowledge(actor: Actor | undefined, authorization: string, id: string, ticket: unknown) {
    if (!actor) throw ApiError.forbidden()
    const state = await readState(actor)
    if(!state.watched||!state.attempt)throw ApiError.forbidden()
    const receipt=receiptScope(id,authorization,state.attempt)
    verifyGuidedTicket(receipt,ticket,['accepted'])
    if(receipt.cursor>=0&&state.cursor===receipt.cursor+1&&state.cursor===prompts.length)return state
    if(state.sessionId!==id||state.cursor!==receipt.cursor)throw ApiError.forbidden()
    const {filter, levelId} = await scopeFor(actor, replayOnly)
    await Progress.updateOne({...filter, [field + '.levelId']: levelId,
      [field + '.watched']: true, [field + '.attempt']: state.attempt, [field + '.cursor']: state.cursor,
    }, {$inc: {[field + '.cursor']: 1}, $set:{[field+'.failedAttemptIds']:[]}})
    const updated=await readState(actor)
    if(updated.cursor!==state.cursor+1)throw ApiError.conflict('Reload practice')
    // A concurrent valid receipt has the same disposition; never replay a
    // completed or future turn. The atomic cursor remains the source of truth.
    return updated
  }
  async function retryPractice(actor:Actor|undefined,id:string,attemptId?:string){
    const state=await checkTurn(actor,id)
    if(prompts[state.cursor].independent || state.cursor>=prompts.length-1)throw ApiError.forbidden()
    const {filter,levelId}=await scopeFor(actor, replayOnly)
    return practiceRetry(field,{...filter,[field+'.levelId']:levelId,[field+'.attempt']:state.attempt},state.cursor,id,attemptId)
  }
  return {readState, checkTurn, receiptFor, acknowledge, retryPractice}
}
