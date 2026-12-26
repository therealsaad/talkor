'use client'

import { ReviewVoiceControls } from '../../../ReviewVoiceControls'

import Link from 'next/link'
import { useCallback, useEffect, useState, useRef } from 'react'
import { useAuth } from '@/components/auth/auth-provider'
import { LanguageSelector, useLanguage } from '@/components/i18n/language-provider'
import { spokenLevelPlan } from '../../../spoken-curriculum-registry'
import { canShowModel, initialStoryState, storyTransition } from '../../../story-state'
import { Mic } from 'lucide-react'
import sequence from '../../../../../../backend/src/curriculum/spoken-v2/greetings-turns.json'
import { useStoryVoice, type StoryVoicePhase } from '../../../use-story-voice'
import { JulieGardenActor } from '../../../JulieGardenActor'
import { class2ReplayContinueHref } from '../class2-replay-navigation'
import draft from './greetings-draft.json'
import s from './greetings.module.css'

const plan = spokenLevelPlan(draft.levelId)!
const copy = {
  en: ['Week', 'Session', 'Try saying', 'Try again slowly.', 'Lovely work!', 'Your turn. Take your time.', 'Choose a word to practise.', 'Think first. Speak in English.'],
  hi: ['सप्ताह', 'सत्र', 'बोलकर देखो', 'धीरे से फिर कोशिश करो।', 'बहुत अच्छे!', 'अब तुम बोलो। जल्दी नहीं है।', 'अभ्यास के लिए शब्द चुनो।', 'पहले सोचो। अंग्रेज़ी में बोलो।'],
  mr: ['आठवडा', 'सत्र', 'म्हणून बघ', 'हळूच पुन्हा प्रयत्न कर.', 'खूप छान!', 'आता तू बोल. घाई नाही.', 'सरावासाठी शब्द निवड.', 'आधी विचार कर. इंग्रजीत बोल.'],
}
const poses = {
  Teach: 'idle', Model: 'speaking', Listen: 'listening', Think: 'thinking',
  Praise: 'feedback', Retry: 'retry',
} as const satisfies Record<string, StoryVoicePhase>
type Mode = keyof typeof poses

const movie = '/lessons/spoken-v2/class-02/level-01/greetings-and-manners-introduction.mp4'

type StaffFilmProps = { source?: string; title?: string; finish: () => void }

export function Introduction(props: StaffFilmProps & { mapHref?: string }) {
  const [status, setStatus] = useState<'loading'|'ready'|'error'>('loading')
  const {source = movie, title = 'Greetings and Manners', finish} = props
  return <section className={s.film}>
    <h1>{title}</h1>
    <video className={s.video} src={source} lang="en" aria-label="English introduction"
      controls playsInline preload="auto" onEnded={finish}
      onWaiting={() => setStatus('loading')} onCanPlay={() => setStatus('ready')}
      onPlaying={() => setStatus('ready')} onError={() => setStatus('error')} />
    <footer>
      <span role="status">{status === 'loading' ? 'Loading introduction…' :
        status === 'error' ? 'Video unavailable. Reload to retry.' : 'English introduction'}</span>
      {props.mapHref && <Link className={s.back} href={props.mapHref}>Learning Map</Link>}
      <button onClick={finish}>Preview teaching →</button>
    </footer>
  </section>
}

export function GreetingsPreview() {
  const { status, role } = useAuth()
  if (status !== 'authenticated' || (role !== 'TEACHER' && role !== 'SCHOOL_ADMIN')) return null
  return <Classroom />
}

