'use client'

import Link from 'next/link'
import { GardenMap } from './Class6Garden'
import { useEffect, useRef, useState } from 'react'
import { Sprout, BookOpen, Check, Mic, RotateCcw, Volume2 } from 'lucide-react'
import { LanguageSelector, useLanguage } from '@/components/i18n/language-provider'
import type { LevelExperienceProps } from '../../../registry'
import { StaffCurriculumPreviewGuard } from '../../../StaffCurriculumPreviewGuard'
import { JulieGardenActor } from '../../../JulieGardenActor'
import { useStoryVoice } from '../../../use-story-voice'
import { StudentFilm } from '../../class-02/level-01/GreetingsPreview'
import cards from '../../../../../../backend/src/curriculum/spoken-v2/retelling.json'
import assets from './assets.json'
import s from './retelling.module.css'

type Division = 'A' | 'B' | 'C' | 'D'
type Intro = { accepted: boolean; source: string; durationSeconds: number }
const film: Intro | null = assets.introVideo

const copy = {
  en: ['Listen to Miss Julie','Your turn · Speak in English','Listening back…','Try again','Start lesson','Check voice access','Unit check complete','Speak in English','Allow microphone access'],
  hi: ['मिस जूली को सुनो','अपनी बारी · अंग्रेज़ी में बोलो','सुन रही हूँ…','फिर से बोलो','पाठ शुरू करें','आवाज़ जाँचें','अभ्यास पूरा हुआ','अंग्रेज़ी में बोलो','माइक की अनुमति दो'],
  mr: ['मिस जुलीचे ऐक','तुझी पाळी · इंग्रजीत बोल','ऐकत आहे…','पुन्हा बोल','धडा सुरू करा','आवाज तपासा','सराव पूर्ण झाला','इंग्रजीत बोल','माइकची परवानगी दे'],
}

export default function LevelExperience({division}: LevelExperienceProps & {division?:Division}) {
  return <StaffCurriculumPreviewGuard grade={6} division={division}>
    <Storybook key={division} division={division} intro={film}/>
  </StaffCurriculumPreviewGuard>
}

export function Storybook({division,intro,studentCursor,teachingOnly=false}:{teachingOnly?:boolean;studentCursor?:number;division?:Division;intro:Intro|null}) {
  const [garden,setGarden]=useState(false)
  const [skipped,setSkipped]=useState(false)
  const [watched,setWatched]=useState(false)
  const [index,setIndex]=useState(studentCursor??0)
  const {locale}=useLanguage()
  const t=copy[locale]
  const card=cards[index]
  const playing=!!intro?.accepted && !watched
  const voice=useStoryVoice(card.id,locale,studentCursor===undefined?'staff':'student',undefined,!playing&&!garden)
  const {phase,available,availabilityFailed,problem}=voice
  const auto=useRef(true)
  const last=index===(teachingOnly?cards.findIndex(c=>!c.model):cards.length)-1
  const done=last && phase==='feedback'
  const retry=phase==='retry'||phase==='error'||availabilityFailed
  const gesture=problem==='permission' && !voice.message
  const listening=phase==='listening'
  const feedback=voice.messageKind==='feedback'
  const disabledMessage={
    en:'Staff voice is disabled. Ask your administrator to enable it.',
    hi:'स्टाफ़ वॉइस बंद है। व्यवस्थापक से इसे चालू करने को कहें।',
    mr:'स्टाफ व्हॉइस बंद आहे. प्रशासकांना ती सुरू करण्यास सांगा.',
  }
  const status=voice.staffVoiceDisabled?disabledMessage[locale]:done?(teachingOnly?'Teaching practice saved':t[6]):availabilityFailed||problem==='service'?t[5]:problem==='permission'?
    gesture?t[0]:t[8]:listening?t[1]:phase==='thinking'?t[2]:feedback?voice.message:retry?t[3]:t[0]

  useEffect(()=>{auto.current=true},[locale,index,playing,garden])
  useEffect(()=>{
    const resume=()=>{
      if(document.hidden){auto.current=true;return}
      if(!garden && !playing && auto.current && available && phase==='idle' && navigator.onLine){
        auto.current=false
        void voice.start('practice',false)
      }
    }
    resume()
    document.addEventListener('visibilitychange',resume)
    return ()=>document.removeEventListener('visibilitychange',resume)
  },[available,phase,playing,garden,voice])
  useEffect(()=>{
    if(phase!=='feedback'||last)return
    const timer=window.setTimeout(()=>setIndex(i=>i+1),1000)
    return ()=>window.clearTimeout(timer)
  },[phase,index,last])

  if(playing && intro)return <StudentFilm source={intro.source} duration={intro.durationSeconds}
    finish={async()=>setWatched(true)}/>
  return <main className={garden?s.outdoors:s.retelling} data-phase={phase}>
    <header className={s.toolbar}>
      {studentCursor!==undefined ? <Link href="/student/levels"><Sprout/>My Garden</Link> :
        <button onClick={()=>setGarden(!garden)} aria-expanded={garden}><Sprout/>My Garden</button>}
      <div><b>Class 6 · Level 1</b><span>Staff preview{!intro?.accepted?' · Intro pending':''}</span></div>
      <fieldset disabled={phase==='feedback'&&!done}><LanguageSelector/></fieldset>
    </header>
    {garden ? <GardenMap onPreview={()=>setGarden(false)}/> : <div className={s.stage}>
      <aside className={s.actor}>
        <JulieGardenActor phase={phase} pointing={phase==='idle'}/>
        <div className={s.podium} aria-hidden="true"><BookOpen/></div>
      </aside>
      <section className={s.board} aria-label="Story Retelling">
        <div className={s.heading}><strong>Story Retelling</strong><span>{index+1} / {cards.length}</span></div>
        <article key={card.id} className={s.card}>
          <River art={card.art}/>
          <h1>{card.title}</h1>
          <p>{card.en}</p>
          {card.model && <blockquote lang="en">{card.model}</blockquote>}
        </article>
        <footer className={s.voice}>
          <div className={s.indicator}>{listening?<Mic/>:phase==='feedback'?<Check/>:<Volume2/>}</div>
          <div role="status">{done&&skipped?'Rehearsal finished · Some practice skipped':status}
            {listening && <div className={s.wave} aria-hidden="true">{voice.levels.map((v,i)=><i key={i} style={{height:4+v*15}}/>)}</div>}
          </div>
          {studentCursor===undefined && phase==='retry' && !!card.model && !last && voice.failedAttempts>=3 && <button onClick={()=>{setSkipped(true);setIndex(i=>i+1)}}>{locale==='mr'?'वगळा':locale==='hi'?'छोड़ें':'Skip'}</button>}
          {retry && !voice.staffVoiceDisabled && <button type="button" onClick={()=>{
            if(availabilityFailed){auto.current=true;voice.recheck()}
            else void voice.start('practice',false)
          }}><RotateCcw size={16}/>{gesture?t[4]:t[3]}</button>}
        </footer>
      </section>
    </div>}
  </main>
}

