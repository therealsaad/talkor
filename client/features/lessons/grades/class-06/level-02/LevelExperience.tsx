'use client'

import type { LevelExperienceProps } from '../../../registry'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Mic, Sprout, Volume2 } from 'lucide-react'
import { LanguageSelector, useLanguage } from '@/components/i18n/language-provider'
import { apiClient } from '@/lib/api-client'
import { StaffCurriculumPreviewGuard } from '../../../StaffCurriculumPreviewGuard'
import { JulieGardenActor } from '../../../JulieGardenActor'
import { useStoryVoice } from '../../../use-story-voice'
import cards from '../../../../../../backend/src/curriculum/spoken-v2/directions.json'
import s from './town.module.css'

const route = [[504,332],[504,208],[190,208],[190,161],[190,102],[190,48]]
const teaching = cards.slice(0,cards.findIndex(c=>!c.model))
export type Checkpoint={cursor:number;sessionId:string|null;failedAttempts:number;teachingOnly:boolean;complete:boolean}

function TownMap({card}:{card:typeof cards[number]}) {
  const path=route.slice(card.from,card.to+1).map(p=>p.join(',')).join(' ')
  const [x,y]=route[card.to]
  return <figure className={s.map}>
    <svg viewBox="0 0 700 410" role="img" aria-label="Face north from school. Bank opposite. Turn left at the clock tower, right at the bakery and cross at the stripes to the post office.">
      <defs>
        <pattern id="lawn" width="34" height="34" patternUnits="userSpaceOnUse">
          <rect width="34" height="34" fill="#b7e4ae"/><path d="M6 10l3 4 3-4" fill="none" stroke="#9ad395" strokeWidth="2"/>
        </pattern>
        <g id="tree"><ellipse cx="4" cy="9" rx="17" ry="13" fill="#31624c35"/><circle r="17" fill="#29926b"/><circle r="13" cy="-5" fill="#63bd72"/><circle cx="-5" cy="-9" r="5" fill="#a3dc7f"/></g>
        <g id="house">
          <rect x="-59" y="-21" width="124" height="65" rx="8" fill="#173e5430"/>
          <rect x="-62" y="-30" width="124" height="66" fill="#ffefce" rx="6"/>
          <path d="M-69-19l14-29H55l14 29Z" fill="currentColor"/>
          <path d="M-68-19H68" stroke="#183653" strokeOpacity=".2" strokeWidth="6"/>
          <path d="M-13 36V7a13 13 0 0 1 26 0v29" fill="#365779"/>
          {[-40,40].map(a=><rect key={a} x={a-10} y="-5" width="20" height="25" rx="4" fill="#69bad1" stroke="#fff" strokeWidth="4"/>)}
        </g>
      </defs>
      <rect width="700" height="410" fill="url(#lawn)"/>
      <path d="M0 132H348M190 0V410M0 208H700M504 0V410" stroke="#fff5d7" strokeWidth="78"/>
      <path d="M0 132H348M190 0V410M0 208H700M504 0V410" stroke="#73869a" strokeWidth="57"/>
      <path d="M0 132H348M190 0V410M0 208H700M504 0V410" stroke="#fff" strokeWidth="3" strokeDasharray="12 12" opacity=".72"/>
      {[108,118,128,138,148].map(a=><path key={a} d={'M165 '+a+'h50'} stroke="white" strokeWidth="6"/>)}
      <path d="M264 300q42-62 105-27t-5 86q-54 30-100-5Z" fill="#5bbcd0" stroke="#dfefbd" strokeWidth="9"/>
      <path d="M294 311q12-6 24 0t24 0m-22 18q10-6 22 0t22 0" stroke="white" strokeWidth="3" fill="none"/>
      {[[18,33],[38,366],[101,376],[260,383],[416,363],[437,340],[406,263],[272,270],[668,370],[564,369],[280,26],[339,39],[413,55],[550,44],[674,52],[651,147],[283,81],[75,162],[126,158],[278,165],[579,158],[255,344]].map(([a,b])=><use key={a+'-'+b} href="#tree" x={a} y={b}/>)}
      {([['School',610,301,'#e79b26'],['Bank',415,301,'#4763ab'],['Bakery',112,250,'#de6956'],['Post Office',260,58,'#db4655']] as const).map(([name,a,b,color])=>
        <g key={name} transform={'translate('+a+' '+b+')'}>
          <use href="#house" color={color}/>
          {name==='Post Office'&&<path d="M-16-45h32v22h-32ZM-16-45 0-32 16-45" fill="white" stroke="#b53045" strokeWidth="2"/>}
          {name==='Bakery'&&[-48,-16,16,48].map(k=><rect key={k} x={k-8} y="-30" width="16" height="21" rx="4" fill="white"/>)}
          <rect x="-72" width="144" height="33" y="25" rx="12" fill="#fffdf3"/>
          <text textAnchor="middle" y="49" fontWeight="800" fontSize="22" fill="#153552">{name}</text>
        </g>)}
      <g transform="translate(430 240)">
        <rect x="-24" y="-32" width="48" height="78" rx="5" fill="#ffb350"/><path d="M-32-30 0-67 32-30Z" fill="#234867"/>
        <circle r="21" fill="white" stroke="#163550" strokeWidth="4"/><path d="M0-14V0l10 6" stroke="#163550" strokeWidth="4" fill="none"/>
        <text y="77" textAnchor="middle" fill="#173550" fontSize="21" fontWeight="800">Clock tower</text>
      </g>
      <path d="M504 332V208H190V48" stroke="#1a344b" strokeWidth="13" strokeLinejoin="round" fill="none"/>
      <path d="M504 332V208H190V48" stroke="#e0f6fa" strokeWidth="5" strokeDasharray="7 7" fill="none"/>
      {card.to>card.from?<polyline key={card.id} points={path} className={s.path} pathLength="1" fill="none" stroke="#ffce36" strokeWidth="10"/>:
        <path d="M459 318H549" stroke="#ffce36" strokeWidth="9" strokeDasharray="8 4"/>}
      {[[504,208,180],[190,208,-90],[190,48,-90],[504,332,-90]].map(([a,b,angle])=>
        <path key={a+'-'+b} transform={'translate('+a+' '+b+') rotate('+angle+')'} d="M14 0-9-10-5 0-9 10Z" fill="#fff" stroke="#123952" strokeWidth="3"/>)}
      <g transform={'translate('+x+' '+y+')'}><g className={s.flag}>
        <path d="M0 0Q-40-46 0-46Q40-46 0 0" fill="#e53c56" stroke="white" strokeWidth="4"/>
        <circle cy="-28" r="7" fill="white"/>
      </g></g>
    </svg>
    <figcaption>School <ArrowRight size={18}/> Clock <ArrowRight size={18}/> Bakery <ArrowRight size={18}/> Post Office</figcaption>
  </figure>
}

