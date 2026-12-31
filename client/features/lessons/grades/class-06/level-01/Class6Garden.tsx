import { ArrowLeft, Check, Lock, Play, RotateCcw, Sprout } from 'lucide-react'
import Link from 'next/link'
import type { StudentCurriculumUnit } from '@/services/curriculum-service'
import { spokenGradePlan } from '../../../spoken-curriculum-registry'
import s from './retelling.module.css'

// Only server-published spoken units can supply actions. A legacy unit at the
// same ordinal must never unlock a spoken story or become its replay target.
export function Class6Garden({units}:{units:StudentCurriculumUnit[]}) {
  return <main className={[s.outdoors,s.student].join(' ')}>
    <header className={s.toolbar}><Link href="/student/home"><ArrowLeft/>Home</Link></header>
    <GardenMap units={units}/>
  </main>
}

export function GardenMap({units=[],onPreview}:{
  units?: StudentCurriculumUnit[]
  onPreview?: () => void
}) {
  let previousComplete = true
  const rows = spokenGradePlan(6)?.levels.map((level,index) => {
    const unit = units.find(u => u.curriculumVersion === level.id &&
      Number(u.unitNumber) === index+1 && u.availability === 'PUBLISHED')
    const first = unit?.lessons.find(lesson => lesson.order === 1) ?? unit?.lessons[0]
    const completed:boolean = previousComplete && !!first && unit?.status === 'COMPLETED'
    const current = previousComplete && !!first && unit?.status === 'CURRENT'
    const saved = previousComplete && !!first && !!unit?.teachingSaved
    const replay = saved && index===1
    previousComplete = completed || (saved && index===0)
    const preview = onPreview && index === 0
    const active = current || preview
    const content = <>
      <span className={s.coin}>{index+1}
        <i>{completed || saved ? <Check/> : active ? <Play/> : <Lock aria-label="Locked"/>}</i>
      </span>
      <span className={s.label}>{level.title.en}</span>
      {(saved || completed || active) && <span className={s.action}>
        {saved ? replay ? 'Replay' : 'Practice saved' : completed ? <><RotateCcw/>Review</> : preview ? 'Preview' : 'Continue'}
      </span>}
    </>
    const style = completed || saved ? s.completed : active ? s.current : s.locked
    return <li key={level.id} className={style}>
      {(completed || replay) && first ? <Link href={'/student/lesson/'+encodeURIComponent(first.id)}>{content}</Link>
        : current ? <Link href="/student/continue">{content}</Link>
        : <button disabled={!preview} onClick={preview ? onPreview : undefined}>{content}</button>}
    </li>
  })
  return <section className={s.garden} aria-label="Class 6 levels">
    <h1><Sprout/>My Garden</h1>
    <p>Class 6{onPreview && ' · Staff preview'}</p>
    <div className={s.trail}>
      <svg viewBox="0 0 1000 500" preserveAspectRatio="none" aria-hidden="true">
        <path d="M-80 460 Q40 460 125 380 Q220 320 375 345 T625 380 Q750 400 875 345 C1000 250 1000 120 875 110 S750 185 625 140 S480 70 375 110 S210 178 125 140 Q40 100 -40 105"/>
      </svg>
      <svg viewBox="0 0 400 800" preserveAspectRatio="none" aria-hidden="true">
        <path d="M-20 760 Q30 700 100 700 L300 700 C402 700 402 500 300 500 H100 C-2 500 -2 300 100 300 H300 C402 300 402 100 300 100 H100 Q20 100 -20 48"/>
      </svg>
      <ol>{rows}</ol>
    </div>
  </section>
}
