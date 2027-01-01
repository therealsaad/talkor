'use client'
import { useEffect,useRef,useState } from 'react'
import { ApiError,apiClient,getStoredToken,getApiUrl,handleUnauthorizedResponse } from '@/lib/api-client'
import {playSupportStream,supportsSupportStream} from '@/services/progressive-support-audio'
import {startAcousticMonitor} from '@/lib/acoustic-barge-in'
import {beginGuidedRealtimeStt,beginReviewRealtimeStt} from '@/services/realtime-stt'
import {finishGuidedRecognition} from './guided-recognition-deadline'
import {boundedVoiceFinal,supportedVoiceMime,monitorMicrophoneLoss,canReopenReviewMic} from '@/lib/voice-turn-safety'
import { watchVoiceActivity } from '@/lib/voice-activity'
import { requestKGMicrophone } from '@/lib/kg-microphone'
import { isTelemetryRequested,lessonTurnTelemetry } from '@/lib/lesson-turn-telemetry'
import { createGuidedInterruptionTiming } from './guided-interruption-timing'
import {makePending,recoverPending,RECOVERY_TTL_MS,type PendingFeedback} from './pending-feedback'
import { createSilentUnlockWav } from '@/services/silent-audio-unlock'
import type { AppLocale } from '@/components/i18n/language-provider'

