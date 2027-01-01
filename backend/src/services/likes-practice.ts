import { directionsId, directionsPrompts, directionsEnd } from '../curriculum/spoken-v2/directions'
import marketCards from '../curriculum/spoken-v2/market.json'
import marketFilm from '../curriculum/spoken-v2/market-intro.json'
import {marketId} from '../curriculum/spoken-v2/market'
import { randomUUID } from 'node:crypto'
import { Types } from 'mongoose'
import { likesId, likesPrompts } from '../curriculum/spoken-v2/likes'
import {retellingId,retellingPrompts} from '../curriculum/spoken-v2/retelling'
import storyFilm from '../curriculum/spoken-v2/retelling-intro.json'
import likesFilm from '../curriculum/spoken-v2/likes-intro.json'
import { CurriculumClass } from '../models/CurriculumClass'
import { Lesson } from '../models/Lesson'
import { Level } from '../models/Level'
import { School } from '../models/School'
import { Student } from '../models/Student'
import { Progress, type IProgress } from '../models/Progress'
import { ApiError } from '../utils/ApiError'
import { ProgressService } from './progress.service'
import { guidedTicket, verifyGuidedTicket } from './guided-classroom-access'

type Actor = { id:string; schoolId?:string; role:string } | undefined

/** The Class 4 Likes publication gate applies to the known spoken or legacy Level 1,
 * never every independent, already-published Class 4 syllabus. */
export function requiresClass4LikesRelease(grade:number,level:{number:number;title:string;curriculumVersion?:string}){
  return grade===4 && level.number===1 && (level.curriculumVersion==='class4-term1-v1' || level.title==='Likes and Dislikes')
}

// Spoken releases need their own registered player.
export function approvedClassFourActivity(settings:Record<string,unknown>|undefined){
  return settings?.studentPlayable===true && settings.reviewStatus==='approved' && !settings.spokenV2Release
}

