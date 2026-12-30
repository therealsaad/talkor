import {distributedHandoffsEnabled,issueHandoff,takeHandoff} from './runtime/ephemeral-handoffs'
import {createHash,randomBytes} from 'node:crypto'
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
const localReceipts=createRecognitionReceipts()
export const guidedRecognitionReceipts={
 async issue(scope:RecognitionScope,result:Recognition){
  if(!distributedHandoffsEnabled())return localReceipts.issue(scope,result)
  if(!scope.authorization||!scope.promptTicket||!result.transcript.trim()||result.transcript.length>500)return null
  return issueHandoff('recognition-receipt',binding(scope),result,15000,256)
 },
 async consume(scope:RecognitionScope,key:unknown){
  if(!distributedHandoffsEnabled())return localReceipts.consume(scope,key)
  return takeHandoff<Recognition>('recognition-receipt',key,binding(scope))
 },
 clear(){localReceipts.clear()}
}
