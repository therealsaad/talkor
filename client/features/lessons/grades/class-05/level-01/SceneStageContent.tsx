'use client'

import { useState } from 'react'
import Image from 'next/image'
import { Award, CheckCircle2, Info, Sparkles, Volume2 } from 'lucide-react'
import data from '../../../../../../backend/src/curriculum/spoken-v2/describing-people.json'
import styles from './describing-people.module.css'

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

/** Full-body illustrated fallback for the 3 characters awaiting image-gen quota.
 * Stands directly inside the campus scene with grounded shadow — zero white card box! */
function StandingSvgCharacter({ id, name, accent }: { id: string; name: string; accent: string }) {
  const height = id === 'aarav' ? 186 : id === 'meera' ? 162 : 176
  return (
    <svg
      viewBox="0 0 120 220"
      className={styles.campusCharImg}
      style={{ height: `${height}px` }}
      role="img"
      aria-label={`${name} standing in Friendship Campus`}
    >
      {/* Shoes */}
      <ellipse cx="47" cy="208" rx="12" ry="7" fill={accent} />
      <ellipse cx="73" cy="208" rx="12" ry="7" fill={accent} />
      {/* Legs */}
      <rect x="40" y="148" width="14" height="58" rx="7" fill="#1e3a5f" />
      <rect x="66" y="148" width="14" height="58" rx="7" fill="#1e3a5f" />
      {/* Torso / outfit */}
      <path d="M32 96 C32 82, 88 82, 88 96 L92 154 C92 160, 28 160, 28 154 Z" fill={accent} />
      {/* Arms */}
      <rect x="16" y="96" width="14" height="46" rx="7" fill={accent} transform="rotate(14 23 102)" />
      <rect x="90" y="96" width="14" height="46" rx="7" fill={accent} transform="rotate(-14 97 102)" />
      {/* Hands + subtle prop */}
      <circle cx="17" cy="140" r="8" fill="#f1c29b" />
      <circle cx="103" cy="140" r="8" fill="#f1c29b" />
      {id === 'anaya' && (
        <rect x="98" y="114" width="6" height="32" rx="2" fill="#facc15" transform="rotate(24 101 130)" />
      )}
      {id === 'meera' && (
        <rect x="6" y="128" width="22" height="26" rx="3" fill="#fef3c7" stroke="#92400e" strokeWidth="2" />
      )}
      {id === 'aarav' && (
        <rect x="94" y="126" width="22" height="28" rx="3" fill="#bae6fd" stroke="#0369a1" strokeWidth="2" />
      )}
      {/* Neck & Head */}
      <rect x="52" y="70" width="16" height="16" rx="6" fill="#f1c29b" />
      <circle cx="60" cy="48" r="24" fill="#f1c29b" />
      {/* Distinct hair & accessories */}
      {id === 'aarav' ? (
        <>
          <path d="M36 44 C36 18, 84 18, 84 44 C80 30, 40 30, 36 44 Z" fill="#1e293b" />
          <circle cx="51" cy="48" r="7" fill="none" stroke="#0f172a" strokeWidth="2.5" />
          <circle cx="69" cy="48" r="7" fill="none" stroke="#0f172a" strokeWidth="2.5" />
          <line x1="58" y1="48" x2="62" y2="48" stroke="#0f172a" strokeWidth="2.5" />
        </>
      ) : id === 'meera' ? (
        <>
          <path d="M36 46 C34 16, 86 16, 84 46 C78 28, 42 28, 36 46 Z" fill="#1e293b" />
          <circle cx="34" cy="56" r="8" fill="#1e293b" />
          <circle cx="86" cy="56" r="8" fill="#1e293b" />
          <circle cx="34" cy="50" r="3" fill="#10b981" />
          <circle cx="86" cy="50" r="3" fill="#10b981" />
        </>
      ) : (
        <>
          <path d="M35 54 C34 18, 86 18, 85 54 L80 38 C72 28, 48 28, 40 38 Z" fill="#1e293b" />
          <path d="M39 32 Q60 18 81 32" fill="none" stroke="#f97316" strokeWidth="4" strokeLinecap="round" />
        </>
      )}
      <circle cx="51" cy="48" r="2.6" fill="#0f172a" />
      <circle cx="69" cy="48" r="2.6" fill="#0f172a" />
      <circle cx="44" cy="55" r="3.4" fill="#fb7185" opacity="0.45" />
      <circle cx="76" cy="55" r="3.4" fill="#fb7185" opacity="0.45" />
      <path d="M51 58 Q60 66 69 58" fill="none" stroke="#7c2d12" strokeWidth="2.8" strokeLinecap="round" />
    </svg>
  )
}

