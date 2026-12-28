'use client'
import {useEffect,useState} from 'react'
import {apiClient} from '@/lib/api-client'
import {useLanguage} from '@/components/i18n/language-provider'
import {useStoryVoice} from '../../../use-story-voice'
import {JulieGardenActor} from '../../../JulieGardenActor'
import styles from './rainbow-workshop.module.css'
type Turn={id:string;sessionId:string;kind:string;cue:string;gesture:string;listenAfter:boolean;independent:boolean}
const copy={
 en:{title:'Miss Julie • live voice rehearsal',notice:'Staff only. Live Azure samples, not approved Priya narration. No student progress is saved. Use a pretend answer; do not share personal information.',unavailable:'Voice rehearsal is disabled or unavailable.',listen:'Listen to Julie',speak:'Listen and speak',stop:'Stop',next:'Next turn',previous:'Previous turn',retry:'Check connection',ready:'Ready',loading:'Getting ready',speaking:'Julie is speaking',listening:'Your turn',thinking:'Checking your answer',feedback:'Practice heard',error:'Audio unavailable',again:'Try again'},
 hi:{title:'मिस जूली • आवाज़ का अभ्यास',notice:'केवल शिक्षकों के लिए। लाइव Azure नमूने, स्वीकृत Priya ऑडियो नहीं। छात्र की प्रगति दर्ज नहीं होती। निजी जानकारी न दें।',unavailable:'आवाज़ का अभ्यास उपलब्ध नहीं है।',listen:'जूली को सुनो',speak:'सुनो और बोलो',stop:'रुको',next:'आगे',previous:'पीछे',retry:'कनेक्शन जाँचें',ready:'तैयार',loading:'तैयारी',speaking:'जूली बोल रही हैं',listening:'तुम्हारी बारी',thinking:'उत्तर जाँच रहे हैं',feedback:'अभ्यास सुना',error:'आवाज़ उपलब्ध नहीं',again:'फिर कोशिश करो'},
 mr:{title:'मिस ज्युली • आवाजाचा सराव',notice:'फक्त शिक्षकांसाठी. थेट Azure नमुने, मंजूर Priya ध्वनी नाहीत. विद्यार्थी प्रगती जतन होत नाही. वैयक्तिक माहिती देऊ नका.',unavailable:'आवाजाचा सराव उपलब्ध नाही.',listen:'ज्युलींना ऐका',speak:'ऐका आणि बोला',stop:'थांबा',next:'पुढे',previous:'मागे',retry:'कनेक्शन तपासा',ready:'तयार',loading:'तयारी',speaking:'ज्युली बोलत आहेत',listening:'तुमची पाळी',thinking:'उत्तर तपासत आहोत',feedback:'सराव ऐकला',error:'आवाज उपलब्ध नाही',again:'पुन्हा प्रयत्न करा'}
} as const
const paints:Record<string,string>={red:'#d83b48',blue:'#326bd4',green:'#24834b',yellow:'#f6cf3d',black:'#242531',white:'#ffffff',pink:'#e67cad',orange:'#ee862d',brown:'#865639',purple:'#8852c8'}
export function ColoursVoiceRehearsal(){
 const {locale}=useLanguage()
 const t=copy[locale]
 const [turns,setTurns]=useState<Turn[]>([])
 const [index,setIndex]=useState(0)
 const [attempt,setAttempt]=useState(0)
 const [failed,setFailed]=useState(false)
 useEffect(()=>{
  const abort=new AbortController()
  void apiClient<{turns:Turn[]}>('/spoken-v2-staff-voice/colours/plan',{signal:abort.signal}).then(r=>{if(!abort.signal.aborted){setTurns(r.turns);setIndex(0);setFailed(false)}}).catch(()=>{if(!abort.signal.aborted)setFailed(true)})
  return ()=>abort.abort()
 },[attempt])
 const step=turns[index]
 const voice=useStoryVoice(step?.id??'',locale,'staff',undefined,!!step,false,false,undefined,'colours')
 const busy=['loading','speaking','listening','thinking'].includes(voice.phase)
 const label=voice.phase==='idle'?t.ready:voice.phase==='retry'?t.again:t[voice.phase]
 const move=(delta:number)=>{voice.stop();setIndex(i=>Math.max(0,Math.min(turns.length-1,i+delta)))}
 return <section className={styles.lab} aria-labelledby="colours-voice-title" lang={locale}>
  <h2 id="colours-voice-title">{t.title}</h2><p>{t.notice}</p>
  {!step?<><p role="status">{failed?t.unavailable:t.loading}</p>{failed&&<button type="button" onClick={()=>{setFailed(false);setAttempt(i=>i+1)}}>{t.retry}</button>}</>:<>
   <div className={styles.rehearsalStage}>
    <div className={styles.rehearsalJulie}><JulieGardenActor phase={voice.phase} pointing={step.gesture==='pointing'} teachingGesture={voice.messageKind==='prompt'?step.gesture:undefined}/></div>
    <div className={styles.rehearsalBubble}><p role="status" aria-live="polite">{voice.message||label}</p>
     {paints[step.cue]&&<div className={styles.rehearsalCard} style={{background:paints[step.cue]}} role="img" aria-label={step.independent?'Colour card':step.cue}/>}
     <small>{index+1} / {turns.length}</small><progress value={index+1} max={turns.length}/></div>
   </div>
   <div className={styles.rehearsalControls}>
    <button type="button" disabled={busy||index===0} onClick={()=>move(-1)}>{t.previous}</button>
    {busy?<button type="button" onClick={voice.stop}>{t.stop}</button>:<button type="button" disabled={!voice.available} onClick={()=>void voice.start(step.listenAfter?'practice':'listen')}>{step.listenAfter?t.speak:t.listen}</button>}
    <button type="button" disabled={busy||index===turns.length-1} onClick={()=>move(1)}>{t.next}</button>
    {voice.availabilityFailed&&<button type="button" onClick={voice.recheck}>{t.retry}</button>}
   </div>
   {voice.availabilityFailed&&<p role="status">{t.unavailable}</p>}
  </>}
 </section>
}