const cues = {
  en: ['Practise speaking','Preparing…','Miss Julie is speaking','Your turn! Speak in English.','Processing','Correct!','Try Again','Stop','No speech heard.','Allow microphone access and check your device.','Audio or recognition unavailable.','Staff voice unavailable.','Practice reviewed · no score saved','Check voice access'],
  hi: ['बोलने का अभ्यास','तैयारी हो रही है…','मिस जूली बोल रही हैं','सुन रही हूँ','जाँच जारी है','सही है!','फिर कोशिश करो','रोकें','आवाज़ नहीं आई।','माइक्रोफ़ोन की अनुमति और उपकरण जाँचें।','आवाज़ या पहचान उपलब्ध नहीं है।','आवाज़ का अभ्यास उपलब्ध नहीं है।','अभ्यास समाप्त · अंक सहेजे नहीं गए','फिर जाँचें'],
  mr: ['बोलण्याचा सराव','तयारी सुरू आहे…','मिस जुली बोलत आहेत','ऐकत आहे','तपासत आहे','बरोबर!','पुन्हा प्रयत्न कर','थांबा','आवाज आला नाही.','मायक्रोफोनची परवानगी आणि उपकरण तपासा.','आवाज किंवा ओळख उपलब्ध नाही.','आवाजाचा सराव उपलब्ध नाही.','सराव संपला · गुण जतन केले नाहीत','पुन्हा तपासा'],
}
const providerNotice = {
  en:'Voice setup needed. Ask your administrator to configure Sarvam and Azure.',
  hi:'आवाज़ के लिए प्रशासक से Sarvam और Azure सेट करने को कहें।',
  mr:'आवाजासाठी प्रशासकांना Sarvam आणि Azure सेट करायला सांगा.',
}
const modes: Record<StoryVoicePhase, Mode> = {
  idle:'Teach', loading:'Think', speaking:'Model', listening:'Listen', thinking:'Think',
  feedback:'Praise', retry:'Retry', error:'Retry',
}

type Position = {index:number;part:number}
const pictures = [[0],[1],[2],[3,4,4],[5],[6],[7],[8,9],[0,10,11],[7],[0],[0,6],[0,4]]
export function StudentFilm({finish,source=movie,duration=90,mapHref}:{finish:()=>Promise<void>;source?:string;duration?:number;mapHref?:string}) {
  const ref=useRef<HTMLVideoElement>(null)
  const playedThrough=useRef(0)
  const [resume,setResume]=useState(false)
  const [error,setError]=useState(false)
  const [loading,setLoading]=useState(true)
  const play=useCallback(()=>{
    const v=ref.current
    if(v)void v.play().then(()=>setResume(false)).catch(()=>setResume(true))
  },[])
  useEffect(()=>{play()},[play])
  useEffect(()=>()=>{const video=ref.current;if(video){video.pause();video.removeAttribute('src');video.load()}},[])
  return <section className={s.cinema}>
    {mapHref && <Link className={s.back} href={mapHref}>Learning Map</Link>}
    <video ref={ref} className={s.video} controls={false} playsInline disablePictureInPicture disableRemotePlayback
      tabIndex={-1} src={source} lang="en" aria-label="English introduction" preload="auto"
      onContextMenu={e=>e.preventDefault()} onKeyDown={e=>e.preventDefault()} onWaiting={()=>setLoading(true)}
      onPlaying={()=>{setResume(false);setLoading(false)}} onError={()=>setError(true)}
      onPause={e=>{
        const video=e.currentTarget
        if(!video.ended&&video.currentTime>0)play()
      }}
      onSeeking={e=>{
        const video=e.currentTarget
        if(Math.abs(video.currentTime-playedThrough.current)>.5)video.currentTime=playedThrough.current
      }}
      onTimeUpdate={e=>{
        const video=e.currentTarget
        if(!video.seeking&&!video.paused)playedThrough.current=video.currentTime
      }}
      onRateChange={e=>{if(e.currentTarget.playbackRate!==1)e.currentTarget.playbackRate=1}}
      onEnded={e=>{
        const v=e.currentTarget
        const played=v.played
        const gapless=Array.from({length:Math.max(0,played.length-1)},(_,i)=>
          played.start(i+1)-played.end(i)).every(gap=>gap<=.25)
        if(!v.ended||!Number.isFinite(v.duration)||v.duration<duration-.1||played.length===0||played.start(0)>.15||
          played.end(played.length-1)<v.duration-.2||!gapless){
          setError(true);return
        }
        void finish().catch(()=>setError(true))
      }}/>
    {error?<button onClick={()=>location.reload()}>Reload introduction</button>:
      resume?<button onClick={play}>Start introduction</button>:loading?<p role="status">Loading introduction…</p>:null}
  </section>
}

