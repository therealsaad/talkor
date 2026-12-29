import Link from 'next/link'
import type { StudentCurriculumUnit } from '@/services/curriculum-service'
import { spokenGradePlan } from '../../../spoken-curriculum-registry'
import s from './retelling.module.css'

// Only server-published spoken units can supply actions. A legacy unit at the
// same ordinal must never unlock a spoken story or become its replay target.
export function Class6Garden({units}:{units:StudentCurriculumUnit[]}) {
  let previousComplete = true
  const rows = spokenGradePlan(6)?.levels.map((level,index) => {
    const unit = units.find(u => u.curriculumVersion === level.id &&
      Number(u.unitNumber) === index+1 && u.availability === 'PUBLISHED')
    const first = unit?.lessons.find(lesson => lesson.order === 1) ?? unit?.lessons[0]
    const completed:boolean = previousComplete && !!first && unit?.status === 'COMPLETED'
    const current = previousComplete && !!first && unit?.status === 'CURRENT'
    previousComplete = completed
    const title = (index+1)+'. '+level.title.en
    if (completed && first) return <Link key={level.id} href={'/student/lesson/'+encodeURIComponent(first.id)}>
      {title}<span>Completed · Replay</span></Link>
    if (current) return <Link key={level.id} href="/student/continue">
      {title}<span>{unit?.progress ? 'Resume' : 'Unlocked'}</span></Link>
    return <button key={level.id} disabled>{title}<span>Locked</span></button>
  })
  return <main className={s.retelling}>
    <Link href="/student/home">Back to home</Link>
    <section className={s.garden}><h1>My Garden · Class 6</h1>{rows}</section>
  </main>
}
