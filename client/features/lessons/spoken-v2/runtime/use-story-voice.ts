'use client'
import { useEffect,useRef,useState } from 'react'
import { apiClient,getStoredToken } from '@/lib/api-client'
import { watchVoiceActivity } from '@/lib/voice-activity'
import { createSilentUnlockWav } from '@/services/silent-audio-unlock'
import type { AppLocale } from '@/components/i18n/language-provider'

export type StoryVoicePhase='idle'|'loading'|'speaking'|'listening'|'thinking'|'feedback'|'retry'|'error'
type AudioReply={audioBase64:string;contentType:string;provider:string}
type Prompt=AudioReply&{text:string}
export type HelloPractice={lessonId:string;experienceId:string;practisedSessionIds:string[];nextSessionId:string|null}
export type StoryVoiceAudience='staff'|'student'
type Feedback=AudioReply&{message:string;heard:boolean;retry:boolean;language?:string;englishReturn?:string;practice?:HelloPractice}
const stopTracks=(stream:MediaStream|null)=>stream?.getTracks().forEach(t=>t.stop())
export function useStoryVoice(sessionId:string,locale:AppLocale,audience:StoryVoiceAudience='staff',onPractice?:(practice:HelloPractice)=>void,enabled=true){
 const endpoint=audience==='student'?'/spoken-v2-student':'/spoken-v2-staff-voice'
 const [phase,setPhase]=useState<StoryVoicePhase>('idle')
 const [message,setMessage]=useState('')
 const [messageKind,setMessageKind]=useState<'prompt'|'feedback'|null>(null)
 const [messageLocale,setMessageLocale]=useState<AppLocale>('en')
 const [englishReturn,setEnglishReturn]=useState('')
 const [available,setAvailable]=useState(false)
 const generation=useRef(0)
 const resources=useRef<{abort:AbortController|null;stream:MediaStream|null;recorder:MediaRecorder|null;watch:(()=>void)|null;timer:number|null;audio:HTMLAudioElement|null;url:string|null;cancelPlayback:(()=>void)|null}>({abort:null,stream:null,recorder:null,watch:null,timer:null,audio:null,url:null,cancelPlayback:null})
 const cleanup=()=>{
  generation.current++
  const r=resources.current
  r.abort?.abort();r.abort=null
  r.cancelPlayback?.();r.cancelPlayback=null
  r.watch?.();r.watch=null
  if(r.timer!==null)window.clearTimeout(r.timer);r.timer=null
  if(r.recorder){r.recorder.ondataavailable=null;r.recorder.onstop=null;r.recorder.onerror=null;if(r.recorder.state!=='inactive')r.recorder.stop();r.recorder=null}
  stopTracks(r.stream);r.stream=null
  r.audio?.pause();r.audio?.removeAttribute('src')
  if(r.url)URL.revokeObjectURL(r.url);r.url=null
 }
 useEffect(()=>{
  if(!enabled){cleanup();setAvailable(false);setPhase('idle');setMessage('');setMessageKind(null);setEnglishReturn('');return}
  let alive=true
  const abort=new AbortController()
  setAvailable(false);setPhase('idle');setMessage('');setMessageKind(null);setEnglishReturn('')
  void apiClient<{available:boolean}>(endpoint+'/availability',{signal:abort.signal}).then(r=>{if(alive)setAvailable(r.available===true)}).catch(()=>{})
  const halt=()=>{cleanup();setPhase('idle');setMessage('');setMessageKind(null);setEnglishReturn('')}
  const hidden=()=>{if(document.hidden)halt()}
  document.addEventListener('visibilitychange',hidden)
  window.addEventListener('talkora:auth-invalidated',halt)
  window.addEventListener('pagehide',halt)
  return ()=>{alive=false;abort.abort();cleanup();document.removeEventListener('visibilitychange',hidden);window.removeEventListener('talkora:auth-invalidated',halt);window.removeEventListener('pagehide',halt)}
 },[sessionId,locale,endpoint,enabled])
 const start=async(mode:'practice'|'listen'='practice')=>{
  if(!enabled||!available||document.hidden)return
  cleanup()
  const seq=generation.current,token=getStoredToken(),r=resources.current
  const current=()=>generation.current===seq&&!document.hidden&&!!token&&token===getStoredToken()
  if(!token)return
  const abort=new AbortController();r.abort=abort
  setPhase('loading');setMessage('');setMessageKind(null);setEnglishReturn('')
  const fail=()=>{if(current()){cleanup();setPhase('error')}}
  const play=async(reply:AudioReply,kind:'fixed'|'live'='live')=>{
   if(!current())throw Error('cancelled')
   if(!(kind==='fixed'?reply.provider==='priya-v7':['azure-neerja','azure'].includes(reply.provider))||!['audio/mpeg','audio/wav'].includes(reply.contentType)||!reply.audioBase64||reply.audioBase64.length>3*1024*1024)throw Error('invalid audio')
   const bytes=Uint8Array.from(atob(reply.audioBase64),c=>c.charCodeAt(0))
   const audio=r.audio!
   const url=URL.createObjectURL(new Blob([bytes],{type:reply.contentType}));r.url=url
   audio.src=url
   try{
    await new Promise<void>((resolve,reject)=>{
     let timeout:number
     const finish=(error?:Error)=>{window.clearTimeout(timeout);audio.onended=null;audio.onerror=null;r.cancelPlayback=null;error?reject(error):resolve()}
     r.cancelPlayback=()=>finish(Error('cancelled'))
     audio.onended=()=>finish()
     audio.onerror=()=>finish(Error('audio unavailable'))
     timeout=window.setTimeout(()=>finish(Error('audio timeout')),30000)
     void audio.play().catch(()=>finish(Error('playback blocked')))
    })
   }finally{if(r.url===url){URL.revokeObjectURL(url);r.url=null;audio.removeAttribute('src')}}
  }
  let attempts=0
  const listen=async()=>{
   if(!current())return
   const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false})
   if(!current()){stopTracks(stream);return}
   attempts+=1
   r.stream=stream
   const mime=['audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/mp4'].find(t=>MediaRecorder.isTypeSupported(t))
   const recorder=mime?new MediaRecorder(stream,{mimeType:mime}):new MediaRecorder(stream)
   r.recorder=recorder
   const chunks:Blob[]=[]
   const started=performance.now()
   let heard=false,stopping=false
   const stop=()=>{
    if(stopping)return
    stopping=true;r.watch?.();r.watch=null
    if(r.timer!==null)window.clearTimeout(r.timer);r.timer=null
    if(recorder.state!=='inactive')recorder.stop()
    stopTracks(stream);r.stream=null
   }
   recorder.ondataavailable=e=>{if(e.data.size&&current())chunks.push(e.data)}
   recorder.onerror=fail
   recorder.onstop=()=>{
    const durationMs=Math.round(performance.now()-started)
    r.recorder=null
    if(!current())return
    if(!heard||durationMs<250||!chunks.length){setPhase('retry');return}
    const audio=new Blob(chunks,{type:recorder.mimeType||chunks[0].type})
    if(!audio.size||audio.size>4*1024*1024){setPhase('retry');return}
    const form=new FormData();form.append('audio',audio,'preview-speech');form.append('durationMs',String(Math.min(durationMs,12000)));form.append('sessionId',sessionId);form.append('locale',locale)
    setPhase('thinking')
    void apiClient<Feedback>(endpoint+'/turn',{method:'POST',body:form,signal:abort.signal}).then(async reply=>{
     if(!current())return
     if(reply.practice)onPractice?.(reply.practice)
     setMessage(reply.message);setEnglishReturn(reply.englishReturn||'');setMessageLocale(reply.language==='mr-IN'?'mr':reply.language==='hi-IN'?'hi':'en');setMessageKind('feedback');setPhase('speaking');await play(reply)
     if(!current())return
     // One automatic supported retry after full teacher playback; no silent or unbounded recording.
     if(reply.retry&&reply.heard&&attempts<2){await listen();return}
     setPhase(reply.retry?'retry':'feedback')
    }).catch(fail)
   }
   recorder.start(150);setPhase('listening')
   r.watch=watchVoiceActivity(stream,()=>stop(),{silenceMs:1350,silenceAfterSpeechMs:950,quickSpeechMs:700,hesitationMs:450,minimumSpeechMs:250,noSpeechTimeoutMs:6500,sampleIntervalMs:50,resumeContext:true,onSpeech:()=>{heard=true}})
   r.timer=window.setTimeout(stop,10000)
  }
  try{
   if(mode==='practice'&&(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'))throw Error('mic unavailable')
   const audio=new Audio();r.audio=audio
   const url=URL.createObjectURL(createSilentUnlockWav());r.url=url;audio.src=url
   // A user gesture explicitly starts an adult test. Never listen during Julie playback.
   const unlock=audio.play().then(()=>{audio.pause()})
   const permission=mode==='practice'?navigator.mediaDevices.getUserMedia({audio:true,video:false}).then(stream=>stopTracks(stream)):Promise.resolve()
   await Promise.all([unlock,permission])
   if(!current())return
   URL.revokeObjectURL(url);r.url=null;audio.removeAttribute('src')
   const prompt=await apiClient<Prompt>(endpoint+'/prompt',{method:'POST',body:JSON.stringify({sessionId,locale}),signal:abort.signal})
   if(!current())return
   setMessage(prompt.text);setMessageLocale('en');setMessageKind('prompt');setPhase('speaking');await play(prompt,'fixed')
   if(current()){if(mode==='practice')await listen();else setPhase('idle')}
  }catch{fail()}
 }
 const stop=()=>{cleanup();setPhase('idle');setMessage('');setMessageKind(null);setEnglishReturn('')}
 return {phase,message,messageKind,messageLocale,englishReturn,available,start,stop}
}