function LivingCampusCharacter({
  id,
  highlighted,
  compact,
  hideTraits,
  onSelect,
  index,
}: {
  id: string
  highlighted: boolean
  compact: boolean
  hideTraits: boolean
  onSelect: () => void
  index: number
}) {
  const char = CHARACTER_BY_ID.get(id)
  if (!char) return null

  return (
    <button
      type="button"
      className={`${styles.campusChar} ${compact ? styles.campusCharCompact : ''}`}
      data-highlighted={highlighted}
      style={{
        '--char-accent': char.accentColor,
        animationDelay: `${index * 0.45}s`,
      } as React.CSSProperties}
      onClick={onSelect}
      aria-label={`Meet ${char.name}: ${char.traits.join(', ')}`}
    >
      <span className={styles.charSpotlightRing} aria-hidden="true" />
      <div className={styles.campusCharFigure}>
        {char.image ? (
          <Image
            src={char.image}
            alt={`${char.name}, fictional Class 5 classmate`}
            width={240}
            height={380}
            unoptimized
            className={styles.campusCharImg}
          />
        ) : (
          <StandingSvgCharacter id={id} name={char.name} accent={char.accentColor} />
        )}
      </div>
      <span className={styles.charGroundShadow} aria-hidden="true" />
      <span className={styles.charNameBadge}>
        <strong>{char.name}</strong>
        {!hideTraits && (
          <span className={styles.charMicroTraits}>
            {char.traits.slice(0, compact ? 1 : 2).map(t => (
              <em key={t}>{t}</em>
            ))}
          </span>
        )}
      </span>
    </button>
  )
}

