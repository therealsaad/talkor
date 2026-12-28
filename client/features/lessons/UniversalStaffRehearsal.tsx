'use client'
import {useEffect,useRef,useState} from 'react'
import {apiClient} from '@/lib/api-client'
import type {AppLocale} from '@/components/i18n/language-provider'
import {useStoryVoice} from './use-story-voice'
import styles from './level-studio.module.css'
type Plan={title:string;steps:{id:string;question:string;skill:string}[];audience:'staff-draft';studentReleaseCertified:false}
export function UniversalStaffRehearsal({address}:{address:string}){
 const [plan,setPlan]=useState<Plan|null>(null),[error,setError]=useState(false),[index,setIndex]=useState(0),[locale,setLocale]=useState<AppLocale>('en')
 const [running,setRunning]=useState(false)
 const auto=useRef(false),started=useRef('')
 const row=plan?.steps[index]
 const voice=useStoryVoice(row?.id??'',locale,'staff',undefined,!!row,false,false,undefined,'universal')
 useEffect(()=>{
  const ctrl=new AbortController()
  setPlan(null);setIndex(0);setError(false);auto.current=false;started.current='';setRunning(false)
  void apiClient<Plan>('/spoken-v2-staff-voice/universal/plan/'+encodeURIComponent(address),{signal:ctrl.signal}).then(p=>{
   if(!ctrl.signal.aborted&&p.audience==='staff-draft'&&p.studentReleaseCertified===false&&p.steps.length)setPlan(p)
  }).catch(()=>{if(!ctrl.signal.aborted)setError(true)})
  return ()=>ctrl.abort()
 },[address])
 useEffect(()=>{
  const halt=()=>{auto.current=false;setRunning(false)}
  const hidden=()=>{if(document.hidden)halt()}
  document.addEventListener('visibilitychange',hidden);window.addEventListener('talkora:auth-invalidated',halt);window.addEventListener('pagehide',halt)
  return ()=>{document.removeEventListener('visibilitychange',hidden);window.removeEventListener('talkora:auth-invalidated',halt);window.removeEventListener('pagehide',halt)}
 },[])
 useEffect(()=>{
  if(row&&voice.completedSession===row.id&&auto.current&&started.current===row.id){
   setIndex(i=>i+1)
   started.current=''
   if(index+1===plan?.steps.length){auto.current=false;setRunning(false)}
  }
 },[voice.completedSession,row,index,plan])
 useEffect(()=>{
  if(auto.current&&row&&voice.available&&started.current!==row.id&&!document.hidden){
   started.current=row.id;void voice.start('practice',false)
  }
 },[row,voice.available,voice.start])
 const stop=()=>{auto.current=false;setRunning(false);started.current='';voice.stop()}
 const begin=()=>{if(!row||!voice.available)return;auto.current=true;setRunning(true);started.current=row.id;void voice.start()}
 if(error||!plan)return <p className={styles.note}>{error?'Staff Qwen rehearsal is unavailable. Enable the shared brain and staff preview configuration.':'Loading staff Qwen rehearsal…'}</p>
 return <section className={styles.shell} aria-label="Staff Qwen voice rehearsal">
  <div className={styles.topline}><strong>Qwen speaking rehearsal</strong><span>Staff draft · not published</span><span>{Math.min(index+1,plan.steps.length)} / {plan.steps.length}</span></div>
  <div className={styles.board}>
   {row?<><h2>{row.question}</h2><p role="status" aria-live="polite">{voice.message||(!voice.available?'Checking live voice availability…':'Ready to practise in English.')}</p>
   {voice.englishReturn&&<p>{voice.englishReturn}</p>}
   <p>Voice support: <select aria-label="Support language" value={locale} disabled={running&&['loading','speaking','listening','thinking'].includes(voice.phase)} onChange={e=>{stop();setLocale(e.target.value as AppLocale)}}><option value="en">English</option><option value="hi">Hindi</option><option value="mr">Marathi</option></select></p>
   <div className={styles.choices}>
    {(!running||['retry','error'].includes(voice.phase))&&<button type="button" disabled={!voice.available} onClick={begin}>{voice.phase==='retry'||voice.phase==='error'?'Try again':'Start voice rehearsal'}</button>}
    {running&&<button type="button" onClick={stop}>Stop microphone and voice</button>}
    {voice.availabilityFailed&&<button type="button" onClick={()=>voice.recheck()}>Check availability again</button>}
   </div><p role="status">{voice.phase==='listening'?'Listening…':voice.phase==='thinking'?'Checking answer with Qwen…':voice.phase==='error'?'Voice practice interrupted. Try again.':''}</p></>:<><h2>Rehearsal complete</h2><p>Local staff rehearsal only. No student progress was changed.</p><button type="button" onClick={()=>{stop();setIndex(0)}}>Rehearse again</button></>}
  </div>
 </section>
}
