import { randomUUID } from 'node:crypto'
import { Types } from 'mongoose'
import { likesId, likesPrompts } from '../curriculum/spoken-v2/likes'
import intro from '../curriculum/spoken-v2/likes-intro.json'
import { CurriculumClass } from '../models/CurriculumClass'
import { Lesson } from '../models/Lesson'
import { Level } from '../models/Level'
import { School } from '../models/School'
import { Student } from '../models/Student'
import { Progress } from '../models/Progress'
import { ApiError } from '../utils/ApiError'
import { ProgressService } from './progress.service'
import { guidedTicket, verifyGuidedTicket } from './guided-classroom-access'

type Actor = { id:string; schoolId?:string; role:string } | undefined

async function scope(actor:Actor) {
  const duration = Number(intro.durationSeconds)
  if (!intro.accepted || !Number.isFinite(duration) || duration <= 0 ||
      actor?.role !== 'STUDENT' || !actor.schoolId ||
      !Types.ObjectId.isValid(actor.id) || !Types.ObjectId.isValid(actor.schoolId)) throw ApiError.forbidden()
  const [student,school,grade] = await Promise.all([
    Student.exists({_id:actor.id, schoolId:actor.schoolId, grade:4, status:'active'}),
    School.exists({_id:actor.schoolId,status:'active'}),
    CurriculumClass.findOne({grade:4,status:'active'}).select('_id').lean(),
  ])
  if (!student || !school || !grade) throw ApiError.forbidden()
  const level = await Level.findOne({classId:grade._id,number:1,status:'active',availability:'PUBLISHED',
    title:'Likes and Dislikes',requiredLevelId:null}).select('_id').lean()
  if (!level) throw ApiError.forbidden()
  const releases = await Lesson.find({levelId:level._id,status:'active','settings.studentPlayable':true,
    'settings.reviewStatus':'approved',
    'settings.experienceId':likesId,'settings.spokenV2Release':likesId+'-r1'}).select('_id xpReward').limit(2).lean()
  if (releases.length !== 1) throw ApiError.forbidden()
  const filter = {studentId:actor.id,classId:grade._id,
    levels:{$elemMatch:{levelId:level._id,status:{$in:['unlocked','in-progress']}}}}
  return {
    filter,lessonId:releases[0]._id,duration,levelId:level._id,
    classId:grade._id.toString(),xpReward:releases[0].xpReward,
  }
}

export async function publishedLikesForStudent(studentId:string, schoolId:string) {
  try {
    return await scope({id:studentId,schoolId,role:'STUDENT'})
  } catch(error) {
    if(error instanceof ApiError && error.code==='FORBIDDEN') return null
    throw error
  }
}

async function readState(actor:Actor, action:'read'|'start'|'finish'='read', attempt?:unknown) {
  const {filter,lessonId,duration} = await scope(actor)
  if (action==='start' || action==='read' && !await Progress.exists(filter)) {
    await ProgressService.getForStudent(filter.studentId,String(filter.classId))
  }
  if (action==='start') {
    await Progress.updateOne({...filter,$or:[{'likesPractice.lessonId':{$ne:lessonId}},
      {'likesPractice.watched':false}]},{$set:{likesPractice:{lessonId,started:new Date(),
      watched:false,cursor:0,attempt:randomUUID(),failedAttemptIds:[],skippedSessionIds:[]}}})
  }
  if (action==='finish') {
    if (typeof attempt!=='string') throw ApiError.forbidden()
    const result=await Progress.updateOne({...filter,'likesPractice.lessonId':lessonId,
      'likesPractice.attempt':attempt,'likesPractice.watched':false,
      'likesPractice.started':{$lte:new Date(Date.now()-duration*1000)}},
      {$set:{'likesPractice.watched':true}})
    if (!result.modifiedCount) throw ApiError.conflict('Introduction incomplete')
  }
  const row=await Progress.findOne(filter).select('likesPractice').lean()
  if (!row) throw ApiError.forbidden()
  const state=row.likesPractice?.lessonId.equals(lessonId)?row.likesPractice:undefined
  const cursor=state?.cursor??0
  const failedAttempts=state?.failedAttemptIds?.length??0
  const skippedSessionIds=state?.skippedSessionIds??[]
  return {
    cursor,
    watched:!!state?.watched,
    attempt:state?.attempt,
    sessionId:likesPrompts[cursor]?.id??null,
    failedAttempts,
    skipAvailable:failedAttempts>=3&&!likesPrompts[cursor]?.independent,
    skippedSessionIds,
  }
}

