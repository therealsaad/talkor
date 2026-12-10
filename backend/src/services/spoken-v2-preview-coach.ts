import { helloPreviewPrompt,type PreviewLocale } from '../curriculum/spoken-v2/hello-preview'
import { env } from '../config/env'
import { HELLO_RELEASE } from './spoken-v2-release'
export async function spokenPreviewCoach(id:string,locale:PreviewLocale,retry:boolean,signal:AbortSignal,audience:'staff'|'published'='staff'):Promise<string|null>{
 const p=helloPreviewPrompt(id)
 const key=process.env.TALKORA_SERVICE_KEY||env.talkoraServiceKey
 if(!p||p.independent||process.env[audience==='published'?'TALKORA_SPOKEN_V2_QWEN_ENABLED':'TALKORA_SPOKEN_V2_STAFF_QWEN_ENABLED']!=='true'||key.length<32||signal.aborted)return null
 try{
  const response=await fetch('http://127.0.0.1:8002/v1/brain/respond',{method:'POST',redirect:'error',
   headers:{'Content-Type':'application/json','X-Talkora-Service-Key':key},
   signal:AbortSignal.any([signal,AbortSignal.timeout(5000)]),
   body:JSON.stringify({grade:1,levelId:'spoken-v2-g01-l01',studentMessage:audience==='published'?'Published speaking practice':'Staff rehearsal',spokenPreviewContext:{sessionId:id,locale,signal:retry?'needs_support':'english_attempt',audience,...(audience==='published'?{release:HELLO_RELEASE}:{})}})})
  if(!response.ok)return null
  const data=await response.json() as {message?:unknown;activityComplete?:unknown}
  if(data.activityComplete!==false||typeof data.message!=='string'||!data.message.trim()||data.message.length>240||/[<>\u0000-\u001f]/.test(data.message)||(data.message.match(/[?؟]/g)||[]).length>1)return null
  return data.message.trim()
 }catch{return null}
}
