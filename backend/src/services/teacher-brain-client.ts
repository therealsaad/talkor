import {env} from '../config/env'
export type TeacherBrainRequest={revision:string;stepId:string;prompt:string;utterance:string;locale:'en'|'hi'|'mr';mode:'conversation'|'accepted'|'encouragement'}
/** Shared transport only. Lesson adapters own scope, privacy and reply policy.
 * The current Python contract remains restricted to the approved Class 1 pilot.
 */
export async function requestTeacherBrain(payload:TeacherBrainRequest,signal:AbortSignal):Promise<unknown>{
 const key=process.env.TALKORA_SERVICE_KEY||env.talkoraServiceKey
 if(signal.aborted||key.length<32)return null
 try{
  const response=await fetch('http://127.0.0.1:8002/v1/brain/guided-conversation',{method:'POST',redirect:'error',
   headers:{'Content-Type':'application/json','X-Talkora-Service-Key':key},
   signal:AbortSignal.any([signal,AbortSignal.timeout(7500)]),body:JSON.stringify(payload)})
  if(!response.ok||signal.aborted)return null
  const body=await response.json()
  return signal.aborted?null:body
 }catch{return null}
}
