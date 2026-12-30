'use client'

import { useState } from 'react'
import Image from 'next/image'
import {
  Award,
  CheckCircle2,
  ClipboardList,
  HeartPulse,
  Info,
  Sparkles,
  Stethoscope,
  Thermometer,
  Volume2,
} from 'lucide-react'
import data from '../../../../../../backend/src/curriculum/spoken-v2/health-and-doctor.json'
import styles from './health-doctor.module.css'

type Session = (typeof data.sessions)[number]
type Locale = 'en' | 'hi' | 'mr'
type EvaluationSummary = {
  verdict: string
  wordCount: number
  sentenceCount: number
  coreWordsUsed: string[]
  extendedWordsUsed: string[]
  decisionSource: string
  rubric: {
    vocabulary: { score: number; status: string }
    grammar: { score: number; status: string }
    fluency: { score: number | null; status: string }
    pronunciation: { score: number | null; status: string; note: string }
  }
  strengths: string[]
  focusSkill: string
}

const CHARACTER_BY_ID = new Map(data.characters.map(c => [c.id, c]))
const CORE_BY_WORD = new Map(data.coreVocabulary.map(w => [w.word, w]))

// Verified transparent 3D WebP cutouts present on disk today.
// Quota-blocked characters (nurse-kavya, aarav, meera, anaya) use clean grounded
// companion silhouettes until image-gen quota resets — zero broken <img> tags!
const VERIFIED_CHAR_IMAGES = new Set(['dr-arjun', 'riya', 'kabir', 'aditya'])

const OBJECT_META: Record<string, { label: string; tip: string; icon: 'stethoscope' | 'thermometer' | 'prescription' | 'first-aid' }> = {
  stethoscope: { label: 'Stethoscope', tip: 'Doctors use a stethoscope to listen to heartbeat and breathing.', icon: 'stethoscope' },
  thermometer: { label: 'Thermometer', tip: 'A thermometer checks if a patient has a fever.', icon: 'thermometer' },
  'prescription-sheet': { label: 'Prescription', tip: 'A doctor writes a prescription for approved care.', icon: 'prescription' },
  'first-aid-kit': { label: 'First-Aid Kit', tip: 'A first-aid kit holds bandages and clean supplies.', icon: 'first-aid' },
}

function ObjectIcon({ kind }: { kind: 'stethoscope' | 'thermometer' | 'prescription' | 'first-aid' }) {
  switch (kind) {
    case 'stethoscope': return <Stethoscope size={16} aria-hidden="true" />
    case 'thermometer': return <Thermometer size={16} aria-hidden="true" />
    case 'prescription': return <ClipboardList size={16} aria-hidden="true" />
    case 'first-aid': return <HeartPulse size={16} aria-hidden="true" />
  }
}

/** Grounded standing companion silhouette for quota-blocked characters (never a card box). */
function StandingCompanion({ id, name, accent }: { id: string; name: string; accent: string }) {
  const isNurse = id === 'nurse-kavya'
  const height = isNurse ? 228 : id === 'aarav' ? 192 : id === 'meera' ? 174 : 182
  return (
    <svg
      viewBox="0 0 120 220"
      className={styles.charImg}
      style={{ height: `${height}px` }}
      role="img"
      aria-label={`${name} standing in the Wellness Clinic`}
    >
      <ellipse cx="47" cy="208" rx="12" ry="7" fill={isNurse ? '#ffffff' : accent} />
      <ellipse cx="73" cy="208" rx="12" ry="7" fill={isNurse ? '#ffffff' : accent} />
      <rect x="40" y="148" width="14" height="58" rx="7" fill={isNurse ? '#0f766e' : '#1e3a5f'} />
      <rect x="66" y="148" width="14" height="58" rx="7" fill={isNurse ? '#0f766e' : '#1e3a5f'} />
      <path d="M32 96 C32 82, 88 82, 88 96 L92 154 C92 160, 28 160, 28 154 Z" fill={isNurse ? '#14b8a6' : accent} />
      {isNurse && <rect x="42" y="106" width="14" height="8" rx="3" fill="#facc15" />}
      <rect x="16" y="96" width="14" height="46" rx="7" fill={isNurse ? '#14b8a6' : accent} transform="rotate(14 23 102)" />
      <rect x="90" y="96" width="14" height="46" rx="7" fill={isNurse ? '#14b8a6' : accent} transform="rotate(-14 97 102)" />
      <circle cx="17" cy="140" r="8" fill="#e8b288" />
      <circle cx="103" cy="140" r="8" fill="#e8b288" />
      {isNurse && (
        <g transform="translate(42, 118)">
          <rect width="36" height="24" rx="5" fill="#f97316" stroke="#ffffff" strokeWidth="2" />
          <rect x="15" y="5" width="6" height="14" rx="1.5" fill="#ffffff" />
          <rect x="11" y="9" width="14" height="6" rx="1.5" fill="#ffffff" />
        </g>
      )}
      <rect x="52" y="70" width="16" height="16" rx="6" fill="#e8b288" />
      <circle cx="60" cy="48" r="24" fill="#e8b288" />
      <path d="M36 44 C36 18, 84 18, 84 44 C78 28, 42 28, 36 44 Z" fill="#1e293b" />
      {isNurse && <circle cx="60" cy="20" r="9" fill="#1e293b" />}
      {id === 'aarav' && (
        <>
          <circle cx="51" cy="48" r="7" fill="none" stroke="#0f172a" strokeWidth="2.4" />
          <circle cx="69" cy="48" r="7" fill="none" stroke="#0f172a" strokeWidth="2.4" />
          <line x1="58" y1="48" x2="62" y2="48" stroke="#0f172a" strokeWidth="2.4" />
        </>
      )}
      <circle cx="51" cy="48" r="2.6" fill="#0f172a" />
      <circle cx="69" cy="48" r="2.6" fill="#0f172a" />
      <path d="M51 58 Q60 66 69 58" fill="none" stroke="#7c2d12" strokeWidth="2.8" strokeLinecap="round" />
    </svg>
  )
}

