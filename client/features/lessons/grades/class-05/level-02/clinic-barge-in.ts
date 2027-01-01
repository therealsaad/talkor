import { requestKGMicrophone } from '@/lib/kg-microphone'
import { watchVoiceActivity } from '@/lib/voice-activity'

/** Local-only interruption detection. Never records or uploads overlapping teacher
 * audio. On devices without permission or confirmed echo cancellation this feature
 * is unavailable, not simulated: the regular playback-to-listening flow remains.
 */
export function watchClinicBargeIn(signal:AbortSignal,onInterrupt:()=>void,onActive:(active:boolean)=>void):()=>void {
  const abort=new AbortController()
  let stream:MediaStream|undefined
  let unwatch:(()=>void)|undefined
  let closed=false
  const stop=()=>{
    if(closed)return
    closed=true
    abort.abort()
    signal.removeEventListener('abort',stop)
    unwatch?.()
    stream?.getTracks().forEach(track=>track.stop())
    onActive(false)
  }
  if(signal.aborted||typeof document==='undefined'||document.hidden)return stop
  signal.addEventListener('abort',stop,{once:true})
  void (async()=>{
    try{
      // No prompt during teacher speech or before a deliberate microphone grant.
      if(!navigator.permissions || (await navigator.permissions.query({name:'microphone' as PermissionName})).state!=='granted'||closed)return stop()
      stream=await requestKGMicrophone(abort.signal,3000)
      if(closed||signal.aborted||document.hidden){stream.getTracks().forEach(track=>track.stop());return stop()}
      if(!stream.getAudioTracks().some(track=>track.getSettings().echoCancellation===true))return stop()
      // Conservative confirmation reduces loudspeaker echo false triggers.
      // Detection pauses playback; a fresh recorder opens only after it stops.
      onActive(true)
      unwatch=watchVoiceActivity(stream,()=>stop(),{
        speechThreshold:0.065,confirmationFrames:5,minimumSpeechMs:250,sampleIntervalMs:50,
        noSpeechTimeoutMs:60000,resumeContext:true,onUnavailable:stop,
        onSpeech:()=>{
          if(closed||signal.aborted||document.hidden)return stop()
          stop()
          onInterrupt()
        }
      })
      if(closed)unwatch()
    }catch{stop()}
  })()
  return stop
}