function speakingRelease(gradeNumber:4|6, title:string, unitId:string, prompts:ReadonlyArray<{id:string;independent?:boolean}>, intro:typeof likesFilm, practice:'directionsPractice'|'marketPractice'|'likesPractice'|'retellingPractice', replay:'directionsReview'|'marketReview'|'likesReview'|'retellingReview') {
async function scope(actor:Actor):Promise<{
  teachingOnly:boolean; parallel:boolean; legacy:boolean; lessonId:Types.ObjectId
  duration:number; levelId:Types.ObjectId; classId:string; xpReward:number
  filter:{studentId:string; classId:Types.ObjectId; levels:{$elemMatch:{levelId:Types.ObjectId;status:{$in:string[]}}}}
}> {
  const duration = Number(intro.durationSeconds)
  if (actor?.role !== 'STUDENT' || !actor.schoolId ||
      !Types.ObjectId.isValid(actor.id) || !Types.ObjectId.isValid(actor.schoolId)) throw ApiError.forbidden()
  const [student,school,grade] = await Promise.all([
    Student.exists({_id:actor.id, schoolId:actor.schoolId, grade:gradeNumber, status:'active'}),
    School.exists({_id:actor.schoolId,status:'active'}),
    CurriculumClass.findOne({grade:gradeNumber,status:'active'}).select('_id').lean(),
  ])
  if (!student || !school || !grade) throw ApiError.forbidden()
  const market = unitId===marketId
  const directions = unitId===directionsId
  let prerequisite: {levelId: Types.ObjectId; lessonId: Types.ObjectId} | undefined
  if(directions){
    const prior: {levelId:Types.ObjectId;lessonId:Types.ObjectId;teachingOnly:boolean;filter:object}|null =
      await publishedRetellingForStudent(actor.id,actor.schoolId)
    if(!prior?.teachingOnly || !await Progress.exists({...prior.filter,
      'retellingPractice.lessonId':prior.lessonId,
      'retellingPractice.cursor':retellingPrompts.findIndex(p=>p.independent)})) throw ApiError.forbidden()
    prerequisite=prior
  }
  const level = await Level.findOne({classId:grade._id,number:market||directions?2:1,status:'active',availability:'PUBLISHED',
    requiredLevelId:prerequisite?.levelId??null}).select('_id title curriculumVersion').lean()
  if (!level) throw ApiError.forbidden()
  const releases = await Lesson.find({levelId:level._id,status:'active','settings.studentPlayable':true,
    'settings.reviewStatus':'approved',
    'settings.experienceId':unitId,'settings.spokenV2Release':unitId+'-r1'}).select('_id xpReward settings').limit(2).lean()
  if (releases.length !== 1) throw ApiError.forbidden()
  const delivery = releases[0].settings?.delivery
  const teachingOnly = gradeNumber===6 && delivery==='teaching-only-r1'
  const parallel = gradeNumber===4 && delivery==='parallel-r1' && level.curriculumVersion==='class4-term1-v1'
  if ((!parallel && level.title!==title) || (market && !parallel) ||
      (!teachingOnly && (!intro.accepted || !Number.isFinite(duration) || duration<=0))) throw ApiError.forbidden()
  if(directions && (!teachingOnly || level.curriculumVersion!=='class6-unpublished'))throw ApiError.forbidden()
  let accessLevel=prerequisite?.levelId??level._id
  if(market){
    const prior:{parallel:boolean;filter:object;lessonId:Types.ObjectId;levelId:Types.ObjectId}|null=await publishedLikesForStudent(actor.id,actor.schoolId)
    if(!prior?.parallel || !await Progress.exists({...prior.filter,'likesPractice.lessonId':prior.lessonId,
      'likesPractice.watched':true,'likesPractice.cursor':likesPrompts.length}))throw ApiError.forbidden()
    accessLevel=prior.levelId
  }
  const legacy = releases[0].settings?.legacyCurriculum===(gradeNumber===4?'class4-term1-v1':'class6-unpublished')
  const filter = {studentId:actor.id,classId:grade._id,
    ...(prerequisite?{'retellingPractice.lessonId':prerequisite.lessonId,'retellingPractice.cursor':retellingPrompts.findIndex(p=>p.independent)}:{}),
    levels:{$elemMatch:{levelId:accessLevel,status:{$in:legacy||parallel?['unlocked','in-progress','completed']:['unlocked','in-progress']}}}}
  return {
    teachingOnly,parallel,legacy,filter,lessonId:releases[0]._id,duration,levelId:level._id,
    classId:grade._id.toString(),xpReward:releases[0].xpReward,
  }
}

function completedUnit(progress:Pick<IProgress,'levels'|'directionsPractice'|'marketPractice'|'likesPractice'|'retellingPractice'>,release:{lessonId:Types.ObjectId;levelId:Types.ObjectId}){
  const saved=progress[practice]
  return !!saved?.lessonId.equals(release.lessonId) && saved.watched && saved.cursor===prompts.length &&
    progress.levels.some(item=>item.levelId.equals(release.levelId)&&item.status==='completed')
}

async function published(studentId:string, schoolId:string) {
  try {
    return await scope({id:studentId,schoolId,role:'STUDENT'})
  } catch(error) {
    if(error instanceof ApiError && error.code==='FORBIDDEN') return null
    throw error
  }
}

async function readState(actor:Actor, action:'read'|'start'|'finish'='read', attempt?:unknown) {
  const {filter,lessonId,levelId,duration,legacy,parallel,teachingOnly} = await scope(actor)
  if (action==='start' || action==='read' && !await Progress.exists({studentId:filter.studentId,classId:filter.classId})) {
    await ProgressService.getForStudent(filter.studentId,String(filter.classId))
  }
  // Keep the finished teaching checkpoint intact while replay advances independently.
  if (unitId===directionsId) {
    const done={...filter,'directionsPractice.lessonId':lessonId,'directionsPractice.cursor':directionsEnd}
    const saved=await Progress.findOne(done).select('directionsReview').lean()
    if(saved){
      const review=saved.directionsReview
      if(action==='finish')throw ApiError.forbidden()
      if(action==='start' && (!review?.lessonId.equals(lessonId)||review.cursor===directionsEnd)){
        await Progress.updateOne({...done,$or:[{'directionsReview.lessonId':{$ne:lessonId}},
          {'directionsReview.cursor':directionsEnd}]},{$set:{directionsReview:{
          lessonId,started:new Date(),attempt:randomUUID(),watched:false,cursor:0,failedAttemptIds:[],skippedSessionIds:[]}}})
        return readState(actor)
      }
      const state=practiceState(review,true)
      return {...state,teachingOnly:true,sessionId:review?.lessonId.equals(lessonId)&&state.cursor<directionsEnd?state.sessionId:null}
    }
  }
  // Completed levels use an independent checkpoint. Never reset the earned result.
  const completedFilter=parallel ? {...filter,[practice+'.lessonId']:lessonId,[practice+'.watched']:true,[practice+'.cursor']:prompts.length} : {...filter,levels:{$elemMatch:{levelId,status:'completed'}}}
  const completed=await Progress.findOne(completedFilter).select([practice,replay,'levels'].join(' ')).lean()
  // Legacy mastery stays earned. The new spoken lesson still requires its own film and signed turns.
  if(!teachingOnly && completed?.levels && (parallel || !legacy || completedUnit(completed,{lessonId,levelId}))){
    const original=completed[practice]
    if(!parallel && !completedUnit(completed,{lessonId,levelId}))throw ApiError.forbidden()
    let review=completed[replay]
    if(action==='start' && (!review?.lessonId.equals(lessonId)||review.cursor===prompts.length)){
      review={lessonId,watched:!parallel,started:new Date(),attempt:randomUUID(),cursor:0,failedAttemptIds:[],skippedSessionIds:[]}
      const saved=await Progress.updateOne({...completedFilter,[practice+'.lessonId']:lessonId,
        [practice+'.cursor']:prompts.length,[practice+'.watched']:true,
        [replay+'.attempt']:completed[replay]?.attempt??{$exists:false}},{$set:{[replay]:review}})
      if(!saved.modifiedCount)return readState(actor)
    }
    if(action==='finish'){
      if(!parallel)throw ApiError.conflict('Introduction already complete')
      if(typeof attempt!=='string')throw ApiError.forbidden()
      const result=await Progress.updateOne({...completedFilter,[replay+'.lessonId']:lessonId,
        [replay+'.attempt']:attempt,[replay+'.watched']:false,
        [replay+'.started']:{$lte:new Date(Date.now()-duration*1000)}},
      {$set:{[replay+'.watched']:true}})
      if(!result.modifiedCount)throw ApiError.conflict('Introduction incomplete')
      if(review?.attempt===attempt)review={...review,watched:true}
    }
    return practiceState(review?.lessonId.equals(lessonId)?review:original,true)
  }
  if (action==='start') {
    await Progress.updateOne({...filter,$or:[{[practice+'.lessonId']:{$ne:lessonId}},
      ...(teachingOnly?[]:[{[practice+'.watched']:false}])]},{$set:{[practice]:{lessonId,started:new Date(),
      watched:false,cursor:0,attempt:randomUUID(),failedAttemptIds:[],skippedSessionIds:[]}}})
  }
  if (action==='finish') {
    if (teachingOnly || typeof attempt!=='string') throw ApiError.forbidden()
    const result=await Progress.updateOne({...filter,[practice+'.lessonId']:lessonId,
      [practice+'.attempt']:attempt,[practice+'.watched']:false,
      [practice+'.started']:{$lte:new Date(Date.now()-duration*1000)}},
      {$set:{[practice+'.watched']:true}})
    if (!result.modifiedCount) throw ApiError.conflict('Introduction incomplete')
  }
  const row=await Progress.findOne(filter).select(practice).lean()
  if (!row) throw ApiError.forbidden()
  const state=row[practice]?.lessonId.equals(lessonId)?row[practice]:undefined
  const result=practiceState(state,parallel && state?.cursor===prompts.length)
  const end=teachingOnly && !!prompts[result.cursor]?.independent
  return {...result,teachingOnly,sessionId:end?null:result.sessionId}
}

function practiceState(state:IProgress['likesPractice'],complete:boolean){
  const cursor=state?.cursor??0
  const failedAttempts=state?.failedAttemptIds?.length??0
  const skippedSessionIds=state?.skippedSessionIds??[]
  return {
    cursor,complete,teachingOnly:false,
    watched:!!state?.watched,
    attempt:state?.attempt,
    sessionId:prompts[cursor]?.id??null,
    failedAttempts,
    skipAvailable:failedAttempts>=3&&!prompts[cursor]?.independent,
    skippedSessionIds,
  }
}

async function checkTurn(actor:Actor,id:string) {
  const state=await readState(actor)
  if ((!state.watched && !state.teachingOnly) || !state.attempt || !id || state.sessionId!==id) throw ApiError.forbidden()
  return {id:unitId+':'+state.attempt,cursor:state.cursor,step:{id},attempt:state.attempt,review:state.complete}
}

function turnScope(filter:Awaited<ReturnType<typeof scope>>['filter'],review:boolean,parallel:boolean){
  if(review && unitId===directionsId)return {target:{...filter,'directionsPractice.cursor':directionsEnd},field:replay}
  if(!review)return {target:filter,field:practice}
  if(parallel)return {target:{...filter,[practice+'.cursor']:prompts.length,[practice+'.watched']:true},field:replay}
  return {target:{...filter,levels:{$elemMatch:{levelId:filter.levels.$elemMatch.levelId,status:'completed'}}},field:replay}
}

async function recordUnsuccessfulAttempt(actor:Actor,id:string,attemptId:string) {
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(attemptId)) {
    throw ApiError.badRequest('Invalid microphone attempt identifier')
  }
  const turn=await checkTurn(actor,id)
  const {filter,lessonId,parallel}=await scope(actor)
  const {target,field}=turnScope(filter,turn.review,parallel)
  await Progress.updateOne({...target,[field+'.lessonId']:lessonId,
    [field+'.watched']:unitId!==directionsId,[field+'.attempt']:turn.attempt,
    [field+'.cursor']:turn.cursor,
    [field+'.failedAttemptIds.2']:{$exists:false},
    [field+'.failedAttemptIds']:{$ne:attemptId},
  },{$addToSet:{[field+'.failedAttemptIds']:attemptId}})
  return readState(actor)
}

