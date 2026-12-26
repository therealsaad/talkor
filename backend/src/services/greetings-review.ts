import { practiceRetry } from './class-two-retry'
import {guidedTicket,verifyGuidedTicket} from './guided-classroom-access'
import { createHash } from 'node:crypto'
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

export async function reviewScope(actor?:Actor) {
  if (actor?.role !== 'STUDENT' || !actor.schoolId) throw ApiError.forbidden()
  if (env.mongodbUri === visualReviewUri) {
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
  const progress=await ProgressService.getForStudent(actor.id,grade._id.toString())
  const levelProgress=progress.levels.find(item=>item.levelId.equals(level._id))
  if(!levelProgress||levelProgress.status==='locked')throw ApiError.forbidden()
  return {studentId:actor.id,classId:grade._id,levelId:level._id}
}

// Server-owned Class 2 Level 1 resume. STT never adds XP or publishes a release.
export async function reviewState(actor?:Actor,action:'read'|'start'|'finish'='read'){
  const {levelId,...scope}=await reviewScope(actor)
  if(action==='start'){
    await Progress.updateOne(scope,{$setOnInsert:scope},{upsert:true})
    await Progress.updateOne({...scope,'greetingsReview.watched':{$ne:true}},
      {$set:{greetingsReview:{started:new Date(),cursor:0,watched:false}}})
  }
  if(action==='finish')await Progress.updateOne({...scope,'greetingsReview.started':{$lte:new Date(Date.now()-90000)}},
    {$set:{'greetingsReview.watched':true}})
  const p=(await Progress.findOne(scope).select('greetingsReview').lean())?.greetingsReview
  if(action==='finish'&&!p?.watched)throw ApiError.conflict('Introduction incomplete')
  const cursor=p?.cursor??0
  // Restore a completed journey if the final signed cursor was stored but
  // the subsequent level completion write was interrupted.
  if(p?.watched&&cursor===turns.length&&levelId){
    const progress=await ProgressService.getForStudent(scope.studentId,scope.classId.toString())
    const levelProgress=progress.levels.find(item=>item.levelId.equals(levelId))
    if(levelProgress&&['unlocked','in-progress'].includes(levelProgress.status)){
      levelProgress.status='completed'
      levelProgress.completedAt ||= new Date()
      await ProgressService._unlockNextLevel(progress,scope.classId.toString(),levelId.toString())
      await progress.save()
    }
  }
  return {watched:p?.watched===true,cursor,turn:turns[cursor]??null}
}
export async function checkReviewTurn(actor:Actor|undefined,id:string){
  const state=await reviewState(actor)
  if(!state.watched||state.turn?.id!==id)throw ApiError.forbidden()
}
export async function retryGreeting(actor:Actor|undefined,id:string,attemptId?:string){
  await checkReviewTurn(actor,id)
  const cursor=turns.findIndex(turn=>turn.id===id)
  if(cursor<0||cursor===turns.length-1||sequence[turns[cursor].index].independent)throw ApiError.forbidden()
  const {studentId,classId}=await reviewScope(actor)
  return practiceRetry('greetingsReview',{studentId,classId},cursor,id,attemptId)
}
function receiptScope(id:string,authorization:string){
  const cursor=turns.findIndex(t=>t.id===id)
  if(cursor<0||!authorization)throw ApiError.forbidden()
  return {id:'greetings-review:'+createHash('sha256').update(authorization).digest('hex'),cursor,step:{id}}
}
export function reviewReceipt(id:string,authorization:string){
  return guidedTicket(receiptScope(id,authorization),'accepted')
}
export async function acknowledgeReview(actor:Actor|undefined,authorization:string,id:string,ticket:unknown){
  const {studentId,classId}=await reviewScope(actor)
  const scope={studentId,classId}
  const receipt=receiptScope(id,authorization)
  verifyGuidedTicket(receipt,ticket,['accepted'])
  const {cursor}=receipt
  await Progress.updateOne({...scope,'greetingsReview.watched':true,'greetingsReview.cursor':cursor},
    {$inc:{'greetingsReview.cursor':1},$set:{'greetingsReview.failedAttemptIds':[]}})
  const state=await reviewState(actor)
  if(state.cursor!==cursor+1)throw ApiError.conflict('Reload practice')
  return state
}