function River({art}:{art:number}) {
  return <svg viewBox="0 0 480 180" role="img" aria-label={['A boy by the river','A fish tangled in a net','The fish swims free','The river at sunset'][art]}>
    <rect width="480" height="180" rx="22" fill="#ffdda1"/>
    <circle cx="360" cy="54" r="40" fill="#fff7cc"/>
    <path d="M0 72 Q80 -22 215 75 Q320 24 480 60V150H0" fill="#75ac91"/>
    <path d="M0 100 Q100 4 240 96 Q400 40 480 88V160H0" fill="#24675e"/>
    <path d="M0 102H480V157Q480 180 458 180H22Q0 180 0 158" fill="#399da9"/>
    <path d="M0 88Q300 110 190 133L0 166" fill="#aac960"/>
    <g stroke="#283451" strokeLinecap="round" strokeWidth="9" fill="none">
      <path d="M126 88l-9 30m15-30 13 30"/>
      <path d="M130 64l-23 23m23-23 33 13" stroke="#9e5536"/>
      <path d="M130 61v25" stroke="#f37242" strokeWidth="26"/>
      <circle cx="132" cy="41" r="15" fill="#c27a50" stroke="none"/>
      <path d="M117 43Q112 13 147 30L116 36" fill="#283451"/>
      <circle cx="141" cy="41" r="2" strokeWidth="1" fill="#283451"/>
    </g>
    <path d="M242 114h56m55 40h67m-198 8h47m123-47h50" stroke="#aff1e5" strokeWidth="4" strokeLinecap="round"/>
    {(art===1||art===2)&&<g className={s.fish}>
      <path fill="#ffaf47" d="M287 120l28 15-28 15z"/>
      <ellipse cx="327" cy="135" rx="28" ry="15" fill="#ff8345"/>
      <circle cx="342" cy="132" r="3" fill="#23365a"/>
    </g>}
    {art===1&&<path d="M163 77L290 110H368L348 162H298L290 110M304 110L340 162M328 110L356 143M352 110L306 162M328 110L296 146" fill="none" stroke="#43355c" strokeWidth="3"/>}
  </svg>
}