async function skipUnmasteredPrompt(actor:Actor,id:string) {
  const state=await readState(actor)
  if(state.skippedSessionIds.includes(id))return state
  if(state.sessionId!==id||!state.skipAvailable) {
    throw ApiError.forbidden('Try this speaking word three times before skipping it')
  }
  const turn=await checkTurn(actor,id)
  const {filter,lessonId,parallel}=await scope(actor)
  const {target,field}=turnScope(filter,turn.review,parallel)
  const result=await Progress.updateOne({...target,[field+'.lessonId']:lessonId,
    [field+'.watched']:unitId!==directionsId,[field+'.attempt']:turn.attempt,
    [field+'.cursor']:turn.cursor,
    [field+'.failedAttemptIds.2']:{$exists:true},
    [field+'.skippedSessionIds']:{$ne:id},
  },{$inc:{[field+'.cursor']:1},
    $addToSet:{[field+'.skippedSessionIds']:id},
    $set:{[field+'.failedAttemptIds']:[]}})
  if(!result.modifiedCount) {
    const latest=await readState(actor)
    if(latest.skippedSessionIds.includes(id))return latest
    throw ApiError.conflict('The speaking word changed. Reload practice.')
  }
  return readState(actor)
}

// Save accepted speaking evidence only. Activity mastery, rewards and unlocks stay canonical.
const adapter = {
  readState, checkTurn, recordUnsuccessfulAttempt, skipUnmasteredPrompt,
  async receipt(actor:Actor,id:string) {
    return guidedTicket(await checkTurn(actor,id),'accepted')
  },
  async acknowledge(actor:Actor,_authorization:string,id:string,ticket:unknown) {
    if(!actor)throw ApiError.forbidden()
    const actorId=actor.id
    const turn=await checkTurn(actor,id)
    verifyGuidedTicket(turn,ticket,['accepted'])
    const {filter,lessonId,levelId,classId,xpReward,parallel,teachingOnly}=await scope(actor)
    const {target,field}=turnScope(filter,turn.review,parallel)
    const result=await Progress.updateOne({...target,[field+'.lessonId']:lessonId,
      [field+'.watched']:!teachingOnly,[field+'.attempt']:turn.attempt,[field+'.cursor']:turn.cursor},
      {$inc:{[field+'.cursor']:1},
        $set:{[field+'.failedAttemptIds']:[]}})
    if (!result.modifiedCount) throw ApiError.conflict('Reload practice')
    const updated=await readState(actor)
    if(!parallel && !teachingOnly && !turn.review && updated.cursor===prompts.length) {
      await ProgressService.completeSpeakingLevel(actorId,classId,levelId.toString(),xpReward)
    }
    return updated
  },
}
return {adapter,published,completedUnit}
}

export const {adapter: likesPractice, published: publishedLikesForStudent, completedUnit: hasCompletedLikes} =
  speakingRelease(4,'Likes and Dislikes',likesId,likesPrompts,likesFilm,'likesPractice','likesReview')
export const {adapter: retellingPractice, published: publishedRetellingForStudent, completedUnit: hasCompletedRetelling} =
  speakingRelease(6,'Story Retelling',retellingId,retellingPrompts,storyFilm,'retellingPractice','retellingReview')

export const {adapter:directionsPractice,published:publishedDirectionsForStudent}=speakingRelease(
  6,'Giving Directions',directionsId,directionsPrompts,{...storyFilm,accepted:false,durationSeconds:0},
  'directionsPractice','directionsReview')

export const {adapter:marketPractice,published:publishedMarketForStudent}=speakingRelease(4,'Market and Money',marketId,
  marketCards.map(c=>({id:c.id,independent:!c.model})),marketFilm,'marketPractice','marketReview')
