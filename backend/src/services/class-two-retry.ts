import { Progress } from '../models/Progress'
import { ApiError } from '../utils/ApiError'

// Only the speech handler can add evidence. Skip never issues an accepted ticket.
export async function practiceRetry(field:'greetingsReview'|'homePractice'|'toysPractice'|'greetingsReplay'|'homeReplay'|'toysReplay',
  scope:Record<string,unknown>, cursor:number, id:string, attemptId?:string) {
  const failures=field+'.failedAttemptIds'
  const filter={...scope,[field+'.cursor']:cursor,[field+'.watched']:true}
  if(attemptId!==undefined){
    if(!/^[a-f0-9-]{36}$/i.test(attemptId))return 0
    await Progress.updateOne({...filter,[failures+'.2']:{$exists:false}},
      {$addToSet:{[failures]:attemptId}})
    const row=await Progress.findOne(filter).select(field).lean()
    return row?.[field]?.failedAttemptIds?.length??0
  }
  const result=await Progress.updateOne({...filter,[failures+'.2']:{$exists:true}},
    {$inc:{[field+'.cursor']:1},$set:{[failures]:[]},$addToSet:{[field+'.skippedSessionIds']:id}})
  if(!result.modifiedCount)throw ApiError.conflict('Retry this practice prompt')
  return 0
}
