'use client'

import { useState } from 'react'
import Image from 'next/image'
import { Award, CheckCircle2, Info, Volume2 } from 'lucide-react'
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

function LivingCampusCharacter({
  id,
  highlighted,
  compact,
  hideTraits,
  onSelect,
  index,
  demonstrateBooks,
}: {
  id: string
  highlighted: boolean
  compact: boolean
  hideTraits: boolean
  onSelect: () => void
  index: number
  demonstrateBooks: boolean
}) {
  const [actionFailed, setActionFailed] = useState(false)
  const char = CHARACTER_BY_ID.get(id)
  if (!char) return null

  return (
    <button
      type="button"
      className={`${styles.campusChar} ${compact ? styles.campusCharCompact : ''}`}
      data-highlighted={highlighted}
      data-character={id}
      style={{
        '--char-accent': char.accentColor,
        animationDelay: `${index * 0.45}s`,
      } as React.CSSProperties}
      onClick={onSelect}
      aria-label={hideTraits ? char.name : `Meet ${char.name}`}
      disabled={hideTraits}
    >
      <span className={styles.charSpotlightRing} aria-hidden="true" />
      <div className={styles.campusCharFigure}>
        {demonstrateBooks && !actionFailed && char.image ? (
          <picture className={styles.characterAction}>
            <source media="(prefers-reduced-motion: no-preference)" srcSet="/lessons/class-05/level-01/kabir-offers-books.gif"/>
            <Image src={char.image} alt="Kabir holding books" width={285} height={820} unoptimized
              className={styles.campusCharImg} onError={() => setActionFailed(true)}/>
          </picture>
        ) : char.image ? (
          <Image
            src={char.image}
            alt={`${char.name}, fictional Class 5 classmate`}
            width={240}
            height={380}
            unoptimized
            className={styles.campusCharImg}
          />
        ) : (
          <span role="img" aria-label={`${char.name} illustration unavailable`}>{char.name}</span>
        )}
      </div>
      <span className={styles.charGroundShadow} aria-hidden="true" />
      <span className={styles.charNameBadge}>
        <strong>{char.name}</strong>
      </span>
    </button>
  )
}

export function SceneStageContent({
  session,
  stage,
  demonstrating,
  locale,
  lastEvaluation,
  highlightedCharacterId,
  onSpeakWord,
  onSelectCharacter,
}: {
  session: Session
  stage: number
  demonstrating: boolean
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
  const isAssessment = session.acceptance.independent || session.mode === 'assessment'
  const hideAnswers = isAssessment || session.order === 11
  const selectedMeta = selectedWord ? CORE_BY_WORD.get(selectedWord) : null
  const focusedChar = activeCharId
    ? CHARACTER_BY_ID.get(activeCharId)
    : null

  return (
    <div className={styles.stageContent} data-practice-stage={stage}>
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
                  hideTraits={hideAnswers}
                  index={idx}
                  demonstrateBooks={demonstrating && session.order === 1 && stage === 0 && cid === 'kabir'}
                  onSelect={() => {
                    setActiveCharId(prev => (prev === cid ? null : cid))
                    if (c) {
                      onSelectCharacter?.(cid, c.name, c.bio)
                      onSpeakWord?.(c.name)
                    }
                  }}
                />
                {isComparison && idx === 0 && session.characters.length === 2 && (
                  <span className={styles.vsBadge} aria-hidden="true">VS</span>
                )}
              </div>
            )
          })}
        </div>
      )}

      {!hideAnswers && stage === 1 && !isThLab && !isStressLab && (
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
                <span>{word}</span>
              </button>
            )
          })}
        </div>
      )}

      {selectedMeta && !hideAnswers ? (
        <div className={styles.wordDetailToast} role="note">
          <Info size={16} aria-hidden="true" />
          <div>
            <strong>{selectedMeta.word}</strong> ({selectedMeta.comparative}):{' '}
            {locale === 'mr' ? selectedMeta.meaningMr : locale === 'hi' ? selectedMeta.meaningHi : selectedMeta.meaningEn}{' '}
            <em>“{selectedMeta.example}”</em>
          </div>
        </div>
      ) : focusedChar && !hideAnswers && !isThLab && !isStressLab ? (
        <div className={styles.charHintRibbon} role="note">
          <strong>{focusedChar.name}:</strong> {focusedChar.bio}
        </div>
      ) : null}

      {lastEvaluation && (isAssessment || session.order >= 14) && (
        <div className={styles.rubricPanel} aria-label="Assessment rubric feedback">
          <header className={styles.rubricHeader}>
            <Award size={18} aria-hidden="true" />
            <strong>Speaking Rubric Feedback</strong>
            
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