export type StoryVoicePhase='idle'|'loading'|'speaking'|'listening'|'thinking'|'feedback'|'retry'|'error'
type AudioReply={audioBase64:string;contentType:string;provider:string}
type Prompt=AudioReply&{text:string;ticket?:string;listenAfter?:boolean;support?:AudioReply&{text:string;language:'hi-IN'|'mr-IN'}}
export type GuidedClassroomState={revision:string;cursor:number;total:number;practisedSessionIds:string[];step:{id:string;sessionId:string;text:string;kind:string;cue:string|null;gesture:string;listenAfter:boolean;independent:boolean}|null}
export type HelloPractice={lessonId:string;experienceId:string;practisedSessionIds:string[];nextSessionId:string|null}
export type StoryVoiceAudience='staff'|'student'
type Feedback=AudioReply&{streamTicket?:string;teacherContext?:string;teachingSource?:string;message:string;heard:boolean;retry:boolean;language?:string;englishReturn?:string;practice?:HelloPractice;advance?:boolean;ticket?:string;failedAttempts?:number}
type RecoveryPayload={kind:'feedback';feedback:Feedback}|{kind:'taught';ticket:string}
const stopTracks=(stream:MediaStream|null)=>stream?.getTracks().forEach(t=>t.stop())
export type ClassroomRunMode='learning'|'resume'|'replay'
export type CanonicalLessonProgress={cursor:number;total:number;complete:boolean;practisedSessionIds:string[]}
export function useStoryVoice(sessionId:string,locale:AppLocale,audience:StoryVoiceAudience='staff',onPractice?:(practice:HelloPractice)=>void,enabled=true,guided=false,micro=false,onGuidedState?:(state:GuidedClassroomState)=>void,staffRehearsal?:'colours'|'universal',initialFailedAttempts=0,runMode:'learning'|'replay'='learning'){
 const replayMode=audience==='student'&&runMode==='replay'
 const greetings=sessionId.startsWith('spoken-v2-g02-l01-')
 const home=sessionId.startsWith('spoken-v2-g02-l02-')
 const toys=sessionId.startsWith('spoken-v2-g02-l03-')
 const replay=audience==='student'&&typeof window!=='undefined'&&new URLSearchParams(window.location.search).get('mode')==='replay'
 const likes=sessionId.startsWith('spoken-v2-g04-l01-')
 const directions=sessionId.startsWith('spoken-v2-g06-l02-')
 const story=sessionId.startsWith('spoken-v2-g06-l01-')
 const retell=story&&sessionId.endsWith('-s12')
 const market=sessionId.startsWith('spoken-v2-g04-l02-')
 const staffPractice=(directions||story||market||likes)&&audience==='staff'
 const classTwo=directions||story||market||likes||greetings||home||toys
 const [levels,setLevels]=useState<number[]>([])
 const [problem,setProblem]=useState<'permission'|'silence'|'service'|null>(null)
 const universalReview=audience==='staff'&&staffRehearsal==='universal'
 const coloursReview=audience==='staff'&&staffRehearsal==='colours'
 const helloGuided=audience==='student'&&micro&&/^spoken-v2-g01-l01-s\d{2}-t\d{2}$/.test(sessionId)
 const coloursStudent=audience==='student'&&/^spoken-v2-g01-l02-s\d{2}(?:-t\d{2})?$/.test(sessionId)
 const studentEndpoint=coloursStudent?'/spoken-v2-student/colours':'/spoken-v2-student'
 const baseEndpoint=audience==='student'?studentEndpoint+(replay?'/replay':''):universalReview?'/spoken-v2-staff-voice/universal':coloursReview?'/spoken-v2-staff-voice/colours':'/spoken-v2-staff-voice'
 const endpoint=baseEndpoint+(micro?'/guided':'')
 const [phase,setPhase]=useState<StoryVoicePhase>('idle')
 const [message,setMessage]=useState('')
 const [messageKind,setMessageKind]=useState<'prompt'|'feedback'|null>(null)
 const [messageLocale,setMessageLocale]=useState<AppLocale>('en')
 const [englishReturn,setEnglishReturn]=useState('')
 const [classroomMode,setClassroomMode]=useState<'guided'|'legacy'|null>(null)
 const [conversationConfigured,setConversationConfigured]=useState(false)
 const [guidedRealtime,setGuidedRealtime]=useState(false)
 const [guidedProgressive,setGuidedProgressive]=useState(false)
 const [reviewVoiceRuntime,setReviewVoiceRuntime]=useState(false)
 const [reviewRealtime,setReviewRealtime]=useState(false)
 const [reviewProgressive,setReviewProgressive]=useState(false)
 const [acousticEnabled,setAcousticEnabled]=useState(false)
 const [acousticListening,setAcousticListening]=useState(false)
 const [canInterrupt,setCanInterrupt]=useState(false)
 const acousticOwner=useRef<string|null>(null)
 const [teachingSource,setTeachingSource]=useState<string|null>(null)
 const key=endpoint+':'+sessionId+':'+locale+':'+runMode
 const [availableFor,setAvailableFor]=useState<string|null>(null)
 const available=availableFor===key
 const [completedSession,setCompletedSession]=useState<string|null>(null)
 const [replayCount,setReplayCount]=useState(0)
 const [canonicalProgress,setCanonicalProgress]=useState<CanonicalLessonProgress|null>(null)
 const [failedAttempts,setFailedAttempts]=useState(initialFailedAttempts)
 // A staff rehearsal has one availability check across its authored turns.
 // Every prompt and recording still requires fresh server authorization.
 const starting=useRef(false)
 const readyLesson=useRef('')
 const storyReadiness=useRef<'ready'|'disabled'|'failed'|null>(null)
 const [staffVoiceDisabled,setStaffVoiceDisabled]=useState(false)
 const [availabilityAttempt,setAvailabilityAttempt]=useState(0)
 const [providerMissing,setProviderMissing]=useState(false)
 const [availabilityFailed,setAvailabilityFailed]=useState(false)
 const spokenPreference=useRef<{selected:AppLocale;active:AppLocale}>({selected:locale,active:locale})
 const pending=useRef<PendingFeedback<RecoveryPayload>|null>(null)
 const pendingTimer=useRef<number|null>(null)
 const clearPending=()=>{pending.current=null;if(pendingTimer.current!==null)window.clearTimeout(pendingTimer.current);pendingTimer.current=null}
 const remember=(entry:PendingFeedback<RecoveryPayload>)=>{clearPending();pending.current=entry;pendingTimer.current=window.setTimeout(()=>{if(pending.current===entry)clearPending()},RECOVERY_TTL_MS)}
 useEffect(()=>{clearPending();return clearPending},[key,enabled])
 const [skippedId,setSkippedId]=useState<string|null>(null)
 useEffect(()=>{setFailedAttempts(initialFailedAttempts);setSkippedId(null)},[sessionId,initialFailedAttempts])
 const generation=useRef(0)
 const audioUnlocked=useRef(false)
 const [activeSpokenLocale,setActiveSpokenLocale]=useState<AppLocale>(locale)
 const resources=useRef<{abort:AbortController|null;stream:MediaStream|null;recorder:MediaRecorder|null;watch:(()=>void)|null;timer:number|null;audio:HTMLAudioElement|null;url:string|null;cancelPlayback:(()=>void)|null;cancelRecognition:(()=>void)|null;stopAcoustic:(()=>void)|null;stopMicMonitor:(()=>void)|null;interrupt:(()=>void)|null}>({abort:null,stream:null,recorder:null,watch:null,timer:null,audio:null,url:null,cancelPlayback:null,cancelRecognition:null,stopAcoustic:null,stopMicMonitor:null,interrupt:null})
 const cleanup=()=>{
  starting.current=false
  generation.current++
  const r=resources.current
  r.abort?.abort();r.abort=null
  r.cancelRecognition?.();r.cancelRecognition=null
  r.stopAcoustic?.();r.stopAcoustic=null;r.interrupt=null;setCanInterrupt(false);setAcousticListening(false)
  r.cancelPlayback?.();r.cancelPlayback=null
  r.watch?.();r.watch=null
  r.stopMicMonitor?.();r.stopMicMonitor=null
  if(r.timer!==null)window.clearTimeout(r.timer);r.timer=null
  if(r.recorder){r.recorder.ondataavailable=null;r.recorder.onstop=null;r.recorder.onerror=null;if(r.recorder.state!=='inactive')r.recorder.stop();r.recorder=null}
  stopTracks(r.stream);r.stream=null
  r.audio?.pause();r.audio?.removeAttribute('src')
  if(r.url)URL.revokeObjectURL(r.url);r.url=null
 }
 useEffect(()=>{
  if(spokenPreference.current.selected!==locale){spokenPreference.current={selected:locale,active:locale};setActiveSpokenLocale(locale)}
  if(!enabled){readyLesson.current='';cleanup();setAvailableFor(null);setPhase('idle');setMessage('');setMessageKind(null);setEnglishReturn('');return}
  let alive=true
  const abort=new AbortController()
  setAvailableFor(null);setAvailabilityFailed(false);setProviderMissing(false);setCompletedSession(null);setPhase('idle');setMessage('');setMessageKind(null);setEnglishReturn('')
  const query=directions?'?lesson=directions':story?'?lesson=retelling':market?'?lesson=market':likes?'?lesson=likes':greetings?'?lesson=greetings':home?'?lesson=home':toys?'?lesson=toys':replayMode?'?mode=replay':''
  setStaffVoiceDisabled(false)
  const lessonKey=baseEndpoint+query+':'+runMode
  // Capability only. Each prompt, turn and acknowledgement is authorized server-side.
  if(classTwo && readyLesson.current===lessonKey){
    setAvailableFor(key)
  }else if((story||directions) && storyReadiness.current){
   const state=storyReadiness.current
   setAvailableFor(state==='ready'?key:null)
   setStaffVoiceDisabled(state==='disabled')
   setAvailabilityFailed(state!=='ready')
  }else void apiClient<{available:boolean;staffVoiceDisabled?:boolean;providerMissing?:boolean;guidedState?:GuidedClassroomState;classroomMode?:'guided'|'legacy';conversationConfigured?:boolean;guidedRealtime?:boolean;guidedProgressive?:boolean;reviewVoiceRuntime?:boolean;reviewRealtime?:boolean;reviewProgressive?:boolean;replayCount?:number;canonicalProgress?:CanonicalLessonProgress}>(baseEndpoint+'/availability'+query,{signal:abort.signal}).then(r=>{if(alive){
    if(story||directions){
     storyReadiness.current=r.staffVoiceDisabled?'disabled':r.available?'ready':'failed'
     setStaffVoiceDisabled(r.staffVoiceDisabled===true)
    }
    setProviderMissing(r.providerMissing===true);setClassroomMode(r.classroomMode??(r.guidedState?'guided':'legacy'));setConversationConfigured(r.conversationConfigured===true);setGuidedRealtime(r.guidedRealtime===true);setGuidedProgressive(r.guidedProgressive===true);setReviewVoiceRuntime(r.reviewVoiceRuntime===true);setReviewRealtime(r.reviewRealtime===true);setReviewProgressive(r.reviewProgressive===true);if(typeof r.replayCount==='number')setReplayCount(r.replayCount);if(r.canonicalProgress)setCanonicalProgress(r.canonicalProgress);if(r.guidedState)onGuidedState?.(r.guidedState);const ready=r.available===true&&(micro?r.guidedState?.step?.id===sessionId:!r.guidedState);if(classTwo && ready)readyLesson.current=lessonKey;setAvailableFor(ready?key:null);setAvailabilityFailed(r.available!==true||(micro&&!r.guidedState))}}).catch(error=>{
    if(!alive)return
    if(story||directions)storyReadiness.current='failed'
    setProviderMissing(classTwo && error?.status===503)
    setAvailabilityFailed(true)
  })
  const halt=()=>{acousticOwner.current=null;setAcousticEnabled(false);clearPending();cleanup();setPhase('idle');setMessage('');setMessageKind(null);setEnglishReturn('')}
  const hidden=()=>{if(document.hidden)halt()}
  // Network loss stops capture and playback immediately. A received signed
  // feedback receipt may be resumed manually; never resubmit uncertain audio.
  let disconnected=false
  const offline=()=>{readyLesson.current='';storyReadiness.current=null;disconnected=true;abort.abort();cleanup();setProblem('service');setPhase('retry');setAvailableFor(null);setAvailabilityFailed(true)}
  const online=()=>{if(disconnected&&!document.hidden){disconnected=false;setAvailabilityAttempt(n=>n+1)}}
  const invalidate=()=>{readyLesson.current='';storyReadiness.current=null;halt()}
  window.addEventListener('offline',offline)
  window.addEventListener('online',online)
  document.addEventListener('visibilitychange',hidden)
  window.addEventListener('talkora:auth-invalidated',invalidate)
  window.addEventListener('pagehide',halt)
  return ()=>{alive=false;abort.abort();cleanup();document.removeEventListener('visibilitychange',hidden);window.removeEventListener('talkora:auth-invalidated',invalidate);window.removeEventListener('pagehide',halt);window.removeEventListener('offline',offline);window.removeEventListener('online',online)}
 },[sessionId,locale,endpoint,enabled,availabilityAttempt,runMode])
 useEffect(()=>{
  if(phase==='retry'||phase==='error'||phase==='feedback'||phase==='idle')starting.current=false
 },[phase])
 const start=async(mode:'practice'|'listen'='practice',preparePermission=true)=>{
  if(!enabled||!available||document.hidden||!navigator.onLine)return
  if(classTwo && (starting.current || ['speaking','loading','thinking','listening'].includes(phase)))return
  cleanup()
  const seq=generation.current,token=getStoredToken(),r=resources.current
  const current=()=>generation.current===seq&&!document.hidden&&!!token&&token===getStoredToken()
  if(!token)return
  const abort=new AbortController();r.abort=abort
  if(classTwo){starting.current=true;setLevels([])}
  setProblem(null)
  setCompletedSession(null);setPhase('loading');setMessage('');setMessageKind(null);setEnglishReturn('')
  const fail=(error?:unknown)=>{if(current()){
   {
    const permission=error instanceof Error && ['NotAllowedError','NotFoundError','NotReadableError','NotSupportedError','TimeoutError'].includes(error.name)
    setProblem(permission?'permission':'service')
   }
   if(error instanceof ApiError&&[400,401,403,409].includes(error.status))clearPending();audioUnlocked.current=false;cleanup();if(micro){setAvailableFor(null);setAvailabilityFailed(true)}setPhase('error')}}
  let timingId:string|undefined
  let interruptionTiming:ReturnType<typeof createGuidedInterruptionTiming>|undefined
  let messageIsFeedback=false
  const mark=(stage:Parameters<typeof lessonTurnTelemetry.markFor>[1],at?:number)=>{if(timingId)lessonTurnTelemetry.markFor(timingId,stage,at)}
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
     const finish=(error?:Error)=>{window.clearTimeout(timeout);audio.onended=null;audio.onerror=null;audio.onplaying=null;r.cancelPlayback=null;error?reject(error):resolve()}
     r.cancelPlayback=()=>finish(Error('cancelled'))
     audio.onended=()=>{if(messageIsFeedback)mark('audioEnded');finish()}
     audio.onplaying=()=>{if(messageIsFeedback)mark('audioPlaying')}
     audio.onerror=()=>finish(Error('audio unavailable'))
     timeout=window.setTimeout(()=>finish(Error('audio timeout')),30000)
     void audio.play().catch(()=>finish(Error('playback blocked')))
    })
   }finally{if(r.url===url){URL.revokeObjectURL(url);r.url=null;audio.removeAttribute('src')}}
  }
  let attempts=0
  let spokenFailures=failedAttempts
  let completedUnsuccessfulAttempts=0
  let silentTurns=0
  // A review prompt ticket is signed against its requested locale. Keep it
  // fixed across retries; detected language affects feedback and the next prompt.
  const promptLocale=classTwo&&reviewVoiceRuntime?spokenPreference.current.active:locale
  const spokenLocale=()=>classTwo?promptLocale:audience==='student'||coloursReview?spokenPreference.current.active:locale
  let promptTicket:string|undefined
  let turnAttemptId:string|undefined
  // Scope is one active prompt. Never write this token to browser storage.
  let teacherContext:string|undefined
  const reviewStudent=classTwo&&audience==='student'&&reviewVoiceRuntime
  const reviewCanListen=(reply:Feedback)=>canReopenReviewMic({enabled:reviewStudent,attempts,heard:reply.heard,retry:reply.retry,advanced:reply.advance===true,visible:!document.hidden,online:navigator.onLine})
  const modeField=replayMode?{mode:'replay' as const}:{}
  const ack=async(ticket:string|undefined)=>{
   if(!ticket||!current())throw Error('missing teaching playback ticket')
   const sendAck=()=>apiClient<GuidedClassroomState>(endpoint+'/ack',{method:'POST',body:JSON.stringify({sessionId,locale,ticket,...modeField}),signal:AbortSignal.any([abort.signal,AbortSignal.timeout(8000)])})
   let state:GuidedClassroomState
   try{state=await sendAck()}
   catch(error){
    // Same receipt, once, only for transport failures or transient gateways.
    // Never retry invalid, unauthorized or rate-limited acknowledgements.
    if(!current()||abort.signal.aborted||(error instanceof ApiError&&![502,503,504].includes(error.status)))throw error
    state=await sendAck()
   }
   if(current()){mark('ackDone');setPhase('feedback');onGuidedState?.(state)}
  }
  const handleReply=async(reply:Feedback,recovered?:PendingFeedback<RecoveryPayload>)=>{
   if(!current())return
   if((audience==='student'||coloursReview)&&reply.heard&&['en-IN','hi-IN','mr-IN'].includes(reply.language||'')){
    const observed=reply.language==='hi-IN'?'hi':reply.language==='mr-IN'?'mr':'en'
    spokenPreference.current.active=observed;setActiveSpokenLocale(observed)
   }
   silentTurns=reply.heard?0:silentTurns+1
   if(micro&&promptTicket&&!recovered&&!reply.streamTicket&&reply.audioBase64?.length<=3*1024*1024){
    remember(makePending<RecoveryPayload>(key,token,promptTicket,{kind:'feedback',feedback:reply}))
   }
   setTeachingSource(reply.teachingSource??null)
   if(!guided&&reply.practice)onPractice?.(reply.practice)
   setMessage(reply.message);setEnglishReturn(reply.englishReturn||'');setMessageLocale(reply.language==='mr-IN'?'mr':reply.language==='hi-IN'?'hi':'en');setMessageKind('feedback');setPhase('speaking')
   messageIsFeedback=true
   let interrupted=false
   if(reply.streamTicket){
    if(!(micro&&guidedProgressive||reviewStudent&&reviewProgressive)||!promptTicket||reply.advance!==false||!reply.retry||!supportsSupportStream()||! /^[a-f0-9]{48}$/.test(reply.streamTicket))throw Error('invalid progressive feedback')
    const streamAbort=new AbortController(),streamSignal=AbortSignal.any([abort.signal,streamAbort.signal])
    const stopMonitor=()=>{r.stopAcoustic?.();r.stopAcoustic=null;if(current())setAcousticListening(false)}
    const interrupt=(candidateAt?:number)=>{
     if(!current()||streamSignal.aborted)return
     interrupted=true
     if(timingId){interruptionTiming=createGuidedInterruptionTiming(timingId,(id,stage,at)=>lessonTurnTelemetry.markFor(id,stage,at));interruptionTiming.begin(candidateAt)}
     stopMonitor();streamAbort.abort()
     if(r.audio?.paused)interruptionTiming?.stopped()
    }
    try{
     mark('audioRequestStart')
     const response=await fetch(getApiUrl(endpoint+(reviewStudent?'/review/progressive-reply':'/progressive-reply')),{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({sessionId,locale:spokenLocale(),ticket:promptTicket,streamTicket:reply.streamTicket,...modeField}),cache:'no-store',signal:streamSignal})
     if(!response.ok){handleUnauthorizedResponse(response.status,token);await response.body?.cancel();throw Error('Teacher audio unavailable')}
     if(!current()||!response.body||!response.headers.get('content-type')?.includes('application/x-ndjson')){await response.body?.cancel();throw Error('Invalid teacher audio')}
     const played=await playSupportStream({body:response.body,audio:r.audio!,signal:streamSignal,isCurrent:current,onSpeaking:()=>{
      if(!current()||streamSignal.aborted)return
      mark('audioPlaying')
      // Interruption is offered only if a bounded next listening turn remains.
      // Mandatory/accepted feedback never gets here.
      if(!reviewCanListen(reply)&&(!guided||!(helloGuided?attempts<4&&silentTurns<2:micro?(silentTurns<3&&attempts<12):attempts<3)))return
      r.interrupt=interrupt;setCanInterrupt(true)
      if(process.env.NEXT_PUBLIC_TALKORA_ACOUSTIC_BARGE_IN_ENABLED==='true'&&acousticOwner.current===token&&!r.stopAcoustic){
       const monitor=startAcousticMonitor({
        isCurrent:()=>current()&&!streamSignal.aborted&&acousticOwner.current===token,
        isPlaying:()=>!!r.audio&&!r.audio.paused&&!r.audio.ended,
        onReady:()=>{if(current())setAcousticListening(true)},
        onTrigger:candidateAt=>interrupt(candidateAt),
        onStopped:()=>{if(current())setAcousticListening(false)},
        onUnavailable:()=>{if(current()){acousticOwner.current=null;setAcousticEnabled(false);setAcousticListening(false)}},
       })
       r.stopAcoustic=monitor.stop
      }
     }})
     if(!interrupted&&played!=='spoken')throw Error('Teacher audio interrupted')
     if(!interrupted)mark('audioEnded')
     else if(r.audio?.paused)interruptionTiming?.stopped()
    }finally{streamAbort.abort();if(current()){stopMonitor();r.interrupt=null;setCanInterrupt(false)}}
   }else if(!recovered?.played)await play(reply)
   messageIsFeedback=false
   if(!current())return
   teacherContext=!interrupted&&micro&&typeof reply.teacherContext==='string'&&reply.teacherContext.length<=2048?reply.teacherContext:undefined
   if(universalReview&&!interrupted&&typeof reply.teacherContext==='string'&&reply.teacherContext.length<=2048)teacherContext=reply.teacherContext
   if(pending.current?.reply.kind==='feedback'&&pending.current.reply.feedback===reply)pending.current.played=true
   if(micro&&reply.advance===true&&!reply.retry){await ack(reply.ticket);if(current())clearPending();return}
   clearPending()
   if(universalReview){
    if(reply.heard&&reply.advance===true&&!reply.retry){setCompletedSession(sessionId);setPhase('feedback');return}
    if(reply.retry&&teacherContext&&attempts<3){await listen();return}
    setPhase('retry');return
   }
   if(guided){
    if(reply.advance===true&&!reply.retry&&reply.practice?.practisedSessionIds.includes(sessionId)){
     onPractice?.(reply.practice);setCompletedSession(sessionId);setPhase('feedback');return
    }
    if(helloGuided?attempts<4&&silentTurns<2:micro?(silentTurns<3&&attempts<12):attempts<3){await listen();return}
    if(helloGuided&&!reply.heard)setProblem('silence')
    setPhase('retry');return
   }
   if(classTwo){
    if(audience==='student'&&reply.advance&&reply.heard&&!reply.retry){
     await apiClient(endpoint+(directions?'/directions/ack':market?'/market/ack':story?'/retelling/ack':likes?'/likes/ack':home?'/home/ack':toys?'/toys/ack':'/greetings/ack'),{method:'POST',body:JSON.stringify({sessionId,ticket:reply.ticket}),signal:abort.signal})
     if(!current())return
     if(likes||directions)setFailedAttempts(0)
    }
    if(audience==='student'&&reply.failedAttempts!==undefined)setFailedAttempts(reply.failedAttempts)
    if(staffPractice && reply.retry && !reply.heard && silentTurns===1){await listen();return}
    if(staffPractice && reply.retry && reply.heard){
     setFailedAttempts(++spokenFailures)
     if(spokenFailures<3){await listen();return}
    }
    if(directions&&audience==='student'&&reply.heard&&reply.retry){
     if(reply.failedAttempts!==undefined&&reply.failedAttempts<3){await listen();return}
     setPhase('retry')
     return
    }
    if(reviewCanListen(reply)){await listen();return}
    if(likes&&audience==='student'&&!reviewStudent){
     if(reply.heard&&reply.retry){
      completedUnsuccessfulAttempts+=1
      if(completedUnsuccessfulAttempts<3){await listen();return}
     }else if(reply.advance&&!reply.retry)completedUnsuccessfulAttempts=0
    }
    if(!reply.heard)setProblem('silence')
    setPhase(reply.heard && reply.advance===true && !reply.retry?'feedback':'retry')
    return
   }
   // Existing staff rehearsal keeps its original bounded retry.
   if(reply.retry&&reply.heard&&attempts<2){await listen();return}
   setPhase(reply.retry?'retry':'feedback')
  }
  const silenceRetry=()=>{
   if(staffPractice && ++silentTurns===1){void listen().catch(fail);return}
   if(classTwo)setProblem('silence')
   if(!guided){setPhase('retry');return}
   setPhase('thinking')
   void apiClient<Feedback>(endpoint+'/retry',{method:'POST',body:JSON.stringify({sessionId,locale:spokenLocale(),...(micro?{ticket:promptTicket,...modeField}:{})}),signal:abort.signal}).then(handleReply).catch(fail)
  }
  const listen=async():Promise<void>=>{
   if(!current())return
   turnAttemptId=classTwo&&audience==='student'?crypto.randomUUID():undefined
   const guidedClass1=micro&&(helloGuided||coloursStudent)
   timingId=guidedClass1&&isTelemetryRequested(window.location.search)&&typeof crypto?.randomUUID==='function'?crypto.randomUUID():undefined
   if(classTwo)setPhase('loading')
   const stream=await requestKGMicrophone(abort.signal)
   if(!current()){stopTracks(stream);return}
   attempts+=1
   r.stream=stream
   const mime=supportedVoiceMime(t=>MediaRecorder.isTypeSupported(t))
   const recorder=mime?new MediaRecorder(stream,{mimeType:mime}):new MediaRecorder(stream)
   r.recorder=recorder
   const chunks:Blob[]=[]
   const started=performance.now()
   const recognition=guidedClass1&&guidedRealtime&&promptTicket?beginGuidedRealtimeStt(stream,sessionId,promptTicket,spokenLocale(),timingId):reviewStudent&&reviewRealtime&&promptTicket?beginReviewRealtimeStt(stream,sessionId,promptTicket,spokenLocale(),timingId):null
   r.cancelRecognition=recognition?recognition.cancel:null
   let finalRecognition:ReturnType<NonNullable<typeof recognition>['finish']>|undefined
   let realtimeWaitStarted:number|undefined
   let heard=false,stopping=false,detectorUnavailable=false,lastVoiceAt:number|undefined
   const stop=()=>{
    if(stopping||!current()||r.recorder!==recorder)return
    stopping=true;r.watch?.();r.watch=null;r.stopMicMonitor?.();r.stopMicMonitor=null
    if(recognition){if(heard||detectorUnavailable){realtimeWaitStarted=performance.now();finalRecognition=guidedClass1?finishGuidedRecognition(recognition):boundedVoiceFinal(recognition,undefined,abort.signal)}else recognition.cancel()}
    if(r.timer!==null)window.clearTimeout(r.timer);r.timer=null
    if(recorder.state!=='inactive')recorder.stop()
    stopTracks(stream);r.stream=null
   }
   recorder.ondataavailable=e=>{if(e.data.size&&current())chunks.push(e.data)}
   recorder.onerror=()=>fail(new DOMException('Microphone recorder failed','NotReadableError'))
   r.stopMicMonitor=monitorMicrophoneLoss(stream,()=>{if(current()&&r.recorder===recorder)fail(new DOMException('Microphone disconnected','NotReadableError'))})
   recorder.onstop=()=>{
    const durationMs=Math.round(performance.now()-started)
    if(!current()||r.recorder!==recorder)return
    r.recorder=null
    // A quiet/short word may be missed by local VAD. The two authorized Class 1
    // guided lessons may send this already captured recording to Sarvam for a
    // real decision; never credit the VAD signal, keep all size/time guards.
    if((!heard&&!detectorUnavailable&&!guidedClass1)||durationMs<250||!chunks.length){recognition?.cancel();r.cancelRecognition=null;silenceRetry();return}
    const audio=new Blob(chunks,{type:recorder.mimeType||chunks[0].type})
    if(!audio.size||audio.size>4*1024*1024){recognition?.cancel();r.cancelRecognition=null;silenceRetry();return}
    const form=new FormData();form.append('audio',audio,'preview-speech');form.append('durationMs',String(Math.min(durationMs,retell?28000:12000)));form.append('sessionId',sessionId);form.append('locale',spokenLocale());if(classTwo&&audience==='student'&&turnAttemptId)form.append('turnAttemptId',turnAttemptId);if(guided)form.append('guided','1');if((micro||classTwo||universalReview)&&promptTicket)form.append('ticket',promptTicket);if(replayMode)form.append('mode','replay');if((micro||universalReview)&&teacherContext)form.append('teacherContext',teacherContext);if((micro&&guidedProgressive||reviewStudent&&reviewProgressive)&&supportsSupportStream())form.append('progressive','1')
    if(timingId){
     const measuredLevel=coloursStudent?'class1-l2':'class1-l1'
     if(lastVoiceAt!==undefined)lessonTurnTelemetry.mark('speechEnd',measuredLevel,lastVoiceAt)
     lessonTurnTelemetry.mark('recorderStop',measuredLevel)
     lessonTurnTelemetry.bind(timingId)
     if(realtimeWaitStarted!==undefined)mark('realtimeWaitStart',realtimeWaitStarted)
    }
    setPhase('thinking')
    void (async()=>{
     const final=await finalRecognition
     if(!current())return
     r.cancelRecognition=null
     if(realtimeWaitStarted!==undefined)mark('realtimeWaitEnd')
     if(final)form.append('recognitionReceipt',final.recognitionReceipt)
     mark('requestStart')
     const reply=await apiClient<Feedback>(endpoint+'/turn',{method:'POST',body:form,signal:abort.signal,...(timingId?{headers:{'X-Talkora-Latency-Id':timingId}}:{})})
     mark('apiResponse');await handleReply(reply)
    })().catch(fail)
   }
   recorder.start(150);interruptionTiming?.micReady();interruptionTiming=undefined;setPhase('listening')
   const longerAnswer=directions&&sessionId.endsWith('-s11') || (home||toys)&&sessionId.endsWith('-s16') ||
     greetings && /-s1[456]/.test(sessionId)
   const unwatch=watchVoiceActivity(stream,info=>{if(info?.heardVoice)lastVoiceAt=info.lastVoiceAt;stop()},{silenceMs:retell?3500:story||longerAnswer?2000:1350,silenceAfterSpeechMs:retell?3500:story||longerAnswer?2000:classTwo?800:universalReview?1500:950,quickSpeechMs:classTwo?1000:700,hesitationMs:classTwo?320:450,minimumSpeechMs:250,noSpeechTimeoutMs:story?10000:classTwo||micro||universalReview?9000:6500,sampleIntervalMs:story?25:50,resumeContext:true,onLevel:classTwo?rms=>{if(current())setLevels(prev=>[...prev.slice(-12),Math.min(1,rms*9)])}:undefined,onSpeech:()=>{heard=true},onUnavailable:()=>{detectorUnavailable=true}})
   if(!current()){unwatch();return}
   r.watch=unwatch
   r.timer=window.setTimeout(stop,retell?28000:classTwo||micro||universalReview?12000:10000)
  }
  try{
   if(!micro&&mode==='practice'&&(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'))throw new DOMException('mic unavailable','NotSupportedError')
   const audio=r.audio??new Audio();r.audio=audio
   // Reuse the same unlocked media element across all teaching steps.
   // A first browser gesture may still be required. Never record during audio.
   const url=audioUnlocked.current?null:URL.createObjectURL(createSilentUnlockWav())
   if(url){r.url=url;audio.src=url}
   const unlock=url?audio.play().then(()=>{audio.pause();if(current())audioUnlocked.current=true}):Promise.resolve()
   const permission=mode==='practice'&&preparePermission?requestKGMicrophone(abort.signal).then(stream=>stopTracks(stream)):Promise.resolve()
   const requestPrompt=()=>apiClient<Prompt>(endpoint+'/prompt',{method:'POST',body:JSON.stringify({sessionId,locale:spokenLocale(),...(micro?modeField:{})}),signal:abort.signal})
   // Begin fetching the signed teaching line during the silent browser unlock.
   const [, , early]=await Promise.all([unlock,permission,classTwo&&!micro&&!preparePermission?requestPrompt():undefined])
   if(!current())return
   if(url){URL.revokeObjectURL(url);r.url=null;audio.removeAttribute('src')}
   const recovery=micro?recoverPending(pending.current,key,token):null
   if(recovery){promptTicket=recovery.promptTicket;if(recovery.reply.kind==='taught'){await ack(recovery.reply.ticket);if(current())clearPending()}else await handleReply(recovery.reply.feedback,recovery);return}
   clearPending()
   const prompt=early??await requestPrompt()
   if(!current())return
   promptTicket=prompt.ticket
   if(micro&&(!promptTicket||typeof prompt.listenAfter!=='boolean'))throw Error('invalid teaching step')
   if(!classTwo&&audience==='student'&&spokenLocale()!=='en'&&!prompt.support)throw Error('spoken support missing')
   if(prompt.support){
    if(prompt.support.language!==(spokenLocale()==='mr'?'mr-IN':'hi-IN')||!prompt.support.text?.trim())throw Error('invalid spoken support')
    setMessage(prompt.support.text);setMessageLocale(prompt.support.language==='mr-IN'?'mr':'hi');setMessageKind('prompt');setPhase('speaking')
    await play(prompt.support)
    if(!current())return
   }
   setMessage(prompt.text);setMessageLocale('en');setMessageKind('prompt');setPhase('speaking');if(classTwo||universalReview){
    if(!promptTicket)throw Error('missing staff prompt ticket')
    setMessageLocale(locale)
    await play(prompt)
   }else if(coloursReview)await play(prompt,'live');else await play(prompt,'fixed')
   if(current()&&coloursReview&&prompt.listenAfter!==true){setPhase('idle');return}
   if(current()){if(micro&&prompt.listenAfter===false&&promptTicket){const entry=makePending<RecoveryPayload>(key,token,promptTicket,{kind:'taught',ticket:promptTicket});entry.played=true;remember(entry);await ack(promptTicket);if(current())clearPending()}else if(mode==='practice')await listen();else setPhase('idle')}
  }catch(error){fail(error)}
 }
 const stop=()=>{cleanup();setCompletedSession(null);setPhase('idle');setMessage('');setMessageKind(null);setEnglishReturn('')}
 const toggleAcoustic=()=>{if(acousticOwner.current){acousticOwner.current=null;resources.current.stopAcoustic?.();resources.current.stopAcoustic=null;setAcousticListening(false);setAcousticEnabled(false);return}const token=getStoredToken();if((guidedProgressive&&micro||reviewVoiceRuntime&&reviewProgressive)&&token&&!document.hidden){acousticOwner.current=token;setAcousticEnabled(true)}}
 const canSkip=audience==='student'&&(home||toys||greetings)&&phase==='retry'&&failedAttempts>=3
 const skipPractice=async()=>{
  if(!canSkip||document.hidden||starting.current)return
  cleanup()
  starting.current=true
  const seq=generation.current
  const abort=new AbortController()
  resources.current.abort=abort
  setPhase('loading')
  try{
   await apiClient(endpoint+(home?'/home':toys?'/toys':'/greetings')+'/skip',{
    method:'POST',body:JSON.stringify({sessionId}),signal:abort.signal})
   if(seq===generation.current){setMessage('');setSkippedId(sessionId)}
  }catch{
   if(seq===generation.current){setProblem('service');setPhase('retry')}
  }
 }
 const restartReplay=async()=>{
  if(!micro||audience!=='student')return null
  cleanup()
  const r=await apiClient<{guidedState:GuidedClassroomState;replayCount?:number;canonicalProgress?:CanonicalLessonProgress}>(endpoint+'/replay/start',{method:'POST'})
  if(typeof r.replayCount==='number')setReplayCount(r.replayCount)
  if(r.canonicalProgress)setCanonicalProgress(r.canonicalProgress)
  if(r.guidedState)onGuidedState?.(r.guidedState)
  setAvailabilityAttempt(n=>n+1)
  return r.guidedState
 }
 return {canSkip,skipPractice,skipped:skippedId===sessionId,phase,levels,problem,providerMissing,message,messageKind,messageLocale,activeSpokenLocale,guidedProgressive,reviewProgressive,acousticEnabled,acousticListening,canInterrupt,toggleAcoustic,interrupt:()=>resources.current.interrupt?.(),classroomMode,conversationConfigured,teachingSource,englishReturn,available,availabilityFailed,staffVoiceDisabled,failedAttempts,replayCount,canonicalProgress,restartReplay,recheck:()=>{readyLesson.current='';storyReadiness.current=null;setPhase('idle');setAvailabilityFailed(false);setAvailabilityAttempt(n=>n+1)},completedSession,start,stop}
}