async function checkTurn(actor:Actor,id:string) {
  const state=await readState(actor)
  if (!state.watched || !state.attempt || !id || state.sessionId!==id) throw ApiError.forbidden()
  return {id:likesId+':'+state.attempt,cursor:state.cursor,step:{id},attempt:state.attempt}
}

async function recordUnsuccessfulAttempt(actor:Actor,id:string,attemptId:string) {
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(attemptId)) {
    throw ApiError.badRequest('Invalid microphone attempt identifier')
  }
  const turn=await checkTurn(actor,id)
  const {filter,lessonId}=await scope(actor)
  await Progress.updateOne({...filter,'likesPractice.lessonId':lessonId,
    'likesPractice.watched':true,'likesPractice.attempt':turn.attempt,
    'likesPractice.cursor':turn.cursor,
    'likesPractice.failedAttemptIds.2':{$exists:false},
    'likesPractice.failedAttemptIds':{$ne:attemptId},
  },{$addToSet:{'likesPractice.failedAttemptIds':attemptId}})
  return readState(actor)
}

async function skipUnmasteredPrompt(actor:Actor,id:string) {
  const state=await readState(actor)
  if(state.skippedSessionIds.includes(id))return state
  if(state.sessionId!==id||!state.skipAvailable) {
    throw ApiError.forbidden('Try this speaking word three times before skipping it')
  }
  const turn=await checkTurn(actor,id)
  const {filter,lessonId}=await scope(actor)
  const result=await Progress.updateOne({...filter,'likesPractice.lessonId':lessonId,
    'likesPractice.watched':true,'likesPractice.attempt':turn.attempt,
    'likesPractice.cursor':turn.cursor,
    'likesPractice.failedAttemptIds.2':{$exists:true},
    'likesPractice.skippedSessionIds':{$ne:id},
  },{$inc:{'likesPractice.cursor':1},
    $addToSet:{'likesPractice.skippedSessionIds':id},
    $set:{'likesPractice.failedAttemptIds':[]}})
  if(!result.modifiedCount) {
    const latest=await readState(actor)
    if(latest.skippedSessionIds.includes(id))return latest
    throw ApiError.conflict('The speaking word changed. Reload practice.')
  }
  return readState(actor)
}

// Save accepted speaking evidence only. Activity mastery, rewards and unlocks stay canonical.
export const likesPractice = {
  readState, checkTurn, recordUnsuccessfulAttempt, skipUnmasteredPrompt,
  async receipt(actor:Actor,id:string) {
    return guidedTicket(await checkTurn(actor,id),'accepted')
  },
  async acknowledge(actor:Actor,_authorization:string,id:string,ticket:unknown) {
    if(!actor)throw ApiError.forbidden()
    const actorId=actor.id
    const turn=await checkTurn(actor,id)
    verifyGuidedTicket(turn,ticket,['accepted'])
    const {filter,lessonId,levelId,classId,xpReward}=await scope(actor)
    const result=await Progress.updateOne({...filter,'likesPractice.lessonId':lessonId,
      'likesPractice.watched':true,'likesPractice.attempt':turn.attempt,'likesPractice.cursor':turn.cursor},
      {$inc:{'likesPractice.cursor':1},
        $set:{'likesPractice.failedAttemptIds':[]}})
    if (!result.modifiedCount) throw ApiError.conflict('Reload practice')
    const updated=await readState(actor)
    if(updated.cursor===likesPrompts.length) {
      await ProgressService.completeSpeakingLevel(actorId,classId,levelId.toString(),xpReward)
    }
    return updated
  },
}
