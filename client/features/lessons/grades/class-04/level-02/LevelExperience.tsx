'use client'

import {Class4Garden,GardenButton} from '../Class4Garden'
import { useEffect, useRef, useState } from 'react'
import { Check, Mic, RotateCcw, Volume2 } from 'lucide-react'
import { LanguageSelector, useLanguage } from '@/components/i18n/language-provider'
import type { LevelExperienceProps } from '../../../registry'
import { StaffCurriculumPreviewGuard } from '../../../StaffCurriculumPreviewGuard'
import { JulieGardenActor } from '../../../JulieGardenActor'
import { useStoryVoice } from '../../../use-story-voice'
import { StudentFilm } from '../../class-02/level-01/GreetingsPreview'
import cards from '../../../../../../backend/src/curriculum/spoken-v2/market.json'
import assets from './assets.json'
import s from './market.module.css'

type Division = 'A' | 'B' | 'C' | 'D'
type Intro = { accepted: boolean; source: string; durationSeconds: number }
const film: Intro | null = assets.introVideo
const phases = ['Learn','Use','Perform','Review']
const copy = {
  en: ['Listen to Miss Julie','Your turn · Speak in English','Listening back…','Try again','Start lesson','Check voice access','Unit check complete','Speak in English','Allow microphone access','Skip'],
  hi: ['मिस जूली को सुनो','अपनी बारी · अंग्रेज़ी में बोलो','सुन रही हूँ…','फिर से बोलो','पाठ शुरू करें','आवाज़ जाँचें','अभ्यास पूरा हुआ','अंग्रेज़ी में बोलो','माइक की अनुमति दो','छोड़ें'],
  mr: ['मिस जुलीचे ऐक','तुझी पाळी · इंग्रजीत बोल','ऐकत आहे…','पुन्हा बोल','धडा सुरू करा','आवाज तपासा','सराव पूर्ण झाला','इंग्रजीत बोल','माइकची परवानगी दे','सोडा'],
}

export default function LevelExperience({division}: LevelExperienceProps & {division?:Division}) {
  return <StaffCurriculumPreviewGuard grade={4} division={division}>
    <Market key={division} division={division} intro={film}/>
  </StaffCurriculumPreviewGuard>
}