export default function LevelExperience({division}:LevelExperienceProps & {division?:'A'|'B'|'C'|'D'}) {
  return <StaffCurriculumPreviewGuard grade={6} division={division}><Town/></StaffCurriculumPreviewGuard>
}

export function Town({saved}:{saved?:Checkpoint}) {
  const [index,setIndex]=useState(saved?.cursor??0)
  if(saved && (!saved.teachingOnly || saved.sessionId!==teaching[saved.cursor]?.id))
    return <main role="alert">Practice is unavailable. <Link href="/student/levels">My Garden</Link></main>
  if(index===teaching.length)return <main className={s.town}><section className={s.panel}>
    <h1>You reached the post office!</h1>
    <p>{saved?'Teaching practice saved.':'Preview finished.'} Assessment is not available yet.</p>
    {saved?<Link href="/student/levels"><Sprout/>My Garden</Link>:<button onClick={()=>setIndex(0)}>Replay</button>}
  </section></main>
  return <Turn key={index} index={index} student={!!saved} replay={!!saved?.complete}
    failures={index===saved?.cursor?saved.failedAttempts:0} advance={()=>setIndex(index+1)}/>
}

function Turn({index,student,replay,failures,advance}:{index:number;student:boolean;replay:boolean;failures:number;advance:()=>void}) {
  const card=teaching[index]
  const {locale}=useLanguage()
  const voice=useStoryVoice(card.id,locale,student?'student':'staff',undefined,true,false,false,undefined,undefined,failures)
  const {phase,available,failedAttempts,availabilityFailed}=voice
  const [saving,setSaving]=useState(false)
  const [error,setError]=useState(false)
  const auto=useRef(true)
  useEffect(()=>{
    const speak=()=>{
      if(!document.hidden && auto.current && available && phase==='idle'){
        auto.current=false
        void voice.start('practice',false)
      }
    }
    speak()
    document.addEventListener('visibilitychange',speak)
    return ()=>document.removeEventListener('visibilitychange',speak)
  },[voice,available,phase])
  useEffect(()=>{
    if(phase!=='feedback')return
    const timer=setTimeout(advance,950)
    return ()=>clearTimeout(timer)
  },[advance,phase])
  const listening=phase==='listening'
  const canRetry=['retry','error','idle'].includes(phase)
  const skip=async()=>{
    if(saving||!canRetry||failedAttempts<3)return
    setSaving(true)
    try{
      if(student)await apiClient('/spoken-v2-student/directions/skip',{method:'POST',body:JSON.stringify({sessionId:card.id})})
      advance()
    }catch{setError(true);setSaving(false)}
  }
  const status=error?'Could not save. Try again.':voice.staffVoiceDisabled?'Staff voice is disabled.':
    availabilityFailed?'Voice unavailable. Check your connection.':voice.problem==='permission'?'Allow the microphone, then try again.':
    listening?'Your turn · Speak in English':phase==='thinking'?'Checking your words…':
    phase==='feedback'?'Nicely said!':phase==='retry'?voice.problem==='silence'?'I couldn’t hear you. Try again.':'Try the sentence again.':
    phase==='error'?'Tap to hear Miss Julie again.':'Listen to Miss Julie'
  return <main className={s.town} data-phase={phase}>
    <header>{student?<Link href="/student/levels"><Sprout size={20}/>My Garden</Link>:<strong>Class 6 · Preview</strong>}<LanguageSelector/></header>
    <div className={s.lesson}>
      <section><h1>Giving Directions</h1><TownMap card={card}/></section>
      <section className={s.panel}>
        <div className={s.line}><span>{replay?'Replay':'Class 6 · Unit 2'}</span><span>{index+1} / {teaching.length}</span></div>
        <progress aria-label="Teaching steps" value={index+1} max={teaching.length}/>
        <div className={s.teacher}><div className={s.actor}><JulieGardenActor phase={phase} pointing={phase==='speaking'}/></div>
          <div><strong>Miss Julie</strong><p>{card[locale]}</p></div></div>
        <div className={s.say}><small>Say it in English {index===8?'↗':index>=5?'↘':''}</small>{card.model}</div>
        <p className={s.status} role="status">{status}</p>
        <div className={s.controls}>
          {listening?<button className={s.mic} onClick={voice.stop}><Mic/>Listening</button>:
            <button disabled={saving||(!canRetry&&!availabilityFailed)} onClick={()=>availabilityFailed?voice.recheck():void voice.start('practice',false)}>
              <Volume2/>{availabilityFailed?'Reconnect':failedAttempts?'Try again':'Listen'}</button>}
          {canRetry&&failedAttempts>=3&&<button disabled={saving} onClick={skip}>Next <ArrowRight/></button>}
        </div>
      </section>
    </div>
  </main>
}
