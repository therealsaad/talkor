import {distributedHandoffsEnabled,issueHandoff,takeHandoff} from './runtime/ephemeral-handoffs'
import {createHash,randomBytes} from 'node:crypto'
import {env} from '../config/env'
import {AzureVoiceProvider} from '../providers/voice/AzureVoiceProvider'
import {ApiError} from '../utils/ApiError'
import {reviewProgressiveEnabled} from './review-voice-transport'
import type {RecognitionScope} from './guided-recognition-receipts'
type Reply={text:string;language:string;englishReturn?:string}
const scopeKey=(scope:RecognitionScope)=>createHash('sha256').update(JSON.stringify([scope.activity,scope.step,scope.authorization,scope.promptTicket])).digest('hex')
export function guidedProgressiveEnabled(){
 return !env.isProd&&process.env.TALKORA_GUIDED_PROGRESSIVE_ENABLED==='true'&&
 (process.env.AZURE_SPEECH_OUTPUT_FORMAT?.trim()||'audio-24khz-48kbitrate-mono-mp3')==='audio-24khz-48kbitrate-mono-mp3'
}
export function createProgressiveReplyStore(clock=Date.now){
 const entries=new Map<string,{binding:string;reply:Reply;expires:number;timer:ReturnType<typeof setTimeout>}>()
 const drop=(key:string)=>{const entry=entries.get(key);if(entry)clearTimeout(entry.timer);entries.delete(key)}
 return {
  issue(scope:RecognitionScope,reply:Reply){
   if(!scope.authorization||!scope.promptTicket||!reply.text.trim()||reply.text.length>1000||!['en-IN','hi-IN','mr-IN'].includes(reply.language)||(reply.englishReturn?.length||0)>500)return null
   const binding=scopeKey(scope)
   for(const [key,entry] of entries)if(entry.expires<=clock()||entry.binding===binding)drop(key)
   if(entries.size>=8)return null
   const key=randomBytes(24).toString('hex'),timer=setTimeout(()=>drop(key),15000);timer.unref?.()
   entries.set(key,{binding,reply:{text:reply.text,language:reply.language,englishReturn:reply.englishReturn},expires:clock()+15000,timer})
   return key
  },
  take(scope:RecognitionScope,key:unknown){
   if(typeof key!=='string'||! /^[a-f0-9]{48}$/.test(key))return null
   const entry=entries.get(key)
   if(!entry)return null
   if(entry.expires<=clock()){drop(key);return null}
   if(entry.binding!==scopeKey(scope))return null
   drop(key);return entry.reply
  },
  clear(){for(const key of entries.keys())drop(key)}
 }
}
const localReplies=createProgressiveReplyStore()
export const guidedProgressiveReplies={
 async issue(scope:RecognitionScope,reply:Reply){
  if(!distributedHandoffsEnabled())return localReplies.issue(scope,reply)
  if(!scope.authorization||!scope.promptTicket||!reply.text.trim()||reply.text.length>1000||!['en-IN','hi-IN','mr-IN'].includes(reply.language)||(reply.englishReturn?.length||0)>500)return null
  return issueHandoff('progressive-reply',scopeKey(scope),reply,15000,8)
 },
 async take(scope:RecognitionScope,key:unknown){
  if(!distributedHandoffsEnabled())return localReplies.take(scope,key)
  return takeHandoff<Reply>('progressive-reply',key,scopeKey(scope))
 },
 clear(){localReplies.clear()}
}
let active=0
export async function withGuidedProgressiveReply(scope:RecognitionScope,key:unknown,signal:AbortSignal,consume:(body:ReadableStream<Uint8Array>)=>Promise<void>,mode:'guided'|'review'='guided'){
 if(!(mode==='review'?reviewProgressiveEnabled():guidedProgressiveEnabled())||signal.aborted)throw ApiError.serviceUnavailable('Progressive teacher speech unavailable')
 if(active>=8)throw ApiError.rateLimited()
 const reply=await guidedProgressiveReplies.take(scope,key)
 if(!reply)throw ApiError.conflict('Teacher reply expired; resume the lesson')
 active++
 try{
  const stream=new AzureVoiceProvider().openSupportStream(reply.text,reply.language,signal,reply.englishReturn)
  await consume(stream.body)
 }finally{active--}
}
