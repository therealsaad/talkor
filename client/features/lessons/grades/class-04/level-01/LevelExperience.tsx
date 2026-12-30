'use client'

import { ReviewVoiceControls } from '../../../ReviewVoiceControls'

import {Class4Garden,GardenButton} from '../Class4Garden'
import { useEffect, useRef, useState } from 'react'
import { Check, Mic, RotateCcw, SkipForward, Volume2 } from 'lucide-react'
import { useAuth } from '@/components/auth/auth-provider'
import { LanguageSelector, useLanguage } from '@/components/i18n/language-provider'
import { StaffCurriculumPreviewGuard } from '../../../StaffCurriculumPreviewGuard'
import type { LevelExperienceProps } from '../../../registry'
import { JulieGardenActor } from '../../../JulieGardenActor'
import { useStoryVoice } from '../../../use-story-voice'
import { StudentFilm } from '../../class-02/level-01/GreetingsPreview'
import intro from '../../../../../../backend/src/curriculum/spoken-v2/likes-intro.json'
import { curriculumService } from '@/services/curriculum-service'
import { useRouter } from 'next/navigation'
import cards from '../../../../../../backend/src/curriculum/spoken-v2/likes.json'
import { ClubScene } from './ClubScene'
import styles from './club.module.css'

const labels = {
  en: ['Speak in English', 'Listen to Miss Julie', 'Allow microphone access and try again', 'I didn’t hear you. Try again.', 'Check voice service', 'Practise speaking', 'Try again', 'Your turn', 'Skip word'],
  hi: ['अंग्रेज़ी में बोलो', 'मिस जूली को सुनो', 'माइक की अनुमति दो', 'सुनाई नहीं दिया। फिर बोलो।', 'आवाज़ जाँचें', 'अभ्यास करो', 'फिर कोशिश करो', 'तुम्हारी बारी', 'शब्द छोड़ें'],
  mr: ['इंग्रजीत बोल', 'मिस ज्यूलीचे ऐक', 'माइकची परवानगी दे', 'ऐकू आले नाही. पुन्हा बोल.', 'आवाज तपासा', 'सराव कर', 'पुन्हा प्रयत्न कर', 'तुझी पाळी', 'शब्द वगळा'],
}

const recovery = {
  en: ['Start lesson', 'Connect a microphone', 'Check your microphone', 'Listening for your answer…'],
  hi: ['पाठ शुरू करें', 'माइक जोड़ो', 'माइक जाँचो', 'तुम्हारा जवाब सुन रही हूँ…'],
  mr: ['धडा सुरू करा', 'माइक जोडा', 'माइक तपासा', 'तुझे उत्तर ऐकत आहे…'],
}

function emphasize(line:string,words:string[]) {
  return line.split(/(\b[a-z]+\b)/gi).map((part,i)=>
    words.includes(part.toLowerCase().replace(/s$/,'')) ? <mark key={i}>{part}</mark> : part)
}

export default function LevelExperience({division}: LevelExperienceProps & {division?: 'A' | 'B' | 'C' | 'D'}) {
  const {role,session} = useAuth()
  const previewKey=JSON.stringify([role,session?.school?.id,session?.user?.id,division])
  const [watched,setWatched]=useState<string>()
  const [garden,setGarden]=useState(false)
  return <StaffCurriculumPreviewGuard key={previewKey} grade={4} division={division}>
    {garden ? <Class4Garden student={false} division={division} onReturn={()=>setGarden(false)}/> :
    !intro.accepted || !intro.durationSeconds ? <p>Introduction pending.</p>
      : watched===previewKey ? <OpinionLesson division={division}/>
      : <><StudentFilm source={intro.source} duration={intro.durationSeconds}
          finish={async()=>setWatched(previewKey)}/>
        <GardenButton floating open={()=>setGarden(true)}/></>}
  </StaffCurriculumPreviewGuard>
}

type SkipResult={cursor:number;failedAttempts:number}

