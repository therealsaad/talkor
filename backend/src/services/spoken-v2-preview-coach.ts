import { brainOrigin } from '../config/voice-service-origins'
import { QwenProvider } from '../providers/ai/QwenProvider'
import type { PreviewLocale } from '../curriculum/spoken-v2/teaching-feedback'
import { spokenTeachingRegistry,buildTeachingCoachRequest } from '../curriculum/spoken-v2/teaching-registry'
import { env } from '../config/env'
export async function spokenPreviewCoach(id:string,locale:PreviewLocale,retry:boolean,signal:AbortSignal,audience:'staff'|'published'='staff',cue?:{question:string;choices:string[]}):Promise<string|null>{
 const session=spokenTeachingRegistry.getSession(id)
 const payload=session?buildTeachingCoachRequest(session,locale,retry,audience):null
 if(payload&&(session?.unit.levelId==='spoken-v2-g02-l01'||session?.unit.levelId==='spoken-v2-g02-l02'||session?.unit.levelId==='spoken-v2-g02-l03')&&cue&&process.env.C2_REVIEW_QWEN==='true'&&env.nodeEnv==='development'){
  try{
   return await QwenProvider.greetingsCue(cue.question,cue.choices,signal)
  }catch{return null}
 }
 const key=process.env.TALKORA_SERVICE_KEY||env.talkoraServiceKey
 if(!payload||process.env[audience==='published'?'TALKORA_SPOKEN_V2_QWEN_ENABLED':'TALKORA_SPOKEN_V2_STAFF_QWEN_ENABLED']!=='true'||key.length<32||signal.aborted)return null
 try{
  const response=await fetch(brainOrigin()+'/v1/brain/respond',{method:'POST',redirect:'error',
   headers:{'Content-Type':'application/json','X-Talkora-Service-Key':key},
   signal:AbortSignal.any([signal,AbortSignal.timeout(5000)]),
   body:JSON.stringify(payload)})
  if(!response.ok)return null
  const data=await response.json() as {message?:unknown;activityComplete?:unknown}
  if(data.activityComplete!==false||typeof data.message!=='string'||!data.message.trim()||data.message.length>240||/[<>\u0000-\u001f]/.test(data.message)||(data.message.match(/[?؟]/g)||[]).length>1)return null
  return data.message.trim()
 }catch{return null}
}