export function Market({division,intro,studentCursor}:{studentCursor?:number;division?:Division;intro:Intro|null}) {
  const [watched,setWatched]=useState(false)
  const [index,setIndex]=useState(studentCursor??0)
  const {locale}=useLanguage()
  const t=copy[locale]
  const card=cards[index]
  const playing=!!intro?.accepted && !watched
  const [garden,setGarden]=useState(false)
  const voice=useStoryVoice(card.id,locale,studentCursor===undefined?'staff':'student',undefined,!playing&&!garden)
  const {phase,available,availabilityFailed,problem}=voice
  const auto=useRef(true)
  const last=index===cards.length-1
  const canSkip=studentCursor===undefined && phase==='retry' && !!card.model && !last && voice.failedAttempts>=3
  const done=last && phase==='feedback'
  const retry=phase==='retry'||phase==='error'||availabilityFailed
  const gesture=problem==='permission' && !voice.message
  const listening=phase==='listening'
  const feedback=voice.messageKind==='feedback'
  const status=done?t[6]:availabilityFailed||problem==='service'?t[5]:problem==='permission'?
    gesture?t[0]:t[8]:listening?t[1]:phase==='thinking'?t[2]:feedback?voice.message:retry?t[3]:t[0]

  useEffect(()=>{auto.current=true},[locale,index,playing])
  useEffect(()=>{
    const resume=()=>{
      if(document.hidden){auto.current=true;return}
      if(!playing && auto.current && available && phase==='idle' && navigator.onLine){
        auto.current=false
        void voice.start('practice',false)
      }
    }
    resume()
    document.addEventListener('visibilitychange',resume)
    return ()=>document.removeEventListener('visibilitychange',resume)
  },[available,phase,playing,voice])
  useEffect(()=>{
    if(phase!=='feedback'||last)return
    const timer=window.setTimeout(()=>setIndex(i=>i+1),1000)
    return ()=>window.clearTimeout(timer)
  },[phase,index,last])

  if(garden)return <Class4Garden student={studentCursor!==undefined} division={division} onReturn={()=>setGarden(false)}/>
  if(playing && intro)return <>
    <StudentFilm source={intro.source} duration={intro.durationSeconds}
      finish={async()=>setWatched(true)}/>
    <GardenButton floating open={()=>setGarden(true)}/>
  </>
  return <main className={s.market} data-phase={phase}>
    <header className={s.toolbar}>
      <GardenButton open={()=>{voice.stop();setGarden(true)}}/>
      <div><b>Class 4 · Level 2</b>{studentCursor===undefined && <span>Staff preview{!intro?.accepted?' · Intro pending':''}</span>}</div>
      <fieldset disabled={phase==='feedback'&&!done}><LanguageSelector/></fieldset>
    </header>
    <div className={s.stage}>
      <aside className={s.stall}>
        <div className={s.actor}><JulieGardenActor phase={phase} pointing={phase==='idle'}/></div>
        <div className={s.counter}>
          <svg className={s.scale} viewBox="0 0 180 155" aria-hidden="true">
            <path fill="#174f48" d="M75 27h30v38H75zM39 141h102l10 12H29z"/>
            <path fill="#269888" stroke="#124f47" strokeWidth="4" d="M36 142 47 72Q50 48 73 48h34q23 0 26 24l11 70Z"/>
            <circle cx="90" cy="94" r="39" fill="#fff6db" stroke="#d7ae67" strokeWidth="5"/>
            {Array.from({length:11},(_,i)=><path key={i} d="M90 61v6" stroke="#575040" strokeWidth="2.8" transform={`rotate(${i*25-125} 90 94)`}/>)}
            <path className={s.needle} fill="#df552b" d="M85 96 90 64 95 96Z"/><circle cx="90" cy="95" r="5" fill="#174a45"/>
            {[56,93,125].map((x,i)=><g key={x} transform={`translate(${x} ${i===1?16:22})`}>
              <ellipse rx="21" ry="16" fill={i===1?'#fa8038':'#d64126'}/><path d="m-12-13 10-1 3-7 2 7 9 1-8 3-5 4-2-5Z" fill="#347341"/>
              <ellipse cx="-10" cy="-6" rx="5" ry="3" fill="#ffc481"/>
            </g>)}
            <path d="M9 27H171L147 46Q90 56 33 46Z" fill="#dfaf63" stroke="#855732" strokeWidth="3"/>
            <path d="M10 28H170" stroke="#fff3be" strokeWidth="5" strokeLinecap="round"/>
          </svg>
          <strong>Miss Julie</strong>
        </div>
      </aside>
      <section className={s.board} aria-label="Market and Money">
        <div className={s.heading}><strong>Market and Money</strong><span>{index+1} / {cards.length}</span></div>
        <ol className={s.steps}>{phases.map((p,i)=><li key={p} aria-current={p===card.phase?'step':undefined}
          data-filled={i<=phases.indexOf(card.phase)}>{p}</li>)}</ol>
        <article key={card.id} className={s.card}>
          <div className={s.picture} aria-hidden="true" style={{backgroundPosition:`${card.art%4*100/3}% ${Math.floor(card.art/4)*50}%`}}/>
          <h1>{card.title}</h1>
          <p lang={locale}>{card[locale]}</p>
          {card.model && <blockquote lang="en">{card.model}</blockquote>}
        </article>
        <footer className={s.voice}>
          <div className={s.indicator}>{listening?<Mic/>:phase==='feedback'?<Check/>:<Volume2/>}</div>
          <div role="status">{status}
            {listening && <div className={s.wave} aria-hidden="true">{voice.levels.map((v,i)=><i key={i} style={{height:4+v*15}}/>)}</div>}
          </div>
          {retry && <button type="button" onClick={()=>{
            if(availabilityFailed){auto.current=true;voice.recheck()}
            else void voice.start('practice',false)
          }}><RotateCcw size={16}/>{gesture?t[4]:t[3]}</button>}
          {canSkip && <button type="button" onClick={()=>{voice.stop();setIndex(index+1)}}>{t[9]}</button>}
        </footer>
      </section>
    </div>
  </main>
}
