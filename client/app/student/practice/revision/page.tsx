'use client'

import {useEffect,useRef,useState} from 'react'
import Link from 'next/link'
import Image from 'next/image'
import {ArrowLeft,Mic,RefreshCcw,Square,Volume2} from 'lucide-react'
import {useAuth} from '@/components/auth/auth-provider'
import {apiClient,ApiError,AUTH_INVALIDATED_EVENT,getStoredToken} from '@/lib/api-client'
import {talkoraAssets} from '@/config/talkora-assets'
import {createSilentUnlockWav} from '@/services/silent-audio-unlock'
import {StoryProp} from '@/features/lessons/grades/class-01/level-01/StoryProp'
import {coloursPresentation} from '@/features/lessons/grades/class-01/level-02/ColoursPreview'
import {buildRevisionQueue,runRevisionSession,type RevisionItem,type RevisionPlan,type RevisionPhase,type RevisionPrompt,type RevisionReply} from '@/features/lessons/adaptive-revision-session'
import {captureRevisionAudio,playRevisionAudio} from '@/features/lessons/adaptive-revision-media'
import styles from './revision.module.css'

const root='/spoken-v2-student/learning-memory'
const phaseText:Record<RevisionPhase,string>={preparing:'Getting your question ready…',speaking:'Listen to Miss Julie',listening:'Your microphone is on. Speak now!',thinking:'Checking your answer…',feedback:'Listen to Miss Julie',saving:'Saving your practice…'}
type Locale='en'|'hi'|'mr'
export default function RevisionPage(){
 const {student,status,role}=useAuth()
 const [plan,setPlan]=useState<RevisionPlan|null>(null),[loadState,setLoadState]=useState<'loading'|'ready'|'unavailable'|'error'>('loading')
 const [phase,setPhase]=useState<RevisionPhase|null>(null),[item,setItem]=useState<RevisionItem|null>(null),[message,setMessage]=useState(''),[locale,setLocale]=useState<Locale>('en')
 const [summary,setSummary]=useState<{reviewed:number;stillDue:number}|null>(null)
 const [error,setError]=useState(''),[deleting,setDeleting]=useState(false),[confirmDelete,setConfirmDelete]=useState(false)
 const [reload,setReload]=useState(0)
 const run=useRef<AbortController|null>(null),audio=useRef<HTMLAudioElement|null>(null)
 const owner=useRef<string|null>(null)
 const stop=()=>{run.current?.abort();run.current=null;audio.current?.pause();setPhase(null);setItem(null);setMessage('')}
 useEffect(()=>{
  if(status==='loading')return
  setPlan(null);setError('');setConfirmDelete(false);setDeleting(false)
  if(status!=='authenticated'||role!=='STUDENT'||student?.grade!==1){setSummary(null);setLoadState('unavailable');return}
  const token=getStoredToken(),abort=new AbortController();if(owner.current!==token){setSummary(null);setLocale('en')}owner.current=token;setLoadState('loading')
  void apiClient<RevisionPlan>(root+'/plan',{signal:abort.signal}).then(value=>{
   if(!abort.signal.aborted&&getStoredToken()===token){setPlan(value);setLoadState('ready')}
  }).catch(error=>{
   if(!abort.signal.aborted&&getStoredToken()===token)setLoadState(error instanceof ApiError&&[403,404].includes(error.status)?'unavailable':'error')
  })
  const cancel=()=>{abort.abort();run.current?.abort();run.current=null;audio.current?.pause();setPlan(null);setPhase(null);setItem(null);setMessage('');setSummary(null);setDeleting(false);setLoadState('unavailable')}
  const hide=()=>{if(document.visibilityState==='hidden'){run.current?.abort();run.current=null;audio.current?.pause();setPhase(null);setItem(null);setMessage('');setReload(n=>n+1)}}
  window.addEventListener(AUTH_INVALIDATED_EVENT,cancel);window.addEventListener('pagehide',cancel);document.addEventListener('visibilitychange',hide)
  return ()=>{abort.abort();run.current?.abort();run.current=null;audio.current?.pause();window.removeEventListener(AUTH_INVALIDATED_EVENT,cancel);window.removeEventListener('pagehide',cancel);document.removeEventListener('visibilitychange',hide)}
 },[status,role,student?.id,student?.grade,reload])
 const queue=plan?buildRevisionQueue(plan):[]
 async function start(){
  if(!plan||!queue.length||run.current||deleting||!owner.current||getStoredToken()!==owner.current)return
  const token=owner.current,controller=new AbortController();run.current=controller
  const signal=controller.signal,element=audio.current??new Audio();audio.current=element
  const check=()=>{signal.throwIfAborted();if(getStoredToken()!==token){controller.abort();throw Error('Login changed')}}
  const request=async<T,>(endpoint:string,options:RequestInit)=>{check();const result=await apiClient<T>(endpoint,{...options,signal});check();return result}
  const json=(item:RevisionItem,action:string,body:object)=>request(root+'/'+item.unit+'/'+action,{method:'POST',body:JSON.stringify(body)})
  setSummary(null);setError('');setPhase('preparing');setItem(queue[0])
  try{
   // Unlock playback from the explicit start gesture; no mic is open yet.
   const url=URL.createObjectURL(createSilentUnlockWav())
   try{element.src=url;await element.play();check();element.pause()}finally{element.removeAttribute('src');URL.revokeObjectURL(url)}
   const result=await runRevisionSession(queue,{
    phase:(next,selected,text)=>{check();setPhase(next);setItem(selected);setMessage(text||'')},
    prompt:async selected=>await json(selected,'prompt',{stepId:selected.stepId,locale}) as RevisionPrompt,
    record:()=>{check();return captureRevisionAudio(signal)},
    turn:async(selected,ticket,recording)=>{
     const form=new FormData();form.append('stepId',selected.stepId);form.append('ticket',ticket);form.append('locale',locale);form.append('durationMs',String(recording.durationMs));form.append('audio',recording.audio,'revision-speech')
     return request<RevisionReply>(root+'/'+selected.unit+'/turn',{method:'POST',body:form})
    },
    play:reply=>{check();return playRevisionAudio(element,reply,signal)},
    ack:(selected,ticket)=>json(selected,'ack',{stepId:selected.stepId,ticket,locale}),
   },signal)
   check();setSummary(result)
   // Refresh committed counts, not optimistic progress.
   const fresh=await request<RevisionPlan>(root+'/plan',{});setPlan(fresh)
  }catch(e){
   if(!signal.aborted&&getStoredToken()===token){setError('Practice paused. Refresh your plan before trying again.');setPlan(null);setLoadState('error')}
  }finally{
   if(run.current===controller){run.current=null;element.pause();setPhase(null);setItem(null);setMessage('')}
  }
 }
 async function clear(){
  if(run.current||deleting||!owner.current||getStoredToken()!==owner.current)return
  const token=owner.current,controller=new AbortController();run.current=controller;setDeleting(true);setConfirmDelete(false)
  try{
   await apiClient(root,{method:'DELETE',signal:controller.signal})
   if(!controller.signal.aborted&&getStoredToken()===token)setReload(n=>n+1)
  }catch{if(!controller.signal.aborted&&getStoredToken()===token)setError('Could not clear revision history. Please try again.')}
  finally{if(run.current===controller){run.current=null;setDeleting(false)}}
 }
 const visible=loadState==='ready'&&!!plan
 const dueCount=plan?.units.reduce((sum,u)=>sum+u.adaptive.dueCount,0)??0
 return <main className={styles.page}>
  <Link href="/student/practice" className={styles.back}><ArrowLeft size={20}/> Practice room</Link>
  <section className={styles.room}>
   <header><div><h1>Review with Miss Julie</h1><p>Practise familiar words and sentences at your own pace.</p></div><Image src={phase==='listening'?talkoraAssets.julie.listening:phase==='speaking'||phase==='feedback'?talkoraAssets.julie.speaking:talkoraAssets.julie.encouraging} width={120} height={150} alt="Miss Julie"/></header>
   {loadState==='loading'&&<p role="status">Loading your revision plan…</p>}
   {loadState==='unavailable'&&<p role="status">This revision room is not available for your account yet.</p>}
   {loadState==='error'&&<><p role="alert">{error||'Your revision plan could not be loaded.'}</p><button onClick={()=>setReload(n=>n+1)}>Refresh plan</button></>}
   {visible&&<>
    {phase&&item?<div className={styles.activity}>
      <h2>{item.question}</h2>
      <div className={styles.cue} aria-hidden="true">{item.cue&&(item.unit==='colours'?coloursPresentation.renderWord(item.cue):item.cue==='school-objects'?<><StoryProp word="book"/><StoryProp word="bag"/></>:<StoryProp word={item.cue}/>)}</div>
      <p role="status" className={phase==='listening'?styles.listening:styles.status}>{phase==='listening'?<Mic size={20}/>:<Volume2 size={20}/>} {phaseText[phase]}</p>
      {message&&<p>{message}</p>}
      <button onClick={()=>{stop();setReload(n=>n+1)}} className={styles.secondary}><Square size={18}/> Stop practice</button>
     </div>:<>
      <div className={styles.plan}>{plan.units.map(unit=><article key={unit.unit}><h2>{unit.title}</h2><p>{unit.adaptive.dueCount} ready to review · {unit.recordedItems} recorded</p><p>{unit.adaptive.counts.spacedPractice} items with 3 or more completed reviews</p>{!unit.adaptive.dueCount&&unit.nextDueAt&&<p>Next review: {new Date(unit.nextDueAt).toLocaleDateString(undefined,{month:'short',day:'numeric'})}</p>}</article>)}</div>
      {summary&&<p role="status" className={styles.result}>{summary.reviewed} reviews saved. {summary.stillDue?summary.stillDue+' still ready for another try.':'Great practice!'}</p>}
      {dueCount?<>
       <label htmlFor="review-language">Help language</label><select id="review-language" value={locale} onChange={e=>setLocale(e.target.value as Locale)} disabled={deleting}><option value="en">English</option><option value="hi">हिन्दी</option><option value="mr">मराठी</option></select>
       <button disabled={deleting} onClick={()=>void start()}><Mic size={20}/> Start {queue.length} review{queue.length===1?'':'s'}</button>
       <p>Listen first. The microphone opens automatically after each question. You can stop anytime.</p>
      </>:<p>You are all caught up! Return to your lesson or come back when a review is ready.</p>}
      <p className={styles.note}>Review counts show completed practice, not grades or mastery. Recordings and transcripts are not saved in revision history.</p>
      {error&&<p role="alert">{error}</p>}
      {confirmDelete?<div className={styles.confirm}><p>Clear all your revision history? Lesson progress is not affected. Future approved practice may create new review records.</p><button disabled={deleting} onClick={()=>void clear()}>Clear history</button><button className={styles.secondary} onClick={()=>setConfirmDelete(false)}>Cancel</button></div>:<button className={styles.secondary} disabled={deleting} onClick={()=>setConfirmDelete(true)}><RefreshCcw size={17}/> {deleting?'Clearing…':'Clear revision history'}</button>}
     </>}
   </>}
  </section>
 </main>
}
