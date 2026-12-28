'use client'

import { useEffect } from 'react'
import { CheckCircle2, Map as MapIcon, Play, RotateCcw, Sparkles, Star, Trophy, X } from 'lucide-react'
import { useLanguage } from '@/components/i18n/language-provider'
import s from './class1-journey-modal.module.css'

export type Class1ModalState = 'COMPLETED' | 'IN_PROGRESS'

export type Class1JourneyModalProps = {
  levelNumber: number
  title: string
  worldName: string
  state: Class1ModalState
  progress: number
  busy?: boolean
  error?: string
  onClose: () => void
  onContinue?: () => void
  onReplay: () => void
  onAchievements?: () => void
}

const copy = {
  en: {
    level: 'Level',
    completed: 'Completed',
    inProgress: 'In Progress',
    savedSafe: 'Your saved progress, stars, and unlocked levels stay safe.',
    replayHint: 'Start from the very first lesson step with Miss Julie.',
    replay: 'Replay from beginning',
    practiceStart: 'Practice from the beginning',
    continueLearning: 'Continue learning',
    achievements: 'View achievements',
    backToMap: 'Return to journey map',
    starting: 'Opening classroom…',
    close: 'Close',
  },
  hi: {
    level: 'स्तर',
    completed: 'पूरा हुआ',
    inProgress: 'चल रहा है',
    savedSafe: 'तुम्हारी सहेजी गई प्रगति, सितारे और खुले हुए स्तर सुरक्षित रहेंगे।',
    replayHint: 'मिस जूली के साथ पहले चरण से फिर से अभ्यास करो।',
    replay: 'शुरू से फिर खेलो',
    practiceStart: 'शुरू से अभ्यास करो',
    continueLearning: 'आगे सीखो',
    achievements: 'उपलब्धियाँ देखो',
    backToMap: 'सफर के नक्शे पर लौटें',
    starting: 'कक्षा खुल रही है…',
    close: 'बंद करें',
  },
  mr: {
    level: 'स्तर',
    completed: 'पूर्ण झाले',
    inProgress: 'सुरू आहे',
    savedSafe: 'तुमची जतन केलेली प्रगती, तारे आणि उघडलेले स्तर सुरक्षित राहतील.',
    replayHint: 'मिस ज्युलींसोबत पहिल्या टप्प्यापासून पुन्हा सराव करा.',
    replay: 'सुरुवातीपासून पुन्हा खेळा',
    practiceStart: 'सुरुवातीपासून सराव करा',
    continueLearning: 'पुढे शिकणे सुरू ठेवा',
    achievements: 'मिळालेले सन्मान पहा',
    backToMap: 'प्रवासाच्या नकाशावर परत',
    starting: 'वर्ग उघडत आहे…',
    close: 'बंद करा',
  },
} as const

export function earnedStarsForProgress(progress: number, completed: boolean): number {
  if (completed || progress >= 100) return 3
  if (progress >= 66) return 2
  if (progress >= 33) return 1
  return 0
}

export function Class1JourneyModal({
  levelNumber,
  title,
  worldName,
  state,
  progress,
  busy = false,
  error = '',
  onClose,
  onContinue,
  onReplay,
  onAchievements,
}: Class1JourneyModalProps) {
  const { locale } = useLanguage()
  const t = copy[locale]
  const completed = state === 'COMPLETED'
  const stars = earnedStarsForProgress(progress, completed)
  const clampedProgress = Math.max(0, Math.min(100, Math.round(completed ? 100 : progress)))

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  return (
    <div className={s.backdrop} role="presentation" onClick={() => { if (!busy) onClose() }}>
      <div
        className={s.card}
        data-class1-journey-modal={state}
        data-level-number={levelNumber}
        role="dialog"
        aria-modal="true"
        aria-labelledby="class1-journey-modal-title"
        onClick={(e) => e.stopPropagation()}
        lang={locale}
      >
        <button type="button" className={s.closeBtn} aria-label={t.close} disabled={busy} onClick={onClose}>
          <X size={20} aria-hidden="true" />
        </button>

        <div className={s.badgeRow}>
          <span className={`${s.statusPill} ${completed ? s.pillCompleted : s.pillProgress}`}>
            {completed ? <CheckCircle2 size={15} aria-hidden="true" /> : <Sparkles size={15} aria-hidden="true" />}
            {completed ? t.completed : t.inProgress}
          </span>
          <span className={s.levelChip}>{t.level} {levelNumber}</span>
        </div>

        <h2 id="class1-journey-modal-title" className={s.title}>{worldName}</h2>
        <p className={s.subtitle}>{title}</p>

        <div className={s.starsRow} aria-label={`${stars} out of 3 stars`}>
          {[1, 2, 3].map((i) => (
            <Star
              key={i}
              size={30}
              aria-hidden="true"
              className={i <= stars ? s.starFilled : s.starEmpty}
              fill={i <= stars ? 'currentColor' : 'none'}
            />
          ))}
        </div>

        <div className={s.progressWrap}>
          <div className={s.progressTrack} role="progressbar" aria-valuenow={clampedProgress} aria-valuemin={0} aria-valuemax={100}>
            <div className={s.progressFill} style={{ width: `${clampedProgress}%` }} />
          </div>
          <span className={s.progressPct}>{clampedProgress}%</span>
        </div>

        <p className={s.safeNote}>{t.savedSafe}</p>
        {error ? <p className={s.error} role="alert">{error}</p> : null}

        <div className={s.actions}>
          {!completed && onContinue ? (
            <button
              type="button"
              className={`${s.btn} ${s.btnPrimary}`}
              data-continue-level-action
              disabled={busy}
              onClick={onContinue}
            >
              <Play size={18} aria-hidden="true" />
              {busy ? t.starting : t.continueLearning}
            </button>
          ) : null}

          <button
            type="button"
            className={`${s.btn} ${completed ? s.btnPrimary : s.btnSecondary}`}
            data-replay-level-action
            disabled={busy}
            onClick={onReplay}
          >
            <RotateCcw size={18} aria-hidden="true" />
            {busy ? t.starting : completed ? t.replay : t.practiceStart}
          </button>

          {completed && onAchievements ? (
            <button
              type="button"
              className={`${s.btn} ${s.btnGold}`}
              data-achievements-action
              disabled={busy}
              onClick={onAchievements}
            >
              <Trophy size={18} aria-hidden="true" />
              {t.achievements}
            </button>
          ) : null}

          <button
            type="button"
            className={`${s.btn} ${s.btnGhost}`}
            data-return-map-action
            disabled={busy}
            onClick={onClose}
          >
            <MapIcon size={18} aria-hidden="true" />
            {t.backToMap}
          </button>
        </div>
        <small className={s.hint}>{t.replayHint}</small>
      </div>
    </div>
  )
}
