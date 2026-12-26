'use client'

import { useState } from 'react'
import Image from 'next/image'
import { MissJulieCharacter, type JulieVisualState } from '@/components/student/lesson/miss-julie-character'
import { config } from './config'
import { ABOUT_ME_UNIT_PLAN } from './activities'
import styles from './about-me-staff-preview.module.css'

type PreviewSection = typeof ABOUT_ME_UNIT_PLAN.weeks[number]['stage'] | 'Unit Check'

type Props = {
  onStartLesson: () => void
}

const teacherMessages: Record<PreviewSection, string> = {
  Learn: 'Let’s meet our new words and notice their sounds.',
  Use: 'Let’s build short sentences with words we know.',
  Perform: 'Here is one way to introduce yourself in five sentences.',
  Review: 'Let’s remember the words, sentence patterns and sounds.',
  'Unit Check': 'This is a teacher-guided check. Nothing is recorded in this preview.',
}

const teacherStates: Record<PreviewSection, JulieVisualState> = {
  Learn: 'teaching',
  Use: 'modeling',
  Perform: 'modeling',
  Review: 'thinking',
  'Unit Check': 'teaching',
}

export default function AboutMeStaffPreview({ onStartLesson }: Props) {
  const [selectedSection, setSelectedSection] = useState<PreviewSection>('Learn')
  const selectedWeek = ABOUT_ME_UNIT_PLAN.weeks.find(({ stage }) => stage === selectedSection)

  return (
    <div className={styles.preview}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>CLASS 3 <span aria-hidden="true">/</span> LEVEL 01</p>
          <h1>{config.title}</h1>
          <p className={styles.subtitle}>A classroom rehearsal for talking about ourselves.</p>
        </div>
        <div className={styles.headerActions}>
          <div className={styles.draftBadge}><span aria-hidden="true" /> STAFF PREVIEW · DRAFT ONLY</div>
          <button className={styles.startLesson} onClick={onStartLesson} type="button">
            Start Lesson
          </button>
        </div>
      </header>

      <div className={styles.navigation}>
        <nav className={styles.stageNav} aria-label="About Me learning stages">
          {ABOUT_ME_UNIT_PLAN.weeks.map((week, index) => (
            <button
              aria-pressed={selectedSection === week.stage}
              aria-controls="about-me-smartboard"
              className={styles.stageButton}
              key={week.stage}
              onClick={() => setSelectedSection(week.stage)}
              type="button"
            >
              <span className={styles.stepNumber}>{String(index + 1).padStart(2, '0')}</span>
              <span className={styles.stageButtonText}>
                <strong>{week.stage}</strong>
                <small>Week {week.week}</small>
              </span>
            </button>
          ))}
        </nav>
        <div className={styles.checkNav}>
          <span>END OF UNIT</span>
          <button
            aria-pressed={selectedSection === 'Unit Check'}
            aria-controls="about-me-smartboard"
            className={styles.checkButton}
            onClick={() => setSelectedSection('Unit Check')}
            type="button"
          >
            Unit Check
          </button>
        </div>
      </div>

      <section className={styles.classroom} aria-label="About Me classroom preview">
        <Image
          alt=""
          className={styles.background}
          fill
          priority
          sizes="(max-width: 760px) 100vw, 1440px"
          src="/lessons/class-03/classroom-background.webp"
        />
        <div className={styles.backgroundWash} aria-hidden="true" />
        <div className={styles.lessonArea}>
          <aside className={styles.teacherPanel} aria-label="Miss Julie, teaching companion">
            <div className={styles.teacherIntro}>
              <span className={styles.teacherLabel}>YOUR TEACHER</span>
              <h2>Miss Julie</h2>
            </div>
            <div className={styles.speechBubble} aria-live="polite">
              <span className={styles.speechTail} aria-hidden="true" />
              {teacherMessages[selectedSection]}
            </div>
            <div className={styles.teacherPortrait}>
              <MissJulieCharacter state={teacherStates[selectedSection]} />
            </div>
          </aside>

          <section className={styles.boardFrame} aria-labelledby="smartboard-title">
            <div className={styles.board}>
              <header className={styles.boardHeader}>
                <div>
                  <span className={styles.boardLabel}>CLASSROOM SMARTBOARD</span>
                  <h2 id="smartboard-title">{selectedSection}</h2>
                </div>
                <span className={styles.weekBadge}>
                  {selectedWeek ? `WEEK ${selectedWeek.week} OF 4` : 'END-OF-UNIT CHECK'}
                </span>
              </header>

              <div
                aria-atomic="true"
                aria-live="polite"
                className={styles.boardContent}
                id="about-me-smartboard"
                key={selectedSection}
              >
                {selectedSection === 'Learn' && <LearnContent />}
                {selectedSection === 'Use' && <UseContent />}
                {selectedSection === 'Perform' && <PerformContent />}
                {selectedSection === 'Review' && <ReviewContent />}
                {selectedSection === 'Unit Check' && <UnitCheckContent />}
              </div>
            </div>
          </section>
        </div>
      </section>

      <footer className={styles.previewNote}>
        <strong>Teacher preview only</strong>
        <span>Start Lesson opens the shared classroom flow with Talkora voice and a staff-only microphone preview. Transcripts stay temporary; no answers, scores, rewards, or progress are saved.</span>
      </footer>
    </div>
  )
}

