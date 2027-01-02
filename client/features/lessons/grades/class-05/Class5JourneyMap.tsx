'use client'

import { useState } from 'react'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import {
  CheckCircle2,
  Lock,
  LogOut,
  Play,
  RotateCcw,
  Sparkles,
  Star,
  User,
  X,
} from 'lucide-react'
import type { StudentCurriculum } from '@/services/curriculum-service'
import styles from './class5-journey-map.module.css'

type MapStop = {
  number: number
  title: string
  theme: string
  x: number
  y: number
  accent: string
  thumbnail?: string
}

const CLASS5_STOPS: readonly MapStop[] = [
  { number: 1, title: 'Describing People', theme: 'Friendship Campus', x: 11, y: 74, accent: '#0ea5e9', thumbnail: '/lessons/class-05/level-01/level-thumbnail.webp' },
  { number: 2, title: 'Health and the Doctor', theme: 'Wellness Clinic', x: 24, y: 48, accent: '#10b981', thumbnail: '/lessons/class-05/level-02/level-thumbnail.webp' },
  { number: 3, title: 'Shopping and Bargaining', theme: 'Bazaar Square', x: 38, y: 72, accent: '#f97316', thumbnail: '/lessons/class-05/level-03/level-thumbnail.webp' },
  { number: 4, title: 'Hobbies and Free Time', theme: 'Creativity Club', x: 52, y: 44, accent: '#ec4899' },
  { number: 5, title: 'My Town', theme: 'City Outlook', x: 66, y: 70, accent: '#8b5cf6' },
  { number: 6, title: 'Jobs and Work', theme: 'Career Plaza', x: 78, y: 42, accent: '#eab308' },
  { number: 7, title: 'Past Events', theme: 'Memory Lane', x: 88, y: 66, accent: '#14b8a6' },
  { number: 8, title: 'Plans and the Future', theme: 'Summit Stage', x: 88, y: 24, accent: '#f43f5e' },
]

// Exact smooth road connecting stops 1 → 2 → 3 → 4 → 5 → 6 → 7 → 8
const ROAD_PATH =
  'M 11 74 C 17 74, 18 48, 24 48 C 31 48, 31 72, 38 72 C 45 72, 45 44, 52 44 C 59 44, 59 70, 66 70 C 72 70, 72 42, 78 42 C 83 42, 83 66, 88 66 C 93 66, 93 24, 88 24'

