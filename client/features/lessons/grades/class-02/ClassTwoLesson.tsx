'use client'

import { ReviewVoiceControls } from '../../ReviewVoiceControls'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, House, Blocks, Mic, RotateCcw, Square } from 'lucide-react'
import { useAuth } from '@/components/auth/auth-provider'
import { LanguageSelector, useLanguage } from '@/components/i18n/language-provider'
import { JulieGardenActor } from '../../JulieGardenActor'
import { useStoryVoice } from '../../use-story-voice'
import { Introduction, StudentFilm } from './level-01/GreetingsPreview'
import { class2ReplayContinueHref } from './class2-replay-navigation'
import styles from './level-02/home.module.css'


const copy = {
  en: {
    preview:'Staff preview', scene:'Preview scene', start:'Practise speaking',
    idle:'Listen to Miss Julie, then repeat.', loading:'Getting ready…', speaking:'Miss Julie is speaking',
    listening:'Your turn. Speak in English.', thinking:'Listening back…', feedback:'Perfect! Well done!',
    retry:'Try Again', stop:'Stop', silence:'I didn’t hear you. Try speaking a little louder.',
    permission:'Allow microphone access, then try again.', service:'Audio unavailable. Please try again.',
    offline:'Voice service unavailable', check:'Check voice', done:'Preview complete', independent:'Speak in your own words',
  },
  hi: {
    preview:'स्टाफ़ पूर्वावलोकन', scene:'दृश्य', start:'बोलने का अभ्यास',
    idle:'मिस जूली को सुनो, फिर दोहराओ।', loading:'तैयारी हो रही है…', speaking:'मिस जूली बोल रही हैं',
    listening:'अब अंग्रेज़ी में बोलो।', thinking:'जवाब सुन रही हूँ…', feedback:'शाबाश!',
    retry:'फिर कोशिश करो', stop:'रुको', silence:'आवाज़ नहीं आई। थोड़ा ज़ोर से बोलो।',
    permission:'माइक्रोफ़ोन की अनुमति देकर फिर कोशिश करो।', service:'आवाज़ उपलब्ध नहीं है। फिर कोशिश करो।',
    offline:'आवाज़ सेवा उपलब्ध नहीं है', check:'आवाज़ जाँचें', done:'पूर्वावलोकन पूरा हुआ', independent:'अपने शब्दों में बोलो',
  },
  mr: {
    preview:'कर्मचारी पूर्वदृश्य', scene:'दृश्य', start:'बोलण्याचा सराव',
    idle:'मिस ज्यूलीचे ऐक, मग पुन्हा म्हण.', loading:'तयारी सुरू आहे…', speaking:'मिस ज्यूली बोलत आहेत',
    listening:'आता इंग्रजीत बोल.', thinking:'उत्तर ऐकत आहे…', feedback:'शाबास!',
    retry:'पुन्हा प्रयत्न कर', stop:'थांब', silence:'आवाज आला नाही. जरा मोठ्याने बोल.',
    permission:'मायक्रोफोनला परवानगी देऊन पुन्हा प्रयत्न कर.', service:'आवाज उपलब्ध नाही. पुन्हा प्रयत्न कर.',
    offline:'आवाज सेवा उपलब्ध नाही', check:'आवाज तपासा', done:'पूर्वदृश्य पूर्ण झाले', independent:'स्वतःच्या शब्दांत सांग',
  },
}

type Card = {word:string; scene:string; en:string; hi:string; mr:string; model:string|null}
type Lesson = {
  level: 2 | 3
  title: string
  movie: string | null
  duration?: number
  cards: Card[]
  scene: (card: Card, index: number, last: boolean) => React.ReactNode
  theme?: string
}
const pending = {en:'Introduction video pending', hi:'परिचय वीडियो जल्द आएगा', mr:'परिचयाचा व्हिडिओ लवकरच येईल'}

export function StaffLesson({lesson}:{lesson:Lesson}) {
  const { status, role } = useAuth()
  if (status !== 'authenticated' || (role !== 'TEACHER' && role !== 'SCHOOL_ADMIN')) return null
  return <ClassTwoLesson key={lesson.level} lesson={lesson}/>
}

