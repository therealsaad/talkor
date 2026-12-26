import { practiceRetry } from './class-two-retry'
import {guidedTicket,verifyGuidedTicket} from './guided-classroom-access'
import { createHash, randomUUID } from 'node:crypto'
import { env } from '../config/env'
import { School } from '../models/School'
import { Level } from '../models/Level'
import { Student } from '../models/Student'
import { Progress } from '../models/Progress'
import { CurriculumClass } from '../models/CurriculumClass'
import { ApiError } from '../utils/ApiError'
import { ProgressService } from './progress.service'
import sequence from '../curriculum/spoken-v2/greetings-turns.json'

export const turns = sequence.flatMap((s,index)=>s.turns.map((_,part)=>({
  index, part, id:s.id+(part?'-t'+part:'')
})))
type Actor = {role:string;id:string;schoolId?:string}
const acceptanceUri = 'mongodb://127.0.0.1:27018/talkora_c2_home_acceptance'
const visualReviewUri = 'mongodb://127.0.0.1:27018/talkora_c2_visual_review'

export function isGreetingsFixture(studentId: string, schoolId: string, grade: number) {
  return process.env.NODE_ENV === 'development' && grade === 2 &&
    (env.mongodbUri === acceptanceUri || env.mongodbUri === visualReviewUri) &&
    studentId === process.env.C2_REVIEW_STUDENT_ID && schoolId === process.env.C2_REVIEW_SCHOOL_ID
}

export async function reviewScope(actor?:Actor, replay = false) {
  if (actor?.role !== 'STUDENT' || !actor.schoolId) throw ApiError.forbidden()
  if (env.mongodbUri === visualReviewUri) {
    if (replay) throw ApiError.forbidden()
    if (!isGreetingsFixture(actor.id, actor.schoolId, 2)) throw ApiError.forbidden()
    const grade=await CurriculumClass.findOne({grade:2}).select('_id').lean()
    if(!grade||!await Student.exists({_id:actor.id,schoolId:actor.schoolId,status:'active',grade:2}))throw ApiError.forbidden()
    return {studentId:actor.id,classId:grade._id,levelId:null}
  }
  const grade=await CurriculumClass.findOne({grade:2,status:'active'}).select('_id').lean()
  if(!grade)throw ApiError.forbidden()
  const [student,school,level]=await Promise.all([
    Student.exists({_id:actor.id,schoolId:actor.schoolId,status:'active',grade:2}),
    School.exists({_id:actor.schoolId,status:'active'}),
    Level.findOne({classId:grade._id,number:1,title:'Greetings and Manners',status:'active',
      availability:'PUBLISHED',requiredLevelId:null}).select('_id').lean(),
  ])
  if(!student||!school||!level)throw ApiError.forbidden()
  const progress=replay
    ? await Progress.findOne({studentId:actor.id,classId:grade._id}).select('levels').lean()
    : await ProgressService.getForStudent(actor.id,grade._id.toString())
  if(!progress)throw ApiError.forbidden()
  const levelProgress=progress.levels.find(item=>item.levelId.equals(level._id))
  if(!levelProgress||levelProgress.status==='locked'||(replay&&levelProgress.status!=='completed'))throw ApiError.forbidden()
  return {studentId:actor.id,classId:grade._id,levelId:level._id}
}