export function OpinionLesson({division,student=false,cursor=0,failedAttempts=0,onSkip,onOpenGarden}:{
  division?:string
  student?:boolean
  cursor?:number
  failedAttempts?:number
  onSkip?:(sessionId:string)=>Promise<SkipResult>
  onOpenGarden?:()=>void
}) {
  const {locale}=useLanguage()
  const t=labels[locale]
  const [index,setIndex]=useState(cursor)
  const card=cards[index]
  const id='spoken-v2-g04-l01-s'+String(index+1).padStart(2,'0')
  const [garden,setGarden]=useState(false)
  const voice=useStoryVoice(id,locale,student?'student':'staff',undefined,!garden,false,false,undefined,undefined,failedAttempts)
  const {phase,problem,available,availabilityFailed}=voice
  const [skipPending,setSkipPending]=useState(false)
  const [skipError,setSkipError]=useState('')
  const [device,setDevice]=useState<'missing'|'denied'|'check'>('check')
  const needsGesture=problem==='permission' && !voice.message
  useEffect(()=>{
    if(problem!=='permission'||needsGesture)return
    let active=true
    setDevice('check')
    void (async()=>{
      const permission=await navigator.permissions?.query({name:'microphone' as PermissionName}).catch(()=>undefined)
      if(!active)return
      if(permission?.state==='denied'){setDevice('denied');return}
      const devices=await navigator.mediaDevices?.enumerateDevices().catch(()=>undefined)
      if(active && devices && !devices.some(d=>d.kind==='audioinput'))setDevice('missing')
    })()
    return ()=>{active=false}
  },[problem,needsGesture])
  const auto=useRef(true)
  useEffect(()=>{
    const resume=()=>{
      if(document.hidden){auto.current=true;return}
      if(auto.current&&available&&phase==='idle'){
        auto.current=false
        void voice.start('practice',false)
      }
    }
    document.addEventListener('visibilitychange',resume)
    return ()=>document.removeEventListener('visibilitychange',resume)
  },[available,phase,voice])
  useEffect(()=>{setIndex(cursor);auto.current=true},[cursor])
  useEffect(()=>{auto.current=true},[locale])
  const last=index===cards.length-1
  const router=useRouter()
  useEffect(()=>{
    if(!student || !last || phase!=='feedback')return
    let active=true
    void curriculumService.getNextLesson().then(next=>{
      if(active && next.grade===4 && !next.complete && !next.blocked && next.lessonId && next.activityId){
        router.replace('/student/lesson/'+encodeURIComponent(next.lessonId))
      }
    }).catch(()=>{ /* The saved lesson remains available through the map. */ })
    return ()=>{active=false}
  },[student,last,phase,router])
  const [claim,reason]=card.model?.split(' because ')??[]
  useEffect(()=>{
    if(phase!=='feedback'||last)return
    // Leave the board in place through Julie's encouragement animation.
    const timer=window.setTimeout(()=>{
      auto.current=true
      setIndex(index+1)
    },850)
    return ()=>window.clearTimeout(timer)
  },[phase,index,last])
  useEffect(()=>{
    if(auto.current && available && phase==='idle' && !document.hidden){
      auto.current=false
      void voice.start('practice',false)
    }
  },[available,phase,voice])
  const hints=recovery[locale]
  const retry=availabilityFailed||phase==='error'||phase==='retry'
  const canSkip=phase==='retry'&&card.model!==null&&voice.failedAttempts>=3&&(student?Boolean(onSkip):!last)
  const status=availabilityFailed||problem==='service'?t[4]:problem==='permission'?
    needsGesture?t[1]:device==='denied'?t[2]:device==='missing'?hints[1]:hints[2]:problem==='silence'?t[3]:
    phase==='listening'?t[7]+' · '+t[0]:phase==='thinking'?'…':voice.messageKind==='feedback'?voice.message:t[1]
  if(garden)return <Class4Garden student={student} division={division} onReturn={()=>setGarden(false)}/>
  return <main className={styles.room} data-phase={phase}>
    <header>
      <GardenButton open={()=>{voice.stop();onOpenGarden?onOpenGarden():setGarden(true)}}/>
      <strong>Class 4 · Level 1</strong>
      {!student && <><span>Staff preview</span>
        <select aria-label="Preview prompt" value={index} onChange={e=>{
          voice.stop()
          auto.current=true
          setIndex(Number(e.target.value))
        }}>{cards.map((item,i)=><option key={item.word} value={i}>{i+1}. {item.word}</option>)}</select></>}
      <fieldset disabled={phase==='feedback' && !last}><LanguageSelector/></fieldset>
    </header>
    <div className={styles.stage}>
      <aside>
        <div className={styles.shelf} aria-hidden="true"><i/><i/><i/><i/><i/></div>
        <div className={styles.poster} aria-hidden="true">Aa</div>
        <div className={styles.teacher}><JulieGardenActor phase={phase} fullBody pointing={phase==='idle'}/></div>
        <div className={styles.desk}><strong>Miss Julie</strong></div>
      </aside>
      <section>
        <header><strong>Likes and Dislikes</strong><span>{index+1} / {cards.length}</span></header>
        <progress aria-label="Lesson prompt" value={index+1} max={cards.length}/>
        <article key={index}>
          <div className={styles.art} aria-hidden="true"><ClubScene topic={card.words[0]}/></div>
          <h1>{card.word}</h1>
          <p lang={locale}>{card[locale]}</p>
          {claim && <div className={styles.model} aria-label={reason?'Opinion Builder':'Example'} lang="en">
            <b>{emphasize(claim,card.words)}</b>{reason && <><em>because</em><b>{emphasize(reason,card.words)}</b></>}
          </div>}
        </article>
        <footer>
          {phase==='feedback'?<Check className={styles.success}/>:phase==='listening'?<Mic className={styles.mic}/>:<Volume2/>}
          <div role="status">{skipError || (last && phase==='feedback'?(student?'Practice saved':'Preview complete'):status)}
            {phase==='listening' && <div aria-hidden="true">{voice.levels.map((value,i)=><i key={i} style={{height:4+28*value}}/>)}</div>}
          </div>
          <ReviewVoiceControls locale={locale} voice={voice}/>
          {retry &&
            <button disabled={skipPending||(!availabilityFailed && !available)} onClick={()=>{
              if(availabilityFailed){auto.current=true;voice.recheck()}
              else void voice.start('practice',false)
            }}><RotateCcw size={18}/>{needsGesture?hints[0]:t[6]}</button>}
          {canSkip &&
            <button className={styles.skip} disabled={skipPending} onClick={async()=>{
              if(!student){
                voice.stop()
                auto.current=true
                setIndex(index+1)
                return
              }
              if(!onSkip||skipPending)return
              voice.stop()
              setSkipPending(true)
              setSkipError('')
              try{
                const next=await onSkip(id)
                setIndex(next.cursor)
                auto.current=true
              }catch{
                setSkipError('The word could not be skipped. Please try again.')
              }finally{
                setSkipPending(false)
              }
            }}><SkipForward size={18}/>{skipPending?'Saving…':t[8]}</button>}
        </footer>
      </section>
    </div>
  </main>
}
