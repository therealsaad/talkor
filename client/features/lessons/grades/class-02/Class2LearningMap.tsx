'use client'

import Link from 'next/link'
import { Check, LockKeyhole, Play, Sparkles } from 'lucide-react'
import type { StudentCurriculumUnit } from '@/services/curriculum-service'
import styles from './class2-learning-map.module.css'

type Mode = 'staff' | 'student'

type ImplementedLevel = {
  number: 1 | 2 | 3
  title: string
  description: string
  staffHref: string
  studentHref: string
}

export const CLASS2_IMPLEMENTED_LEVELS: readonly ImplementedLevel[] = [
  {
    number: 1,
    title: 'Greetings and Manners',
    description: 'Practise greetings, classroom manners and confident introductions.',
    staffHref: '/school/spoken-v2/story/spoken-v2-g02-l01',
    studentHref: '/student/greetings',
  },
  {
    number: 2,
    title: 'My Home',
    description: 'Describe rooms, objects and everyday things at home.',
    staffHref: '/school/spoken-v2/story/spoken-v2-g02-l02',
    studentHref: '/student/my-home',
  },
  {
    number: 3,
    title: 'Toys and Play',
    description: 'Talk about favourite toys and describe how you play.',
    staffHref: '/school/spoken-v2/story/spoken-v2-g02-l03',
    studentHref: '/student/toys-and-play',
  },
] as const

type StudentState = 'completed' | 'in-progress' | 'unlocked' | 'locked'

function studentState(unit: StudentCurriculumUnit | undefined): StudentState {
  if (!unit || unit.status === 'LOCKED' || unit.status === 'UPCOMING') return 'locked'
  if (unit.status === 'COMPLETED') return 'completed'
  return (unit.progress ?? 0) > 0 ? 'in-progress' : 'unlocked'
}

function stateLabel(state: StudentState) {
  if (state === 'completed') return 'Completed'
  if (state === 'in-progress' || state === 'unlocked') return 'Current'
  return 'Locked'
}

export function Class2LearningMap({
  mode,
  units = [],
}: {
  mode: Mode
  units?: readonly StudentCurriculumUnit[]
}) {
  const staff = mode === 'staff'
  const currentLevel = staff ? undefined : CLASS2_IMPLEMENTED_LEVELS.find((level) => {
    const state = studentState(units.find((item) => item.unitNumber === level.number))
    return state === 'unlocked' || state === 'in-progress'
  })
  const continueHref = currentLevel?.studentHref ?? '/student/levels'

  return (
    <section className={styles.map} aria-labelledby="class2-learning-map-title">
      <header className={styles.header}>
        <div>
          <span className={styles.eyebrow}><Sparkles size={14} aria-hidden="true" /> CLASS 2 LEARNING MAP</span>
          <h2 id="class2-learning-map-title">{staff ? 'Preview every implemented level' : 'Your Class 2 learning path'}</h2>
          <p>{staff
            ? 'Open any implemented level directly. Staff previews never change student progress.'
            : 'Complete each level in order. Your progress is saved and unlocked levels remain available after you return.'}</p>
        </div>
        <span className={styles.count}>{CLASS2_IMPLEMENTED_LEVELS.length} implemented levels</span>
      </header>

      <div className={styles.grid}>
        {CLASS2_IMPLEMENTED_LEVELS.map((level) => {
          const unit = units.find((item) => item.unitNumber === level.number)
          const state = staff ? 'unlocked' : studentState(unit)
          const completed = state === 'completed'
          const locked = state === 'locked'
          const href = staff
            ? level.staffHref
            : completed
              ? `${level.studentHref}?mode=replay&returnTo=${encodeURIComponent(continueHref)}`
              : level.studentHref
          const action = staff
            ? `Preview Level ${level.number}`
            : completed
              ? 'Replay Lesson'
              : state === 'in-progress'
                ? 'Continue Learning'
                : 'Continue Learning'

          return (
            <article key={level.number} className={`${styles.card} ${styles[state]}`} aria-label={`Level ${level.number}: ${level.title}, ${staff ? 'preview unlocked' : stateLabel(state)}`}>
              <div className={styles.number} aria-hidden="true">{completed ? <Check size={18} /> : locked ? <LockKeyhole size={18} /> : level.number}</div>
              <div className={styles.copy}>
                <span className={styles.level}>LEVEL {level.number}</span>
                <h3>{level.title}</h3>
                <p>{level.description}</p>
              </div>
              <div className={styles.footer}>
                <span className={styles.state}>{staff ? 'Preview unlocked' : stateLabel(state)}</span>
                {locked ? (
                  <span className={styles.lockedMessage}>Complete Previous Level</span>
                ) : (
                  <Link className={styles.action} href={href}>
                    <Play size={15} aria-hidden="true" /> {action}
                  </Link>
                )}
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}
