import {createHash,randomBytes} from 'node:crypto'
import {distributedRealtimeStateEnabled,storeScopedDistributedRealtimeState,consumeScopedDistributedRealtimeState} from './distributed-voice-admission'
export type RecognitionScope={activity:string;step:string;authorization:string;promptTicket:string}
export type Recognition={transcript:string;languageCode?:'en-IN'|'hi-IN'|'mr-IN'}
const binding=(s:RecognitionScope)=>createHash('sha256').update(JSON.stringify([s.activity,s.step,s.authorization,s.promptTicket])).digest('hex')
export function createRecognitionReceipts(clock=Date.now){
 const entries=new Map<string,{binding:string;result:Recognition;expires:number;timer:ReturnType<typeof setTimeout>}>()
 const remove=(key:string)=>{const e=entries.get(key);if(e)clearTimeout(e.timer);entries.delete(key)}
 return {
  issue(scope:RecognitionScope,result:Recognition){
   if(!scope.authorization||!scope.promptTicket||!result.transcript.trim()||result.transcript.length>500)return null
   for(const [key,e] of entries)if(e.expires<=clock()||e.binding===binding(scope))remove(key)
   if(entries.size>=256)return null
   const key=randomBytes(24).toString('hex'),timer=setTimeout(()=>remove(key),15000)
   timer.unref?.()
   entries.set(key,{binding:binding(scope),result:{transcript:result.transcript,languageCode:result.languageCode},expires:clock()+15000,timer})
   return key
  },
  consume(scope:RecognitionScope,key:unknown){
   if(typeof key!=='string'||! /^[a-f0-9]{48}$/.test(key))return null
   const e=entries.get(key)
   if(!e)return null
   if(e.expires<=clock()){remove(key);return null}
   if(e.binding!==binding(scope))return null
   remove(key);return e.result
  },
  clear(){for(const key of entries.keys())remove(key)}
 }
}
export const guidedRecognitionReceipts=createRecognitionReceipts()


/** Shared mode is opt-in; receipts are authenticated by their complete
 * activity/step/bearer/prompt binding and encrypted by the Redis state store. */
export async function issueGuidedRecognitionReceipt(scope:RecognitionScope,result:Recognition){
 if(!distributedRealtimeStateEnabled())return guidedRecognitionReceipts.issue(scope,result)
 if(!scope.authorization||!scope.promptTicket||!result.transcript.trim()||result.transcript.length>500)return null
 const key=randomBytes(24).toString('hex'),expires=Date.now()+15000
 await storeScopedDistributedRealtimeState('recognition',key,{
  binding:binding(scope),
  result:{transcript:result.transcript,languageCode:result.languageCode},
  expires,
 },15000,binding(scope))
 return key
}

export async function consumeGuidedRecognitionReceipt(scope:RecognitionScope,key:unknown):Promise<Recognition|null>{
 if(!distributedRealtimeStateEnabled())return guidedRecognitionReceipts.consume(scope,key)
 if(typeof key!=='string'||! /^[a-f0-9]{48}$/.test(key))return null
 try{
  const saved=await consumeScopedDistributedRealtimeState<{
   binding:string;result:Recognition;expires:number
  }>('recognition',key,binding(scope))
  if(!saved||saved.binding!==binding(scope)||saved.expires<=Date.now())return null
  if(!saved.result||typeof saved.result.transcript!=='string'||
    !saved.result.transcript.trim()||saved.result.transcript.length>500)return null
  return saved.result
 }catch{
  // Recognition audio is uploaded alongside every turn, so REST STT remains
  // the safe recovery path if Redis receipt state is temporarily unavailable.
  return null
 }
}
