import {guidedTicket,verifyGuidedTicket} from './guided-classroom-access'
import { createHash } from 'node:crypto'
import { env } from '../config/env'
import { Student } from '../models/Student'
import { Progress } from '../models/Progress'
import { CurriculumClass } from '../models/CurriculumClass'
import { ApiError } from '../utils/ApiError'
import sequence from '../curriculum/spoken-v2/greetings-turns.json'

export const turns = sequence.flatMap((s,index)=>s.turns.map((_,part)=>({
  index, part, id:s.id+(part?'-t'+part:'')
})))
type Actor = {role:string;id:string;schoolId?:string}
export async function reviewScope(actor?:Actor) {
  if(process.env.NODE_ENV!=='development'||env.mongodbUri!=='mongodb://127.0.0.1:27018/talkora_c2_visual_review'||
     actor?.role!=='STUDENT'||!actor.schoolId||actor.id!==process.env.C2_REVIEW_STUDENT_ID||
     actor.schoolId!==process.env.C2_REVIEW_SCHOOL_ID) throw ApiError.forbidden()
  const grade=await CurriculumClass.findOne({grade:2}).select('_id').lean()
  if(!grade||!await Student.exists({_id:actor.id,schoolId:actor.schoolId,status:'active',grade:2}))throw ApiError.forbidden()
  return {studentId:actor.id,classId:grade._id}
}

// Only a development rehearsal. Never add XP or publish a release from STT.
export async function reviewState(actor?:Actor,action:'read'|'start'|'finish'='read'){
  const scope=await reviewScope(actor)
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
  return {watched:p?.watched===true,cursor,turn:turns[cursor]??null}
}
export async function checkReviewTurn(actor:Actor|undefined,id:string){
  const state=await reviewState(actor)
  if(!state.watched||state.turn?.id!==id)throw ApiError.forbidden()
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
  const scope=await reviewScope(actor)
  const receipt=receiptScope(id,authorization)
  verifyGuidedTicket(receipt,ticket,['accepted'])
  const {cursor}=receipt
  await Progress.updateOne({...scope,'greetingsReview.watched':true,'greetingsReview.cursor':cursor},
    {$inc:{'greetingsReview.cursor':1}})
  const state=await reviewState(actor)
  if(state.cursor!==cursor+1)throw ApiError.conflict('Reload practice')
  return state
}
