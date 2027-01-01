'use client'

import { useState } from 'react'
import Image from 'next/image'
import { Award, CheckCircle2, Info, ShoppingBag, Sparkles, Tag, Volume2 } from 'lucide-react'
import data from '../../../../../../backend/src/curriculum/spoken-v2/shopping-and-bargaining.json'
import styles from './shopping-bargaining.module.css'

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
const OBJECT_BY_ID = new Map(data.objects.map(o => [o.id, o]))
const CORE_BY_WORD = new Map(data.coreVocabulary.map(w => [w.word, w]))

// ONLY approved transparent WebP cutouts present on disk today — NO silhouettes or broken images!
const VERIFIED_CHAR_CUTOUTS = new Set(['riya', 'kabir', 'aditya'])

export function ShoppingSceneStage({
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
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null)
  const [activeSound, setActiveSound] = useState<'v' | 'w'>('v')

  const isVwLab = session.id === 'spoken-v2-g05-l03-s11'
  const isAssessment = session.mode === 'assessment'
  const selectedMeta = selectedWord ? CORE_BY_WORD.get(selectedWord) : null
  const selectedObject = selectedObjectId ? OBJECT_BY_ID.get(selectedObjectId) : null

  const verifiedFriends = session.characters.filter(cid => VERIFIED_CHAR_CUTOUTS.has(cid))

  return (
    <div className={styles.stageContent}>
      {isVwLab ? (
        <div className={styles.phonicsLab}>
          <div className={styles.soundToggleRow}>
            <button type="button" data-active={activeSound === 'v'} onClick={() => setActiveSound('v')}>
              <strong>/v/</strong> Gentle V Sound (teeth on lip)
            </button>
            <button type="button" data-active={activeSound === 'w'} onClick={() => setActiveSound('w')}>
              <strong>/w/</strong> Round W Sound (rounded lips)
            </button>
          </div>
          {(() => {
            const group = activeSound === 'v' ? data.pronunciationLab.vSounds : data.pronunciationLab.wSounds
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
      ) : (
        verifiedFriends.length > 0 && (
          <div className={styles.friendsRow}>
            {verifiedFriends.map((cid, idx) => {
              const char = CHARACTER_BY_ID.get(cid)
              if (!char) return null
              const isHighlighted = highlightedCharacterId === cid
              return (
                <button
                  key={cid}
                  type="button"
                  className={styles.charSpot}
                  data-highlighted={isHighlighted}
                  style={{ '--char-accent': char.accentColor, animationDelay: `${idx * 0.4}s` } as React.CSSProperties}
                  onClick={() => onSpeakWord?.(char.name)}
                  aria-label={`Talk with ${char.name}`}
                >
                  <Image
                    src={char.image}
                    alt={`${char.name} at Bazaar Square`}
                    width={220}
                    height={340}
                    unoptimized
                    className={styles.charImg}
                  />
                  <span className={styles.charBadge}>{char.name}</span>
                </button>
              )
            })}
          </div>
        )
      )}

      {!isAssessment && !isVwLab && session.objects.length > 0 && (
        <div className={styles.productRow} role="group" aria-label="Fictional marketplace items">
          {session.objects.map(objId => {
            const item = OBJECT_BY_ID.get(objId)
            if (!item) return null
            return (
              <button
                key={objId}
                type="button"
                className={styles.productChip}
                data-selected={selectedObjectId === objId}
                onClick={() => {
                  setSelectedObjectId(prev => (prev === objId ? null : objId))
                  setSelectedWord(null)
                  onSpeakWord?.(item.label)
                }}
              >
                <ShoppingBag size={14} aria-hidden="true" />
                <span>{item.label}</span>
                {item.fictionalPrice > 0 && (
                  <span className={styles.priceTag}>
                    <Tag size={10} style={{ display: 'inline', marginRight: 2 }} aria-hidden="true" />
                    {item.fictionalPrice} coins
                  </span>
                )}
              </button>
            )
          })}
        </div>
      )}

      {!isAssessment && !isVwLab && (
        <div className={styles.vocabStrip} role="group" aria-label="Shopping vocabulary help">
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
                  setSelectedObjectId(null)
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
      ) : selectedObject && !isAssessment ? (
        <div className={styles.detailToast} role="note">
          <ShoppingBag size={16} aria-hidden="true" />
          <div>
            <strong>{selectedObject.label}</strong> ({selectedObject.quality})
            {selectedObject.fictionalPrice > 0 ? ` — ${selectedObject.fictionalPrice} fictional play coins` : ' — classroom prop'}
          </div>
        </div>
      ) : null}

      {lastEvaluation && (isAssessment || session.order >= 14) && (
        <div className={styles.rubricPanel} aria-label="Assessment rubric feedback">
          <header className={styles.rubricHeader}>
            <Award size={18} aria-hidden="true" />
            <strong>Bazaar Square Rubric</strong>
            <span className={styles.sourceBadge}>{lastEvaluation.decisionSource}</span>
          </header>
          <div className={styles.rubricGrid}>
            <div className={styles.rubricCell}><small>Vocabulary</small><strong>{lastEvaluation.rubric.vocabulary.score} / 4</strong></div>
            <div className={styles.rubricCell}><small>Grammar</small><strong>{lastEvaluation.rubric.grammar.score} / 4</strong></div>
            <div className={styles.rubricCell}><small>Fluency</small><strong>{lastEvaluation.rubric.fluency.score !== null ? `${lastEvaluation.rubric.fluency.score} / 4` : 'Unverified'}</strong></div>
            <div className={styles.rubricCell} data-unverified="true"><small>Pronunciation</small><strong>Unverified*</strong></div>
          </div>
          <p className={styles.rubricFootnote}>
            <CheckCircle2 size={14} aria-hidden="true" />
            <span>
              {lastEvaluation.sentenceCount} sentences · {lastEvaluation.wordCount} words · Focus: {lastEvaluation.focusSkill}
              {' '}*Acoustic scoring is required before certifying /v/ and /w/ clarity.
            </span>
          </p>
        </div>
      )}
    </div>
  )
}