// Server-owned Class 2 Level 1 resume. STT never adds XP or publishes a release.
export async function reviewState(actor?:Actor,action:'read'|'start'|'finish'='read',replay=false,attempt?:unknown){
  const field = replay ? 'greetingsReplay' : 'greetingsReview'
  const {levelId,...scope}=await reviewScope(actor,replay)
  if(action==='start'){
    await Progress.updateOne(scope,{$setOnInsert:scope},{upsert:true})
    await Progress.updateOne({...scope,...(replay?{}:{[field+'.watched']:{$ne:true}})},
      {$set:{[field]:{started:new Date(),cursor:0,watched:false,...(replay?{attempt:randomUUID()}:{})}}})
  }
  if(action==='finish'){
    if(replay&&typeof attempt!=='string')throw ApiError.forbidden()
    await Progress.updateOne({...scope,[field+'.started']:{$lte:new Date(Date.now()-90000)},
      ...(replay?{[field+'.attempt']:attempt}:{})},{$set:{[field+'.watched']:true}})
  }
  const p=(await Progress.findOne(scope).select(field).lean())?.[field]
  if(action==='finish'&&!p?.watched)throw ApiError.conflict('Introduction incomplete')
  const cursor=p?.cursor??0
  // Restore a completed journey if the final signed cursor was stored but
  // the subsequent level completion write was interrupted.
  if(!replay&&p?.watched&&cursor===turns.length&&levelId){
    const progress=await ProgressService.getForStudent(scope.studentId,scope.classId.toString())
    const levelProgress=progress.levels.find(item=>item.levelId.equals(levelId))
    if(levelProgress&&['unlocked','in-progress'].includes(levelProgress.status)){
      levelProgress.status='completed'
      levelProgress.completedAt ||= new Date()
      await ProgressService._unlockNextLevel(progress,scope.classId.toString(),levelId.toString())
      await progress.save()
    }
  }
  const savedAttempt=p&&'attempt' in p?p.attempt:undefined
  return {watched:p?.watched===true,cursor,turn:turns[cursor]??null,replay,...(replay&&savedAttempt?{attempt:savedAttempt}:{})}
}
export async function checkReviewTurn(actor:Actor|undefined,id:string,replay=false){
  const state=await reviewState(actor,'read',replay)
  if(!state.watched||state.turn?.id!==id)throw ApiError.forbidden()
  return state
}
export async function retryGreeting(actor:Actor|undefined,id:string,attemptId?:string,replay=false){
  const state=await checkReviewTurn(actor,id,replay)
  const cursor=turns.findIndex(turn=>turn.id===id)
  if(cursor<0||cursor===turns.length-1||sequence[turns[cursor].index].independent)throw ApiError.forbidden()
  const {studentId,classId}=await reviewScope(actor,replay)
  const field=replay?'greetingsReplay':'greetingsReview'
  if(replay&&!state.attempt)throw ApiError.forbidden()
  return practiceRetry(field,{studentId,classId,...(replay?{[field+'.attempt']:state.attempt}:{})},cursor,id,attemptId)
}
function receiptScope(id:string,authorization:string,replay=false,attempt?:string){
  const cursor=turns.findIndex(t=>t.id===id)
  if(cursor<0||!authorization||(replay&&!attempt))throw ApiError.forbidden()
  return {id:(replay?'greetings-replay:':'greetings-review:')+createHash('sha256').update(authorization+(attempt??'')).digest('hex'),cursor,step:{id}}
}
export async function reviewReceipt(actor:Actor|undefined,id:string,authorization:string,replay=false){
  const state=replay?await reviewState(actor,'read',true):undefined
  if(replay&&(!state?.watched||state.turn?.id!==id))throw ApiError.forbidden()
  return guidedTicket(receiptScope(id,authorization,replay,state?.attempt),'accepted')
}
export async function acknowledgeReview(actor:Actor|undefined,authorization:string,id:string,ticket:unknown,replay=false){
  const {studentId,classId}=await reviewScope(actor,replay)
  const scope={studentId,classId}
  const field=replay?'greetingsReplay':'greetingsReview'
  const stateBefore=replay?await reviewState(actor,'read',true):undefined
  if(replay&&(!stateBefore?.watched||stateBefore.turn?.id!==id))throw ApiError.forbidden()
  const receipt=receiptScope(id,authorization,replay,stateBefore?.attempt)
  verifyGuidedTicket(receipt,ticket,['accepted'])
  const {cursor}=receipt
  await Progress.updateOne({...scope,[field+'.watched']:true,[field+'.cursor']:cursor,
    ...(replay?{[field+'.attempt']:stateBefore?.attempt}:{})},
    {$inc:{[field+'.cursor']:1},$set:{[field+'.failedAttemptIds']:[]}})
  const state=await reviewState(actor,'read',replay)
  if(state.cursor!==cursor+1)throw ApiError.conflict('Reload practice')
  return state
}