export function ClassTwoLesson({lesson,student=false,cursor=0,replay=false}:{lesson:Lesson;student?:boolean;cursor?:number;replay?:boolean}) {
  const {level,title,movie,cards} = lesson
  const SymbolIcon = level === 3 ? Blocks : House
  const [film,setFilm] = useState(!student && !!movie)
  const { locale } = useLanguage()
  const t = copy[locale]
  const [index, setIndex] = useState(cursor)
  const card = cards[index]
  const id = 'spoken-v2-g02-l0' + level + '-s' + String(index + 1).padStart(2, '0')
  const voice = useStoryVoice(id, locale, student?'student':'staff', undefined, !film)
  const { available, phase, availabilityFailed, problem } = voice
  const last = index === cards.length - 1
  const busy = ['speaking','loading','listening','thinking'].includes(phase)
  const retry = phase === 'retry' || phase === 'error'
  const autoplay = useRef(student)
  const narratePreview = useRef(false)
  const start = useRef(voice.start)
  useEffect(() => { start.current = voice.start })

  const advanced = useRef<string | null>(null)
  // Only a completed feedback clip can start the next teaching turn.
  useEffect(() => {
    if (phase !== 'feedback' && !voice.skipped) { advanced.current = null; return }
    if (last || advanced.current) return
    advanced.current = id
    autoplay.current = true
    setIndex(index + 1)
  }, [id, index, phase, last, locale, voice.skipped])

  useEffect(() => {
    if (availabilityFailed) autoplay.current = false
    if (available && phase === 'idle' && autoplay.current) {
      autoplay.current = false
      const mode = narratePreview.current ? 'listen' : 'practice'
      narratePreview.current = false
      void start.current(mode, false)
    }
  }, [available, availabilityFailed, phase, id])

  if (student&&replay&&last&&phase==='feedback') return <main className={styles.room}>
    <h1>Replay complete</h1>
    <p>Your original Class 2 progress and rewards are unchanged.</p>
    <Link href="/student/levels">Return to Learning Map</Link>
    <Link href={class2ReplayContinueHref()}>Continue Learning</Link>
  </main>
  if (film && movie && lesson.duration) return <StudentFilm source={movie} duration={lesson.duration} mapHref={student?'/student/levels':undefined} finish={async()=>{
    narratePreview.current = true
    autoplay.current = true
    setFilm(false)
  }}/>
  if (film && movie) return <Introduction source={movie} title={title} mapHref={student?'/student/levels':'/school/teacher-dashboard#class2-learning-map'} finish={()=>setFilm(false)}/>
  const status = availabilityFailed ? t.offline : !available ? t.loading :
    retry && problem ? t[problem] : voice.messageKind === 'feedback' && voice.message ? voice.message :
    phase === 'error' ? t.service : phase === 'idle' && last ? t.independent : t[phase]
  const label = availabilityFailed ? t.check : busy ? t.stop : retry ? t.retry :
    phase === 'feedback' ? (last && !student ? t.done : t.feedback) : t.start
  const Icon = phase === 'listening' ? Mic : busy ? Square : retry ? RotateCcw : Mic

  return <main className={[styles.room,lesson.theme].join(' ')} data-session-id={id} data-phase={phase}>
    <header className={styles.bar}>
      {!student && <>
      <Link href="/school/curriculum-map?curriculum=spoken-v2" aria-label="Curriculum"><ArrowLeft size={21}/></Link>
      <Link href="/school/teacher-dashboard#class2-learning-map">Learning Map</Link>
      <strong>{t.preview}</strong>
      {movie ? <button onClick={()=>{voice.stop();setFilm(true)}}>Introduction</button>
        : <span data-pending="true">{pending[locale]}</span>}
      <select aria-label={t.scene} value={index} onChange={e => {
        autoplay.current = false
        voice.stop()
        setIndex(Number(e.target.value))
      }}>
        {cards.map((c,i) => <option key={i} value={i}>{i+1}. {c.word}</option>)}
      </select></>}
      {student && <Link href="/student/levels">Learning Map</Link>}
      <LanguageSelector/>
    </header>
    <div className={styles.stage} data-stage="">
      <aside className={styles.teacher}>
        <div className={styles.window} aria-hidden="true"/>
        <div className={styles.julie}><JulieGardenActor phase={phase === 'error' ? 'retry' : phase} fullBody pointing={phase === 'idle'} /></div>
      </aside>
      <section className={styles.board} aria-label={title}>
        <div className={styles.title}><SymbolIcon aria-hidden="true"/> {title}
          <span>{index + 1} / {cards.length}</span>
        </div>
        <div className={styles.lesson} data-lesson="" key={id}>
          {lesson.scene(card,index,last)}
          <div className={styles.words}>
            <small>{last ? t.independent : 'CLASS 2   ·   LEVEL ' + level}</small>
            <h1 lang="en">{card.word}</h1>
            <p lang={locale}>{card[locale]}</p>
            {card.model && <h2 lang="en">{card.model}</h2>}
          </div>
        </div>
        <div className={styles.dock} data-dock="">
          <div role="status">
            {phase === 'listening' && <div className={styles.wave} aria-hidden="true">
              {voice.levels.map((v,i)=><i key={i} style={{height:4+v*28}}/>)}
            </div>}
            {status}
          </div>
          <ReviewVoiceControls locale={locale} voice={voice}/>
          {voice.canSkip&&<button onClick={()=>void voice.skipPractice()}>{locale==='hi'?'??????':locale==='mr'?'????':'Skip'}</button>}
          <button disabled={!availabilityFailed && (!available || phase === 'feedback')}
            onClick={() => {
              if (availabilityFailed) { autoplay.current = true; voice.recheck() }
              else if (busy) voice.stop()
              else void voice.start('practice', false)
            }}>
            <Icon size={23} aria-hidden="true"/>{label}
          </button>
        </div>
      </section>
    </div>
  </main>
}
