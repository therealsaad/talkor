import {requestKGMicrophone} from '@/lib/kg-microphone'
import {watchVoiceActivity} from '@/lib/voice-activity'
import type {RevisionAudio} from './adaptive-revision-session'

/** Use the exact supplied media element; no recording during playback and no
 * object URL or raw audio retained beyond the currently active attempt. */
export async function playRevisionAudio(audio:HTMLAudioElement,reply:RevisionAudio,signal:AbortSignal){
 signal.throwIfAborted()
 if(!['audio/wav','audio/mpeg','audio/mp3','audio/x-wav'].includes(reply.contentType)||typeof reply.audioBase64!=='string'||!reply.audioBase64||reply.audioBase64.length>12*1024*1024)throw Error('Invalid teacher audio')
 const data=atob(reply.audioBase64),bytes=new Uint8Array(data.length)
 for(let i=0;i<data.length;i++)bytes[i]=data.charCodeAt(i)
 const url=URL.createObjectURL(new Blob([bytes],{type:reply.contentType}))
 try{
  await new Promise<void>((resolve,reject)=>{
   const clear=()=>{audio.removeEventListener('ended',ended);audio.removeEventListener('error',failed);signal.removeEventListener('abort',cancel);clearTimeout(timer)}
   const ended=()=>{clear();resolve()}
   const failed=()=>{clear();reject(Error('Teacher audio could not play'))}
   const cancel=()=>{clear();reject(signal.reason)}
   const timer=setTimeout(failed,30000)
   audio.addEventListener('ended',ended,{once:true});audio.addEventListener('error',failed,{once:true});signal.addEventListener('abort',cancel,{once:true})
   audio.src=url
   void audio.play().catch(failed)
  })
 }finally{audio.pause();audio.removeAttribute('src');audio.load();URL.revokeObjectURL(url)}
}
export async function captureRevisionAudio(signal:AbortSignal){
 const stream=await requestKGMicrophone(signal)
 let recorder:MediaRecorder|undefined
 try{
  signal.throwIfAborted()
  const mime=['audio/webm;codecs=opus','audio/webm','audio/ogg;codecs=opus','audio/mp4'].find(t=>MediaRecorder.isTypeSupported(t))
  recorder=mime?new MediaRecorder(stream,{mimeType:mime}):new MediaRecorder(stream)
  const active=recorder
  return await new Promise<{audio:Blob;durationMs:number}>((resolve,reject)=>{
   let settled=false,stopRequested=false,unwatch=()=>{},timer:ReturnType<typeof setTimeout>|undefined
   const chunks:Blob[]=[],started=performance.now()
   let total=0
   const cleanup=()=>{unwatch();clearTimeout(timer);signal.removeEventListener('abort',cancel);active.ondataavailable=null;active.onstop=null;active.onerror=null;stream.getTracks().forEach(t=>t.stop())}
   const fail=(error:unknown)=>{if(settled)return;settled=true;cleanup();if(active.state!=='inactive')active.stop();reject(error)}
   const cancel=()=>fail(signal.reason)
   const stop=()=>{if(settled||stopRequested)return;stopRequested=true;unwatch();clearTimeout(timer);if(active.state!=='inactive')active.stop();stream.getTracks().forEach(t=>t.stop());timer=setTimeout(()=>fail(Error('Recording did not finish')),1500)}
   signal.addEventListener('abort',cancel,{once:true})
   active.onerror=()=>fail(Error('Microphone unavailable'))
   active.ondataavailable=e=>{if(e.data.size&&!settled){total+=e.data.size;if(total>4*1024*1024)fail(Error('Recording too large'));else chunks.push(e.data)}}
   active.onstop=()=>{
    if(settled)return
    const durationMs=Math.min(12000,Math.round(performance.now()-started)),audio=new Blob(chunks,{type:active.mimeType||chunks[0]?.type||'audio/webm'})
    if(!audio.size||durationMs<250){fail(Error('Please try a little longer'));return}
    settled=true;cleanup();resolve({audio,durationMs})
   }
   try{
    active.start(150)
    unwatch=watchVoiceActivity(stream,stop,{silenceMs:1350,silenceAfterSpeechMs:950,quickSpeechMs:700,hesitationMs:450,minimumSpeechMs:250,noSpeechTimeoutMs:9000,resumeContext:true,sampleIntervalMs:50})
    timer=setTimeout(stop,11000)
   }catch(error){fail(error)}
  })
 }finally{stream.getTracks().forEach(t=>t.stop())}
}