export function SceneStageContent({
  session,
  locale,
  lastEvaluation,
  highlightedCharacterId,
  onSpeakWord,
  onSelectCharacter,
}: {
  session: Session
  locale: Locale
  lastEvaluation: EvaluationSummary | null
  highlightedCharacterId?: string | null
  onSpeakWord?: (word: string) => void
  onSelectCharacter?: (id: string, name: string, bio: string) => void
}) {
  const [selectedWord, setSelectedWord] = useState<string | null>(null)
  const [activeCharId, setActiveCharId] = useState<string | null>(null)
  const [activeTh, setActiveTh] = useState<'voiceless' | 'voiced'>('voiceless')

  const isThLab = session.id === 'spoken-v2-g05-l01-s09'
  const isStressLab = session.id === 'spoken-v2-g05-l01-s10'
  const isComparison = [7, 8, 14, 15, 16].includes(session.order)
  const isAssessment = session.mode === 'assessment'
  const selectedMeta = selectedWord ? CORE_BY_WORD.get(selectedWord) : null
  const focusedChar = (activeCharId || highlightedCharacterId)
    ? CHARACTER_BY_ID.get(activeCharId || highlightedCharacterId || '')
    : null

  return (
    <div className={styles.stageContent}>
      {isThLab ? (
        <div className={styles.phonicsLab}>
          <div className={styles.thToggleRow}>
            <button
              type="button"
              data-active={activeTh === 'voiceless'}
              onClick={() => setActiveTh('voiceless')}
            >
              <strong>/θ/</strong> Soft TH (air only)
            </button>
            <button
              type="button"
              data-active={activeTh === 'voiced'}
              onClick={() => setActiveTh('voiced')}
            >
              <strong>/ð/</strong> Buzzing TH (voice buzz)
            </button>
          </div>
          {(() => {
            const group = activeTh === 'voiceless' ? data.pronunciationLab.voicelessTh : data.pronunciationLab.voicedTh
            return (
              <div className={styles.thCard}>
                <p className={styles.thTip}>
                  {locale === 'mr' ? group.tipMr : locale === 'hi' ? group.tipHi : group.tipEn}
                </p>
                <div className={styles.thWordGrid}>
                  {group.words.map(word => (
                    <button
                      key={word}
                      type="button"
                      className={styles.thWordChip}
                      onClick={() => onSpeakWord?.(word)}
                    >
                      <Volume2 size={16} aria-hidden="true" />
                      <span>{word}</span>
                    </button>
                  ))}
                </div>
              </div>
            )
          })()}
        </div>
      ) : isStressLab ? (
        <div className={styles.stressGrid} aria-label="Word stress syllable practice">
          {data.pronunciationLab.wordStress.map(item => (
            <button
              key={item.word}
              type="button"
              className={styles.stressCard}
              onClick={() => onSpeakWord?.(item.word)}
            >
              <div className={styles.syllableRow}>
                {item.syllables.map((syl, idx) => (
                  <span
                    key={idx}
                    className={idx === item.stressIndex ? styles.syllableStressed : styles.syllableSoft}
                  >
                    {syl}
                  </span>
                ))}
              </div>
              <small>{item.word}</small>
            </button>
          ))}
        </div>
      ) : (
        <div
          className={`${styles.campusStageRow} ${isComparison ? styles.compareRow : ''}`}
          data-count={session.characters.length}
        >
          {session.characters.map((cid, idx) => {
            const isHighlighted = highlightedCharacterId === cid || activeCharId === cid
            const c = CHARACTER_BY_ID.get(cid)
            return (
              <div key={cid} className={styles.campusCharSlot}>
                <LivingCampusCharacter
                  id={cid}
                  highlighted={isHighlighted}
                  compact={session.characters.length >= 4}
                  hideTraits={isAssessment}
                  index={idx}
                  onSelect={() => {
                    setActiveCharId(prev => (prev === cid ? null : cid))
                    if (c) {
                      onSelectCharacter?.(cid, c.name, c.bio)
                      onSpeakWord?.(c.name)
                    }
                  }}
                />
                {isComparison && idx === 0 && session.characters.length >= 2 && (
                  <span className={styles.vsBadge} aria-hidden="true">VS</span>
                )}
              </div>
            )
          })}
        </div>
      )}

      {!isAssessment && !isThLab && !isStressLab && (
        <div className={styles.vocabStrip} role="group" aria-label="Core vocabulary help">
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
        <div className={styles.wordDetailToast} role="note">
          <Info size={16} aria-hidden="true" />
          <div>
            <strong>{selectedMeta.word}</strong> ({selectedMeta.comparative}):{' '}
            {locale === 'mr' ? selectedMeta.meaningMr : locale === 'hi' ? selectedMeta.meaningHi : selectedMeta.meaningEn}{' '}
            <em>“{selectedMeta.example}”</em>
          </div>
        </div>
      ) : focusedChar && !isAssessment && !isThLab && !isStressLab ? (
        <div className={styles.charHintRibbon} role="note">
          <strong>{focusedChar.name}:</strong> {focusedChar.bio}
        </div>
      ) : null}

      {lastEvaluation && (isAssessment || session.order >= 14) && (
        <div className={styles.rubricPanel} aria-label="Assessment rubric feedback">
          <header className={styles.rubricHeader}>
            <Award size={18} aria-hidden="true" />
            <strong>Speaking Rubric Feedback</strong>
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
              <strong>
                {lastEvaluation.rubric.fluency.score !== null
                  ? `${lastEvaluation.rubric.fluency.score} / 4`
                  : 'Unverified'}
              </strong>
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
              {' '}*Audio-level pronunciation scoring is required before certifying phoneme clarity.
            </span>
          </p>
        </div>
      )}
    </div>
  )
}
