import {env} from '../config/env'
import {buildTeacherTurnV2,unwrapTeacherReply} from './teacher-curriculum-adapters'
import {GUIDED_LEVEL} from '../curriculum/spoken-v2/guided-classroom'
export type TeacherBrainRequest={revision:string;stepId:string;prompt:string;utterance:string;locale:'en'|'hi'|'mr';mode:'conversation'|'accepted'|'encouragement'}
export function teacherContractVersion(){return process.env.TALKORA_TEACHER_CONTRACT_V2==='true'?'teacher-turn-v2':'guided-v1'}
/** Version selection is operator-controlled, never taken from browser input.
 * Do not retry through the older contract after a v2 rejection. The caller
 * can use its existing reviewed fallback instead of bypassing a boundary.
 */
export async function requestTeacherBrain(payload:TeacherBrainRequest,signal:AbortSignal,social=false):Promise<unknown>{
 const key=process.env.TALKORA_SERVICE_KEY||env.talkoraServiceKey
 if(signal.aborted||key.length<32)return null
 const v2=teacherContractVersion()==='teacher-turn-v2'
 const body=v2?buildTeacherTurnV2({lessonId:GUIDED_LEVEL,revision:payload.revision,stepId:payload.stepId,utterance:payload.utterance,locale:payload.locale,intent:social?'social':payload.mode}):payload
 if(!body)return null
 try{
  const endpoint=v2?'/v2/brain/teacher-turn':'/v1/brain/guided-conversation'
  const response=await fetch('http://127.0.0.1:8002'+endpoint,{method:'POST',redirect:'error',
   headers:{'Content-Type':'application/json','X-Talkora-Service-Key':key},
   signal:AbortSignal.any([signal,AbortSignal.timeout(7500)]),body:JSON.stringify(body)})
  if(!response.ok||signal.aborted)return null
  const result=await response.json()
  return signal.aborted?null:v2?unwrapTeacherReply(result):result
 }catch{return null}
}
