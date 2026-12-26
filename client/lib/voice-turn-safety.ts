/** One final recognition deadline for every authorized streaming adapter.
 * A late websocket result never replaces the original REST recording.
 * Cancellation/unavailable results close the socket before returning. */
export type FinalRecognition<T>={finish():Promise<T|null>;cancel():void}
export const VOICE_FINAL_WAIT_MS=1800
export function boundedVoiceFinal<T>(capture:FinalRecognition<T>,budgetMs=VOICE_FINAL_WAIT_MS,signal?:AbortSignal):Promise<T|null>{
 return new Promise(resolve=>{
  let settled=false
  let timer:ReturnType<typeof setTimeout>|undefined
  const abort=()=>done(null,true)
  const done=(value:T|null,cancel:boolean)=>{
   if(settled)return
   settled=true
   if(timer!==undefined)clearTimeout(timer)
   signal?.removeEventListener('abort',abort)
   if(cancel){try{capture.cancel()}catch{/* REST owns the fallback */}}
   resolve(value)
  }
  if(signal?.aborted){abort();return}
  signal?.addEventListener('abort',abort,{once:true})
  timer=setTimeout(abort,Math.max(0,budgetMs))
  try{void capture.finish().then(value=>done(value,value===null),abort)}
  catch{abort()}
 })
}

/** Select one supported browser format. Safari can use MP4 without inventing
 * a webm MIME type. No microphone is opened here. */
export function supportedVoiceMime(isSupported:(type:string)=>boolean):string{
 return ['audio/webm;codecs=opus','audio/webm','audio/ogg;codecs=opus','audio/mp4'].find(isSupported)||''
}

/** A device unplug is not speech or a silent answer. Remove this listener
 * before deliberate track shutdown, and never reopen a disconnected device. */
export function monitorMicrophoneLoss(stream:Pick<MediaStream,'getAudioTracks'>,onLost:()=>void):()=>void{
 const tracks=stream.getAudioTracks()
 let active=true
 const cleanup=()=>{if(!active)return;active=false;tracks.forEach(track=>track.removeEventListener('ended',lost))}
 const lost=()=>{if(!active)return;cleanup();onLost()}
 tracks.forEach(track=>track.addEventListener('ended',lost))
 if(!tracks.length||tracks.every(track=>track.readyState==='ended'))queueMicrotask(lost)
 return cleanup
}

export function canReopenReviewMic(input:{enabled:boolean;attempts:number;heard:boolean;retry:boolean;advanced:boolean;visible:boolean;online:boolean}){
 return input.enabled&&input.attempts<3&&input.heard&&input.retry&&!input.advanced&&input.visible&&input.online
}