function LearnContent() {
  return (
    <>
      <p className={styles.objective}>{ABOUT_ME_UNIT_PLAN.weeks[0].objective}</p>
      <div className={styles.vocabularyGrid}>
        {ABOUT_ME_UNIT_PLAN.vocabularyCards.map((card, index) => (
          <article className={styles.vocabularyCard} key={card.word}>
            <span className={styles.cardNumber} aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
            <h3>{card.word}</h3>
            <p>{card.meaning}</p>
            <small>“{card.example}”</small>
          </article>
        ))}
      </div>
      <section className={styles.soundFocus} aria-labelledby="sound-focus-title">
        <div>
          <span className={styles.miniLabel}>SAY IT CLEARLY</span>
          <h3 id="sound-focus-title">Sound focus</h3>
        </div>
        <div className={styles.soundGroup}>
          <strong>Starting sounds</strong>
          <p>{ABOUT_ME_UNIT_PLAN.pronunciationTargets.clusters.map(({ word, sound }) => `${word} · ${sound}`).join(' | ')}</p>
        </div>
        <div className={styles.soundGroup}>
          <strong>Word endings</strong>
          <p>{ABOUT_ME_UNIT_PLAN.pronunciationTargets.endings.map(({ word, sound }) => `${word} · ${sound}`).join(' | ')}</p>
        </div>
      </section>
    </>
  )
}

function UseContent() {
  return (
    <>
      <p className={styles.objective}>Build short present-simple sentences. Learners may use a model or made-up details.</p>
      <div className={styles.patternGrid}>
        {ABOUT_ME_UNIT_PLAN.sentencePatterns.map((item, index) => (
          <article className={styles.patternCard} key={item.label}>
            <span className={styles.patternNumber}>{String(index + 1).padStart(2, '0')}</span>
            <div>
              <span className={styles.miniLabel}>{item.label}</span>
              <h3>{item.pattern}</h3>
              <p>For example: <strong>{item.example}</strong></p>
            </div>
          </article>
        ))}
      </div>
      <section className={styles.guidedPractice} aria-labelledby="guided-practice-title">
        <h3 id="guided-practice-title">Guided practice examples</h3>
        <ol>
          {ABOUT_ME_UNIT_PLAN.guidedPractice.map((example) => <li key={example}>{example}</li>)}
        </ol>
      </section>
    </>
  )
}

function PerformContent() {
  return (
    <>
      <div className={styles.objectiveBanner}>
        <span className={styles.objectiveIcon} aria-hidden="true">5</span>
        <div>
          <span className={styles.miniLabel}>SPEAKING OBJECTIVE</span>
          <h3>Share five connected sentences about yourself.</h3>
          <p>{ABOUT_ME_UNIT_PLAN.weeks[2].teacherPrompt}</p>
        </div>
      </div>
      <section className={styles.modelIntroduction} aria-labelledby="model-title">
        <div className={styles.sectionHeading}>
          <div>
            <span className={styles.miniLabel}>A FRIENDLY MODEL</span>
            <h3 id="model-title">One way to introduce yourself</h3>
          </div>
          <span className={styles.exampleBadge}>SAMPLE</span>
        </div>
        <ol>
          {ABOUT_ME_UNIT_PLAN.modelIntroduction.map((sentence, index) => (
            <li key={sentence}><span>{index + 1}</span>{sentence}</li>
          ))}
        </ol>
      </section>
      <p className={styles.privacyNote}>{ABOUT_ME_UNIT_PLAN.privacyNote}</p>
    </>
  )
}

function ReviewContent() {
  return (
    <>
      <p className={styles.objective}>{ABOUT_ME_UNIT_PLAN.weeks[3].objective}</p>
      <section className={styles.recap} aria-labelledby="recap-title">
        <span className={styles.miniLabel}>WORD RECAP</span>
        <h3 id="recap-title">Our ten words</h3>
        <div className={styles.wordChips}>
          {ABOUT_ME_UNIT_PLAN.vocabulary.map((word, index) => (
            <span className={styles.wordChip} key={word}><small>{String(index + 1).padStart(2, '0')}</small>{word}</span>
          ))}
        </div>
      </section>
      <div className={styles.reminderGrid}>
        <section className={styles.reminderCard}>
          <span className={styles.miniLabel}>GRAMMAR REMINDER</span>
          <h3>Present simple</h3>
          <p>{ABOUT_ME_UNIT_PLAN.grammar}</p>
        </section>
        <section className={styles.reminderCard}>
          <span className={styles.miniLabel}>PRONUNCIATION REMINDER</span>
          <h3>Clear sounds, clear endings</h3>
          <p>Practise the starting sounds in friend, school and class. Finish the words age, class and friend clearly.</p>
        </section>
      </div>
      <section className={styles.reviewPrompt}>
        <span className={styles.miniLabel}>TEACHER-LED RECAP · EXAMPLE</span>
        <p>{ABOUT_ME_UNIT_PLAN.reviewActivity}</p>
      </section>
    </>
  )
}

function UnitCheckContent() {
  return (
    <>
      <div className={styles.unitTask}>
        <span className={styles.miniLabel}>SPEAKING CHECK</span>
        <h3>Five target words + a five-sentence introduction</h3>
        <p>{ABOUT_ME_UNIT_PLAN.unitCheck.task}</p>
      </div>
      <div className={styles.rubricHeader}>
        <h3>Spoken evidence</h3>
        <span>No accent or acoustic pronunciation score</span>
      </div>
      <div className={styles.rubricList}>
        {[
          { title: 'Vocabulary', detail: 'Use at least five distinct target words.' },
          { title: 'Sentence evidence', detail: 'Say the five simple introduction patterns.' },
        ].map((item) => (
          <article className={styles.rubricRow} key={item.title}>
            <div>
              <h4>{item.title}</h4>
              <p>{item.detail}</p>
            </div>
            <span className={styles.scoreEvidence}>Heard</span>
          </article>
        ))}
      </div>
      <p className={styles.scoringNote}>{ABOUT_ME_UNIT_PLAN.unitCheck.scoringStatus} {ABOUT_ME_UNIT_PLAN.unitCheck.progressionRule}</p>
    </>
  )
}