export function Class5JourneyMap({
  studentName,
  curriculum,
  onLogout,
}: {
  studentName: string
  curriculum: StudentCurriculum | null
  onLogout: () => Promise<void>
}) {
  const router = useRouter()
  const [selectedStop, setSelectedStop] = useState<MapStop | null>(null)

  const unitFor = (levelNumber: number) =>
    curriculum?.units?.find(u => u.unitNumber === levelNumber)

  const statusFor = (levelNumber: number): 'CURRENT' | 'COMPLETED' | 'LOCKED' | 'UPCOMING' => {
    const u = unitFor(levelNumber)
    if (!u) return 'UPCOMING'
    return u.status
  }

  const progressFor = (levelNumber: number) => {
    const u = unitFor(levelNumber)
    return Math.max(0, Math.min(100, Math.round(u?.progress ?? 0)))
  }

  const level1Status = statusFor(1)
  const level1Progress = level1Status === 'COMPLETED' ? 100 : progressFor(1)

  const openLevel = (stop: MapStop) => {
    setSelectedStop(stop)
  }

  const goPlay = (stop: MapStop, replay = false) => {
    setSelectedStop(null)
    if (stop.number === 1) {
      router.push(replay ? '/student/describing-people?mode=replay' : '/student/describing-people')
      return
    }
    if (stop.number === 2) {
      router.push(replay ? '/student/health-and-doctor?mode=replay' : '/student/health-and-doctor')
      return
    }
    if (stop.number === 3 && unitFor(stop.number)?.curriculumVersion === 'spoken-v2-g05-l03') {
      router.push(replay ? '/student/shopping-and-bargaining?mode=replay' : '/student/shopping-and-bargaining')
      return
    }
    const unit = unitFor(stop.number)
    const firstLesson = unit?.lessons?.[0]
    if (firstLesson?.id) {
      router.push(`/student/lesson/${encodeURIComponent(firstLesson.id)}`)
    }
  }

  return (
    <main className={styles.world}>
      <div className={styles.backdrop} aria-hidden="true">
        <Image
          src="/lessons/class-05/level-01/discovery-garden-landscape.webp"
          alt=""
          fill
          sizes="100vw"
          unoptimized
          priority
          className={styles.backdropImg}
        />
        <div className={styles.backdropScrim} />
      </div>

      <header className={styles.hud}>
        <div className={styles.hudBrand}>
          <span className={styles.logoMark}>
            <Sparkles size={18} aria-hidden="true" />
          </span>
          <div>
            <strong>Class 5 Adventure Map</strong>
            <small>Welcome back, {studentName || 'Explorer'} · CEFR A2 · 8 Levels</small>
          </div>
        </div>
        <div className={styles.hudActions}>
          <button
            type="button"
            className={styles.hudBtn}
            onClick={() => router.push('/student/profile')}
          >
            <User size={17} />
            <span>Profile</span>
          </button>
          <button
            type="button"
            className={styles.hudBtn}
            onClick={async () => {
              await onLogout()
              router.replace('/login/student')
            }}
          >
            <LogOut size={17} />
            <span>Exit</span>
          </button>
        </div>
      </header>

      <section className={styles.mapStage} aria-label="Class 5 eight-level learning journey">
        <svg className={styles.pathSvg} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path
            d={ROAD_PATH}
            fill="none"
            stroke="rgba(15,23,42,0.28)"
            strokeWidth="3.6"
            strokeLinecap="round"
          />
          <path
            d={ROAD_PATH}
            fill="none"
            stroke="rgba(255,255,255,0.92)"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d={ROAD_PATH}
            fill="none"
            stroke="url(#c5RoadGrad)"
            strokeWidth="1.2"
            strokeDasharray="1.8 1.8"
            strokeLinecap="round"
          />
          <defs>
            <linearGradient id="c5RoadGrad" x1="0%" y1="100%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#0ea5e9" />
              <stop offset="50%" stopColor="#facc15" />
              <stop offset="100%" stopColor="#ec4899" />
            </linearGradient>
          </defs>
        </svg>

        {CLASS5_STOPS.map(stop => {
          const st = stop.number === 1 ? level1Status : statusFor(stop.number)
          const pct = stop.number === 1 ? level1Progress : progressFor(stop.number)
          const isCompleted = st === 'COMPLETED'
          const isUnlocked = st === 'CURRENT' || st === 'COMPLETED'
          const stars = isCompleted ? 3 : pct >= 66 ? 2 : pct >= 25 ? 1 : 0

          return (
            <button
              key={stop.number}
              type="button"
              className={styles.stopNode}
              data-state={isCompleted ? 'completed' : isUnlocked ? 'current' : 'locked'}
              style={{
                left: `${stop.x}%`,
                top: `${stop.y}%`,
                '--stop-accent': stop.accent,
              } as React.CSSProperties}
              onClick={() => openLevel(stop)}
              aria-label={`Level ${stop.number}: ${stop.title} (${isCompleted ? 'Completed' : isUnlocked ? 'Ready' : 'Coming soon'})`}
            >
              {stop.thumbnail && (
                <div className={styles.stopThumb}>
                  <Image src={stop.thumbnail} alt="" width={120} height={68} unoptimized />
                </div>
              )}
              <div className={styles.stopBadge}>
                {isCompleted ? (
                  <CheckCircle2 size={24} aria-hidden="true" />
                ) : isUnlocked ? (
                  <span>{stop.number}</span>
                ) : (
                  <Lock size={20} aria-hidden="true" />
                )}
              </div>
              <div className={styles.stopCard}>
                <small>Level {stop.number}</small>
                <strong>{stop.title}</strong>
                {isUnlocked ? (
                  <div className={styles.starRow} aria-label={`${stars} of 3 stars`}>
                    {[0, 1, 2].map(i => (
                      <Star
                        key={i}
                        size={13}
                        fill={i < stars ? '#facc15' : 'none'}
                        color={i < stars ? '#eab308' : '#94a3b8'}
                      />
                    ))}
                    <span>{isCompleted ? 'Replay' : `${pct}%`}</span>
                  </div>
                ) : (
                  <span className={styles.soonChip}>{st === 'LOCKED' ? 'Locked' : 'Coming Soon'}</span>
                )}
              </div>
            </button>
          )
        })}
      </section>

      {selectedStop && (() => {
        const st = selectedStop.number === 1 ? level1Status : statusFor(selectedStop.number)
        const pct = selectedStop.number === 1 ? level1Progress : progressFor(selectedStop.number)
        const isCompleted = st === 'COMPLETED'
        const isPlayable = st === 'CURRENT' || st === 'COMPLETED'

        return (
          <div className={styles.modalBackdrop} role="dialog" aria-modal="true" aria-label={`Level ${selectedStop.number}: ${selectedStop.title}`}>
            <div className={styles.modalCard} style={{ '--stop-accent': selectedStop.accent } as React.CSSProperties}>
              <button type="button" className={styles.modalClose} onClick={() => setSelectedStop(null)} aria-label="Close">
                <X size={20} />
              </button>
              <span className={styles.modalEyebrow}>Level {selectedStop.number} · {selectedStop.theme}</span>
              <h2>{selectedStop.title}</h2>
              {selectedStop.thumbnail && (
                <div className={styles.modalHero}>
                  <Image src={selectedStop.thumbnail} alt={selectedStop.title} width={480} height={270} unoptimized />
                </div>
              )}
              {isPlayable ? (
                <>
                  <p className={styles.modalText}>
                    {isCompleted
                      ? 'You completed this level! Replay anytime — your permanent progress and achievements stay safely saved.'
                      : pct > 0
                        ? `You are ${pct}% through this 16-session ${selectedStop.theme} adventure. Ready to continue?`
                        : selectedStop.number === 2
                          ? 'Meet Dr. Arjun, Nurse Kavya, and your Class 5 friends across 16 interactive Wellness Clinic speaking sessions!'
                          : 'Meet Miss Julie, Aarav, Riya, Meera, Kabir, Anaya, and Aditya across 16 interactive speaking sessions!'}
                  </p>
                  <div className={styles.modalProgressBar}>
                    <span style={{ width: `${pct}%` }} />
                  </div>
                  <div className={styles.modalActions}>
                    {isCompleted ? (
                      <button type="button" className={styles.primaryBtn} onClick={() => goPlay(selectedStop, true)}>
                        <RotateCcw size={18} />
                        <span>Replay Level</span>
                      </button>
                    ) : (
                      <button type="button" className={styles.primaryBtn} onClick={() => goPlay(selectedStop, false)}>
                        <Play size={18} />
                        <span>{pct > 0 ? 'Continue Learning' : 'Start Adventure'}</span>
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <p className={styles.modalText}>
                  {st === 'LOCKED'
                    ? <>Complete <strong>Level {selectedStop.number - 1}</strong> to automatically unlock <strong>{selectedStop.title}</strong>!</>
                    : <>Miss Julie is preparing <strong>{selectedStop.title}</strong>. Complete the previous levels first — this level unlocks once reviewed and published for your class!</>}
                </p>
              )}
            </div>
          </div>
        )
      })()}
    </main>
  )
}