export function Classroom({student=false,position,watched=false,finishFilm,replay=false}:{
  student?:boolean;position?:Position;watched?:boolean;finishFilm?:()=>Promise<void>;replay?:boolean
}={}) {
  const { locale } = useLanguage()
  const [intro, setIntro] = useState(!watched)
  const [state, setState] = useState({...initialStoryState,index:position?.index??0})
  const [part, setPart] = useState(position?.part??0)
  const step = draft.sessions[state.index]
  const turns = sequence[state.index].turns
  const turn = turns[part]
  const guided = canShowModel(step)
  const lesson = guided && 'teach' in turn ? turn : null
  const id = step.id + (part ? '-t'+part : '')
  const voice = useStoryVoice(id, locale, student?'student':'staff', undefined, !intro)
  const {phase, available, availabilityFailed, problem, providerMissing, start} = voice
  const text = cues[locale]
  const busy = ['loading','speaking','listening','thinking'].includes(phase)
  const correct = phase==='feedback'
  const last = state.index===draft.sessions.length-1 && part===turns.length-1
  const retry = phase==='retry'||phase==='error'
  const label = phase==='loading'?1:phase==='speaking'?2:phase==='listening'?3:phase==='thinking'?4:
    correct?(last?12:5):retry?6:0

  function open(index: number) {
    voice.stop()
    setIntro(index === -1)
    if (index >= 0 && index !== state.index) {
      setPart(0)
      setState(storyTransition(state, {type:'JUMP', index}, draft.sessions))
    }
  }

  const startedTurn = useRef<string | null>(null)
  useEffect(() => {
    if (!student || intro || !available || phase !== 'idle' || startedTurn.current === id || document.hidden) return
    startedTurn.current = id
    void start('practice', false)
  }, [student, intro, available, phase, id, start])

  // Student feedback is acknowledged by the server before the cursor moves.
  useEffect(() => {
    if (!available || (!correct && !voice.skipped) || last || intro) return
    function advance() {
      if (document.hidden) {
        document.addEventListener('visibilitychange', advance, {once:true})
        return
      }
      if (part+1 < turns.length) {
        setState(old => ({...old,selected:null}))
        setPart(part+1)
      } else {
        setState(old => storyTransition(old,{type:'NEXT'},draft.sessions))
        setPart(0)
      }
    }
    const timer = window.setTimeout(advance, 1250)
    return () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', advance) }
  }, [available, correct, voice.skipped, intro, last, part, turns.length, locale, id])

  const picture=guided?pictures[state.index]?.[part]:undefined
  if(student&&replay&&last&&correct)return <main className={s.page}>
    <h1>Replay complete</h1>
    <p>Your original Class 2 progress and rewards are unchanged.</p>
    <Link href="/student/levels">Return to Learning Map</Link>
    <Link href={class2ReplayContinueHref()}>Continue Learning</Link>
  </main>
  return <main className={s.page}>
    <header>
      {student?<><strong>Class 2 · Level 1</strong><Link className={s.back} href="/student/levels">Learning Map</Link></>:<> <Link href="/school/curriculum-map?curriculum=spoken-v2">← Curriculum</Link>
      <Link className={s.back} href="/school/teacher-dashboard#class2-learning-map">Learning Map</Link>
      <strong>Staff preview · No scores or saved progress</strong></>}
      <LanguageSelector />
    </header>
    {intro && student ? <StudentFilm mapHref="/student/levels" finish={async()=>{await finishFilm!();setIntro(false)}}/> : intro ? <Introduction mapHref="/school/teacher-dashboard#class2-learning-map" finish={() => open(state.index)} /> :
    <section className={s.stage}>
      <div className={s.scene}>
        <Entrance />
        <ClassroomJulie pose={modes[phase]} />
      </div>
      <div className={s.card}>
        <div className={s.visual}>
        {picture!==undefined&&<div key={id} className={s.picture} role="img" aria-label={turn.question}
          style={{backgroundPosition:(picture%4)*100/3+'% '+Math.floor(picture/4)*50+'%'}}/>}
        </div>
        <small>CLASS 2　/　LEVEL 1　 ·　{draft.standard}</small>
        <h1>{plan.title[locale]}</h1>
        {!student&&<label className={s.picker}>{copy[locale][0]} {step.week} · {step.minutes} min
          <select aria-label={copy[locale][1]} value={state.index} onChange={e => open(Number(e.target.value))}>
            {draft.sessions.map((a,i) => <option key={a.id} value={i}>{i+1}. {a.title}</option>)}
          </select>
        </label>}
        <section key={id} className={s.lesson} data-phase={phase}>
          <small>MISS JULIE · {part+1}/{turns.length}</small>
          {lesson && <strong className={s.target} lang="en">{turn.model}</strong>}
          {lesson && <p className={s.teach}>{lesson.teach[locale]}</p>}
          <h2 lang="en">{turn.question}</h2>
          {locale!=='en' && <p lang={locale}>{turn[locale]}</p>}
          {lesson && <ol className={s.answers} lang="en">
            {lesson.options.map((answer,i) =>
              <li key={answer}><span aria-hidden>{i+1}</span>{answer}</li>)}
          </ol>}
          <div className={s.dock} role="status">
            <strong>{providerMissing?providerNotice[locale]:availabilityFailed?text[11]:!available?text[1]:text[label]}</strong>
            {voice.messageKind==='feedback' && phase!=='error' && <div lang={voice.messageLocale}>{voice.message} <span lang="en">{voice.englishReturn}</span></div>}
            {retry && problem && <span>{text[problem==='permission'?9:problem==='silence'?8:10]}</span>}
            {phase==='listening' && <div className={s.wave} aria-hidden>
              {voice.levels.map((level,i)=><i key={i} style={{height:4+level*30}} />)}
            </div>}
          </div>
          <button className={s.mic} disabled={!availabilityFailed && (!available || (correct&&!last))}
            onClick={() => {
              if (availabilityFailed) voice.recheck()
              else if (busy) voice.stop()
              else void voice.start('practice',false)
            }}>
            <Mic size={23} aria-hidden />{availabilityFailed?text[13]:busy?text[7]:text[0]}
          </button>
          <ReviewVoiceControls locale={locale} voice={voice}/>
          {voice.canSkip&&<button onClick={()=>void voice.skipPractice()}>{locale==='hi'?'??????':locale==='mr'?'????':'Skip'}</button>}
          {retry&&available&&<button className={s.retry} onClick={()=>void voice.start('practice',false)}>{text[6]}</button>}
        </section>
        {!student&&<button className={s.back} onClick={() => open(-1)}>↶ Introduction</button>}
      </div>
    </section>}
  </main>
}