export function HealthSceneStage({
  session,
  locale,
  lastEvaluation,
  highlightedCharacterId,
  onSpeakWord,
}: {
  session: Session
  locale: Locale
  lastEvaluation: EvaluationSummary | null
  highlightedCharacterId?: string | null
  onSpeakWord?: (word: string) => void
}) {
  const [selectedWord, setSelectedWord] = useState<string | null>(null)
  const [selectedObject, setSelectedObject] = useState<string | null>(null)
  const [activeCharId, setActiveCharId] = useState<string | null>(null)
  const [activeSound, setActiveSound] = useState<'p' | 'tk'>('p')

  const isSoundLab = session.id === 'spoken-v2-g05-l02-s09' || session.id === 'spoken-v2-g05-l02-s10'
  const isStressLab = session.id === 'spoken-v2-g05-l02-s11'
  const isAssessment = session.mode === 'assessment'
  const selectedMeta = selectedWord ? CORE_BY_WORD.get(selectedWord) : null
  const focusedChar = (activeCharId || highlightedCharacterId)
    ? CHARACTER_BY_ID.get(activeCharId || highlightedCharacterId || '')
    : null
  const focusedObject = selectedObject ? OBJECT_META[selectedObject] : null

  return (
    <div className={styles.stageContent}>
      {isSoundLab ? (
        <div className={styles.phonicsLab}>
          <div className={styles.soundToggleRow}>
            <button type="button" data-active={activeSound === 'p'} onClick={() => setActiveSound('p')}>
              <strong>/p/</strong> Crisp P Sound
            </button>
            <button type="button" data-active={activeSound === 'tk'} onClick={() => setActiveSound('tk')}>
              <strong>/t/ &amp; /k/</strong> Clear T and K Sounds
            </button>
          </div>
          {(() => {
            const group = activeSound === 'p' ? data.pronunciationLab.pSounds : data.pronunciationLab.tkSounds
            return (
              <div className={styles.soundPanel}>
                <p className={styles.soundTip}>
                  {locale === 'mr' ? group.tipMr : locale === 'hi' ? group.tipHi : group.tipEn}
                </p>
                <div className={styles.soundWordGrid}>
                  {group.words.map(word => (
                    <button key={word} type="button" className={styles.soundWordChip} onClick={() => onSpeakWord?.(word)}>
                      <Volume2 size={15} aria-hidden="true" />
                      <span>{word}</span>
                    </button>
                  ))}
                </div>
              </div>
            )
          })()}
        </div>
      ) : isStressLab ? (
        <div className={styles.stressGrid} aria-label="Word stress and clinic sentence rhythm">
          {data.coreVocabulary.slice(0, 8).map(item => (
            <button key={item.word} type="button" className={styles.stressChip} onClick={() => onSpeakWord?.(item.word)}>
              <div className={styles.syllableRow}>
                {item.syllables.map((syl, idx) => (
                  <span key={idx} className={idx === item.stressIndex ? styles.syllableStressed : styles.syllableSoft}>
                    {syl}
                  </span>
                ))}
              </div>
              <small>{item.word}</small>
            </button>
          ))}
        </div>
      ) : (
        <div className={styles.clinicStageRow}>
          {session.characters.map((cid, idx) => {
            const char = CHARACTER_BY_ID.get(cid)
            if (!char) return null
            const isHighlighted = highlightedCharacterId === cid || activeCharId === cid
            const hasVerifiedImage = VERIFIED_CHAR_IMAGES.has(cid)
            return (
              <div key={cid} className={styles.clinicCharSlot}>
                <button
                  type="button"
                  className={styles.clinicChar}
                  data-highlighted={isHighlighted}
                  style={{ '--char-accent': char.accentColor, animationDelay: `${idx * 0.45}s` } as React.CSSProperties}
                  onClick={() => {
                    setActiveCharId(prev => (prev === cid ? null : cid))
                    setSelectedWord(null)
                    setSelectedObject(null)
                    onSpeakWord?.(char.name)
                  }}
                  aria-label={`Meet ${char.name}`}
                >
                  <span className={styles.charSpotlight} aria-hidden="true" />
                  <div className={`${styles.charFigure} ${char.role === 'doctor' ? styles.charFigureDoctor : ''}`}>
                    {hasVerifiedImage ? (
                      <Image
                        src={char.image}
                        alt={`${char.name} at the Wellness Clinic`}
                        width={260}
                        height={400}
                        unoptimized
                        className={styles.charImg}
                      />
                    ) : (
                      <StandingCompanion id={cid} name={char.name} accent={char.accentColor} />
                    )}
                  </div>
                  <span className={styles.charNameBadge}>
                    <span className={styles.charRoleDot} aria-hidden="true" />
                    <strong>{char.name}</strong>
                  </span>
                </button>
              </div>
            )
          })}
        </div>
      )}

      {!isAssessment && !isSoundLab && !isStressLab && session.objects.length > 0 && (
        <div className={styles.objectsStrip} role="group" aria-label="Healthcare learning objects">
          {session.objects.map(objId => {
            const meta = OBJECT_META[objId]
            if (!meta) return null
            return (
              <button
                key={objId}
                type="button"
                className={styles.objectProp}
                onClick={() => {
                  setSelectedObject(prev => (prev === objId ? null : objId))
                  setSelectedWord(null)
                  onSpeakWord?.(meta.label)
                }}
              >
                <ObjectIcon kind={meta.icon} />
                <span>{meta.label}</span>
              </button>
            )
          })}
        </div>
      )}

      {!isAssessment && !isSoundLab && !isStressLab && (
        <div className={styles.vocabStrip} role="group" aria-label="Core health vocabulary help">
          {session.coreWords.slice(0, 6).map(word => {
            const meta = CORE_BY_WORD.get(word)
            return (
              <button
                key={word}
                type="button"
                className={styles.vocabChip}
                data-selected={selectedWord === word}
                onClick={() => {
                  setSelectedWord(prev => (prev === word ? null : word))
                  setSelectedObject(null)
                  onSpeakWord?.(word)
                }}
                title={meta?.meaningEn}
              >
                <Sparkles size={13} aria-hidden="true" />
                <span>{word}</span>
              </button>
            )
          })}
        </div>
      )}

      {selectedMeta && !isAssessment ? (
        <div className={styles.detailToast} role="note">
          <Info size={16} aria-hidden="true" />
          <div>
            <strong>{selectedMeta.word}:</strong>{' '}
            {locale === 'mr' ? selectedMeta.meaningMr : locale === 'hi' ? selectedMeta.meaningHi : selectedMeta.meaningEn}{' '}
            <em>“{selectedMeta.example}”</em>
          </div>
        </div>
      ) : focusedObject && !isAssessment ? (
        <div className={styles.detailToast} role="note">
          <ObjectIcon kind={focusedObject.icon} />
          <div><strong>{focusedObject.label}:</strong> {focusedObject.tip}</div>
        </div>
      ) : focusedChar && !isAssessment && !isSoundLab && !isStressLab ? (
        <div className={styles.detailToast} role="note">
          <strong>{focusedChar.name}:</strong> {focusedChar.bio}
        </div>
      ) : null}

      {lastEvaluation && (isAssessment || session.order >= 14) && (
        <div className={styles.rubricPanel} aria-label="Assessment rubric feedback">
          <header className={styles.rubricHeader}>
            <Award size={18} aria-hidden="true" />
            <strong>Wellness Clinic Rubric</strong>
            <span className={styles.sourceBadge}>{lastEvaluation.decisionSource}</span>
          </header>
          <div className={styles.rubricGrid}>
            <div className={styles.rubricCell}>
              <small>Vocabulary</small>
              <strong>{lastEvaluation.rubric.vocabulary.score} / 4</strong>
            </div>
            <div className={styles.rubricCell}>
              <small>Grammar</small>
              <strong>{lastEvaluation.rubric.grammar.score} / 4</strong>
            </div>
            <div className={styles.rubricCell}>
              <small>Fluency</small>
              <strong>{lastEvaluation.rubric.fluency.score !== null ? `${lastEvaluation.rubric.fluency.score} / 4` : 'Unverified'}</strong>
            </div>
            <div className={styles.rubricCell} data-unverified="true">
              <small>Pronunciation</small>
              <strong>Unverified*</strong>
            </div>
          </div>
          <p className={styles.rubricFootnote}>
            <CheckCircle2 size={14} aria-hidden="true" />
            <span>
              {lastEvaluation.sentenceCount} sentences · {lastEvaluation.wordCount} words · Focus: {lastEvaluation.focusSkill}
              {' '}*Acoustic scoring is required before certifying phoneme clarity.
            </span>
          </p>
        </div>
      )}
    </div>
  )
}