// Keep the outgoing pose mounted while the next transparent clip decodes.
// Different still-image crops would otherwise flash between animated poses.
function ClassroomJulie({ pose }: { pose: Mode | 'Welcome' }) {
  const [visible, setVisible] = useState(pose)
  const layers = visible === pose ? [visible] : [visible, pose]

  useEffect(() => {
    if (visible === pose) return
    // Autoplay may be blocked. Let the shared actor show its still instead.
    const fallback = window.setTimeout(() => setVisible(pose), 1200)
    return () => window.clearTimeout(fallback)
  }, [pose, visible])

  return <div className={s.julie}>
    {layers.map(layer => {
      const pending = layer !== visible
      return <div key={layer} className={s.poseLayer} aria-hidden={pending}
        onPlaying={() => { if (pending) setVisible(layer) }}
        onLoad={() => {
          if (pending && window.matchMedia('(prefers-reduced-motion: reduce)').matches) setVisible(layer)
        }}>
        <JulieGardenActor phase={layer === 'Welcome' ? 'idle' : poses[layer]} pointing={layer === 'Teach'} />
      </div>
    })}
  </div>
}

function Entrance() {
  return <svg className={s.art} viewBox="0 0 500 540" aria-hidden="true">
    <defs>
      <linearGradient id="gmWall" x2="1" y2="1"><stop stopColor="#ffefbf"/><stop offset="1" stopColor="#ffbe86"/></linearGradient>
      <linearGradient id="gmSky" x2="0" y2="1"><stop stopColor="#8cdbf9"/><stop offset="1" stopColor="#fff9cf"/></linearGradient>
      <linearGradient id="gmWood" x2=".7" y2="1"><stop stopColor="#23bcb2"/><stop offset="1" stopColor="#007d85"/></linearGradient>
    </defs>
    <rect width="500" height="540" fill="url(#gmWall)"/>
    <path fill="#7bccc2" d="M0 302H500V452H0z"/><path stroke="#fff6d4" strokeWidth="12" d="M0 302H500"/>
    <path fill="#e69761" d="M0 448H500V540H0z"/>
    <path stroke="#cb7654" strokeWidth="3" d="M0 490H500M80 448L0 530M190 448L160 540M300 448L340 540M420 448L500 530"/>
    <rect x="-30" y="80" width="180" height="196" rx="18" fill="url(#gmSky)" stroke="#fff9e6" strokeWidth="14"/>
    <circle cx="40" cy="132" r="27" fill="#ffda57" stroke="#fff2a4" strokeWidth="8"/>
    <path fill="#80c88c" d="M0 220Q20 164 68 217Q100 163 144 217V269H0Z"/>
    <path stroke="#fff9e6" strokeWidth="9" d="M82 80V276M0 182H150"/>
    <path fill="#fff9ce" opacity=".34" d="M0 197L148 94L500 425V540H340Z"/>
    <rect x="194" y="62" width="274" height="396" rx="26" fill="#ab6152"/>
    <rect x="187" y="53" width="274" height="400" rx="24" fill="#fffbeb"/>
    <rect x="202" y="69" width="244" height="384" rx="14" fill="url(#gmWood)"/>
    <rect x="229" y="101" width="190" height="149" rx="32" fill="#075e69"/>
    <rect x="237" y="109" width="174" height="133" rx="25" fill="url(#gmSky)"/>
    <path d="M324 109V242M237 175H411" stroke="#138989" strokeWidth="9"/>
    <rect x="252" y="223" width="145" height="50" rx="15" fill="#ffda70" stroke="#fff8d7" strokeWidth="5"/>
    <text x="325" y="256" fontSize="23" fontWeight="900" textAnchor="middle" fill="#604025">CLASS 2</text>
    <rect x="241" y="310" width="155" height="114" rx="18" fill="#087981" stroke="#38b6aa" strokeWidth="5"/>
    <circle cx="417" cy="299" r="16" fill="#93583e"/><circle cx="415" cy="294" r="14" fill="#ffcd58"/><circle cx="410" cy="289" r="5" fill="#fff2c7"/>
    <path d="M211 454H435L468 502H182Z" fill="#ec7366" stroke="#fff1c6" strokeWidth="5"/>
    <path d="M0 6Q240 102 500 4" stroke="#945843" strokeWidth="3" fill="none"/>
    {['#ff7771','#ffc342','#159d99','#896fdf','#ff7771','#ffc342','#159d99','#896fdf','#ff7771'].map((fill,i)=>
      <path key={i} transform={'translate('+(i*54+12)+' '+(53-2.25*(i-4)**2)+')'} d="M0 0L19 34L38 0Z" fill={fill}/>)}
  </svg>
}
