'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Image from 'next/image'
import { gsap } from 'gsap'
import { useReducedMotion } from 'framer-motion'
import { Check, House, Mic, Square, Users, Volume2 } from 'lucide-react'
import type { JulieVisualState } from '@/components/student/lesson/miss-julie-character'
import { TalkoraLogo } from '@/components/brand/talkora-logo'
import type { ImmersiveLessonStageProps } from '@/components/student/lesson/immersive-lesson-stage'
import { class2SceneEnvironments } from '../../class-02/level-01/scene-catalog'
import { Level7MissJulie } from '../../kg/level-07/Level7MissJulie'
import type { MissJulieState } from '../../kg/level-01/components/AnimatedMissJulie'
import styles from '../../class-02/level-01/class2-student-world.module.css'
import gradeStyles from './grade3-about-me-world.module.css'
import '../../kg/level-07/level-07-classroom.css'
import { ABOUT_ME_UNIT_PLAN, PERFORM_PROMPTS } from './activities'
import { MY_FAMILY_HOME_UNIT_PLAN } from '../level-02/activities'

const sceneByActivity: Record<string, keyof typeof class2SceneEnvironments> = {
  'g03-l01-week1-learn-words': 'word-grove',
  'g03-l01-week2-use-sentences': 'school-gate',
  'g03-l01-week3-perform-introduction': 'story-bridge',
  'g03-l01-week4-review': 'listening-meadow',
  'g03-l01-unit-check': 'school-gate',
  'g03-l02-learn-family-home-words': 'word-grove',
  'g03-l02-use-family-home-sentences': 'home-garden',
  'g03-l02-perform-family-home-roleplay': 'home-garden',
  'g03-l02-review-family-home': 'listening-meadow',
  'g03-l02-unit-check': 'home-garden',
}

const sceneSequence: Record<string, readonly (keyof typeof class2SceneEnvironments)[]> = {
  'g03-l01': ['word-grove', 'school-gate', 'story-bridge', 'listening-meadow', 'school-gate'],
  'g03-l02': ['word-grove', 'home-garden', 'home-garden', 'listening-meadow', 'home-garden'],
}

function contentText(activity: ImmersiveLessonStageProps['activity'], key: string): string {
  const value = activity.content?.[key]
  return typeof value === 'string' ? value.trim() : ''
}

function highlightWord(text: string, word: string) {
  if (!word || !text.toLocaleLowerCase().includes(word.toLocaleLowerCase())) return text
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return text.split(new RegExp(`(${escaped})`, 'gi')).map((part, index) =>
    part.toLocaleLowerCase() === word.toLocaleLowerCase()
      ? <mark className={gradeStyles.wordHighlight} key={`${part}-${index}`}>{part}</mark>
      : part)
}

function stageLabel(stage: string): string {
  const labels: Record<string, string> = {
    LISTEN_REPEAT: 'Learn',
    PRACTICE_ZONE: 'Use',
    ROLEPLAY: 'Perform',
    FINAL_CHALLENGE: 'Review',
    FINAL_TALK: 'Unit Check',
  }
  return labels[stage] || 'Speak and learn'
}

function iconFor(word: string) {
  return /family|mother|father|sister|brother|grandmother|grandfather|friend/i.test(word)
    ? 'people'
    : /home|house|room|kitchen|bedroom|garden|live|city|village/i.test(word)
      ? 'home'
      : null
}

function stageLabelExact(activityKey?: string, fallback?: string): string {
  if (activityKey?.startsWith('g03-l02-')) {
    if (activityKey.includes('learn')) return 'Learn'
    if (activityKey.includes('use')) return 'Use'
    if (activityKey.includes('perform')) return 'Perform'
    if (activityKey.includes('review')) return 'Review'
    if (activityKey.includes('unit-check')) return 'Unit Check'
  }
  if (activityKey?.startsWith('g03-l01-')) {
    if (activityKey.includes('week1')) return 'Learn'
    if (activityKey.includes('week2')) return 'Use'
    if (activityKey.includes('week3')) return 'Perform'
    if (activityKey.includes('week4')) return 'Review'
    if (activityKey.includes('unit-check')) return 'Unit Check'
  }
  return stageLabel(fallback || '')
}

type CurriculumItem = {
  word: string
  pronunciation?: string
  meaning?: string
  example?: string
  sentencePattern?: string
}

/** Student presentation only; the shared lesson engine owns voice, evaluation and progress. */
export function Grade3AboutMeWorld(props: ImmersiveLessonStageProps) {
  const reducedMotion = useReducedMotion()
  const [failedBackground, setFailedBackground] = useState('')
  const [curriculumIndex, setCurriculumIndex] = useState(0)
  const sceneryRef = useRef<HTMLDivElement>(null)
  const teacherRef = useRef<HTMLDivElement>(null)
  const lessonRef = useRef<HTMLElement>(null)
  const feedbackRef = useRef<HTMLParagraphElement>(null)
  const activity = props.activity
  const levelTwo = props.experienceId === 'g03-l02'
  const curriculumItems = useMemo<CurriculumItem[]>(() => {
    if (levelTwo) {
      if (activity.activityKey === 'g03-l02-learn-family-home-words') {
        return MY_FAMILY_HOME_UNIT_PLAN.vocabularyCards.map((item) => ({
          word: item.word, pronunciation: item.pronunciation, meaning: item.meaning, example: item.example,
        }))
      }
      if (activity.activityKey === 'g03-l02-use-family-home-sentences') {
        return MY_FAMILY_HOME_UNIT_PLAN.sentencePatterns.map((item) => ({
          word: item.example, sentencePattern: `${item.label}: ${item.pattern}`, meaning: item.example,
        }))
      }
      if (activity.activityKey === 'g03-l02-perform-family-home-roleplay') {
        return MY_FAMILY_HOME_UNIT_PLAN.rolePlayPrompts.map((item) => ({
          word: item.label, sentencePattern: item.question, meaning: item.frame,
        }))
      }
      if (activity.activityKey === 'g03-l02-review-family-home') {
        return [{ word: 'Review', sentencePattern: MY_FAMILY_HOME_UNIT_PLAN.review, meaning: 'Use the words and patterns you remember.' }]
      }
      return [{ word: 'Unit Check', sentencePattern: MY_FAMILY_HOME_UNIT_PLAN.unitCheck.task, meaning: MY_FAMILY_HOME_UNIT_PLAN.unitCheck.successCriteria }]
    }
    if (activity.activityKey === 'g03-l01-week1-learn-words') {
      return ABOUT_ME_UNIT_PLAN.vocabularyCards.map((item) => ({
        word: item.word, pronunciation: item.pronunciation, meaning: item.meaning, example: item.example,
      }))
    }
    if (activity.activityKey === 'g03-l01-week2-use-sentences') {
      return ABOUT_ME_UNIT_PLAN.sentencePatterns.map((item) => ({
        word: item.example, sentencePattern: `${item.label}: ${item.pattern}`, meaning: item.example,
      }))
    }
    if (activity.activityKey === 'g03-l01-week3-perform-introduction') {
      return PERFORM_PROMPTS.map((item) => ({
        word: item.label, sentencePattern: item.question, meaning: item.frame,
      }))
    }
    if (activity.activityKey === 'g03-l01-week4-review') {
      return [{ word: 'Review', sentencePattern: ABOUT_ME_UNIT_PLAN.reviewActivity, meaning: 'Say what you remember, then try again.' }]
    }
    return [{ word: 'Unit Check', sentencePattern: ABOUT_ME_UNIT_PLAN.unitCheck.task, meaning: ABOUT_ME_UNIT_PLAN.unitCheck.successCriteria }]
  }, [activity.activityKey, levelTwo])
  const curriculumItem = curriculumItems[Math.min(curriculumIndex, curriculumItems.length - 1)]

  useEffect(() => {
    setCurriculumIndex(0)
  }, [activity.activityKey, props.experienceId])

  const environmentKey = sceneByActivity[activity.activityKey || '']
  const environment = environmentKey ? class2SceneEnvironments[environmentKey] : undefined
  const grade3Background = levelTwo
    ? '/lessons/class-02/level-01/backgrounds/home-garden.webp'
    : '/lessons/class-03/classroom-background.webp'
  const authoredWord = curriculumItem?.word || contentText(activity, 'word') || contentText(activity, 'vocabularyWord') || activity.target || ''
  const responseWord = activity.stage === 'LISTEN_REPEAT' && /^[a-z]+$/i.test(props.modelSentence || '')
    ? props.modelSentence || ''
    : ''
  const word = responseWord || authoredWord
  const pronunciation = responseWord ? '' : curriculumItem?.pronunciation || contentText(activity, 'pronunciation')
  const meaning = responseWord ? '' : curriculumItem?.meaning || contentText(activity, 'meaning')
  const example = responseWord ? '' : curriculumItem?.example || contentText(activity, 'example') || activity.modelSentence || ''
  const sentencePattern = curriculumItem?.sentencePattern || contentText(activity, 'sentencePattern') || contentText(activity, 'pattern')
  const prompt = props.julieMessage || props.canonicalPrompt || activity.teacherPrompt || activity.prompt
  const stage = stageLabelExact(activity.activityKey, activity.stage)
  const busy = props.isProcessing || props.isJulieSpeaking
  const visualState: JulieVisualState = props.isRecording ? 'listening'
    : props.isJulieSpeaking ? 'speaking'
      : props.isProcessing ? 'thinking'
        : props.isCompleted ? 'celebrating'
          : props.isRetry ? 'gentle-correction'
            : props.teacherReady ? 'teaching' : props.julieState
  const julieState: MissJulieState = visualState === 'speaking'
    ? 'speaking'
    : visualState === 'listening'
      ? 'listening'
      : visualState === 'thinking'
        ? 'thinking'
        : visualState === 'greeting'
          ? 'idle'
          : visualState === 'teaching' || visualState === 'modeling'
            ? 'pointing'
            : visualState === 'encouraging' || visualState === 'gentle-correction'
              ? 'encouraging'
              : visualState === 'celebrating' || visualState === 'proud'
                ? 'celebrating'
                : 'idle'
  const canSpeak = props.teacherReady && !busy && !props.isCompleted &&
    props.audioEnabled !== false && !props.needsAudioGesture
  const phaseLabel = props.isRecording ? 'Your turn — I am listening'
    : props.isJulieSpeaking ? 'Listen to Miss Julie'
      : props.isProcessing ? 'Miss Julie is thinking'
        : props.isCompleted ? 'You did it — ready for the next step'
          : props.isRetry ? 'Let us try together'
            : canSpeak ? 'Your turn to speak' : 'Listen first'
  const wordIcon = iconFor(word)

  useEffect(() => {
    const scenery = sceneryRef.current
    const teacher = teacherRef.current
    const lesson = lessonRef.current
    if (!environment || !scenery || !teacher || !lesson) return
    const context = gsap.context(() => {
      gsap.killTweensOf([scenery, teacher, lesson])
      if (reducedMotion) {
        gsap.set([scenery, teacher, lesson], { clearProps: 'all' })
        return
      }
      const previousEnvironment = sceneSequence[props.experienceId || '']?.[props.index - 1]
      const entersNewEnvironment = props.index === 0 || previousEnvironment !== environmentKey
      const offset = entersNewEnvironment
        ? environment.entrance === 'left' ? -22 : 22
        : 0
      const timeline = gsap.timeline()
      timeline.fromTo(scenery, { autoAlpha: .72, scale: 1.025, x: offset * .25 }, {
        autoAlpha: 1, scale: 1, x: 0, duration: .72, ease: 'power2.out',
      })
      timeline.fromTo(teacher, { autoAlpha: .2, x: offset * .35, y: 5, scale: .98 }, {
        autoAlpha: 1, x: 0, y: 0, scale: 1, duration: .58, ease: 'power2.out',
      }, '-=.25')
      timeline.fromTo(lesson, { autoAlpha: .75, y: 10 }, {
        autoAlpha: 1, y: 0, duration: .32, ease: 'power1.out',
      }, '-=.28')
    })
    return () => context.revert()
  }, [environment, environmentKey, props.activity.id, props.experienceId, props.index, reducedMotion])

  useEffect(() => {
    const feedback = feedbackRef.current
    if (!feedback || !props.feedback || reducedMotion) return
    const timeline = gsap.timeline()
    timeline.fromTo(feedback, { scale: .98 }, {
      scale: 1.015, duration: .18, yoyo: true, repeat: 1, ease: 'sine.inOut',
    })
    return () => { timeline.kill() }
  }, [props.feedback, reducedMotion])

  if (!environment) {
    return <section role="alert" className={styles.unavailable}>
      <h1>Miss Julie is preparing this activity</h1>
      <p>This activity does not match the approved Grade 3 scene plan.</p>
    </section>
  }

  return (
    <section
      className={`${styles.world} ${gradeStyles.gradePremium} ${levelTwo ? gradeStyles.levelTwo : gradeStyles.levelOne}`}
      aria-label="Class 3 English classroom"
      data-grade3-student-world
      data-grade3-level={levelTwo ? '2' : '1'}
      data-activity-key={activity.activityKey}
      data-environment={environment.id}
      data-voice-phase={props.isRecording ? 'listening' : props.isJulieSpeaking ? 'speaking'
        : props.isProcessing ? 'thinking' : props.isCompleted ? 'complete'
          : canSpeak ? 'ready' : 'waiting'}
    >
      <div ref={sceneryRef} className={styles.scenery} key={environment.id} aria-hidden="true">
        {failedBackground !== grade3Background && <Image
          src={grade3Background}
          alt=""
          fill
          sizes="100vw"
          decoding="async"
          onError={() => setFailedBackground(grade3Background)}
        />}
      </div>
      <header className={`${styles.header} ${gradeStyles.topbar}`}>
        <div className={gradeStyles.brand}><TalkoraLogo /><b>Class 3</b></div>
        <div className={gradeStyles.lessonTitle}>
          <small>{stage}</small>
          <strong>{props.experienceId === 'g03-l02' ? 'My Family and Home' : 'About Me'}</strong>
        </div>
        <div className={styles.journey}>
          <span>{props.index + 1} / {props.totalActivities}</span>
          <div className={styles.journeyTrack} role="progressbar" aria-label="Lesson position"
            aria-valuemin={1} aria-valuemax={props.totalActivities} aria-valuenow={props.index + 1}>
            {Array.from({ length: props.totalActivities }, (_, index) => <i
              key={index}
              data-position={index < props.index ? 'past' : index === props.index ? 'current' : 'future'}
            />)}
          </div>
        </div>
      </header>

      <div className={styles.stage}>
        <div className={styles.visual}>
          <div className={styles.sceneLight} aria-hidden="true" />
          <div ref={teacherRef} className={styles.teacher}>
            <div className={`kg7-teacher-panel__character is-${julieState}`}>
              <Level7MissJulie state={julieState} reducedMotion={Boolean(reducedMotion)} />
            </div>
          </div>
          {wordIcon && word && <div className={gradeStyles.wordIllustration} aria-hidden="true">
            {wordIcon === 'people'
              ? <Users size={52} strokeWidth={1.6} />
              : <House size={52} strokeWidth={1.6} />}
          </div>}
        </div>

        <article ref={lessonRef} className={styles.lesson} aria-live="polite">
          <p className={styles.chapter}>{stage}</p>
          <h1>{activity.title}</h1>
          <p className={gradeStyles.shortInstruction}>{highlightWord(prompt, word)}</p>
          {word && <section className={gradeStyles.learningCard} aria-label={`Learn the word ${word}`}>
            <p className={gradeStyles.wordLabel}>{stage === 'Learn' ? 'SAY THE WORD' : 'TODAY’S IDEA'}</p>
            <p className={gradeStyles.targetWord} data-word-speaking={props.isJulieSpeaking}>
              {highlightWord(word, word)}
            </p>
            {pronunciation && <p className={gradeStyles.pronunciation}>Say it slowly: <strong>{pronunciation}</strong></p>}
            {meaning && <p className={gradeStyles.meaning}>{meaning}</p>}
          </section>}
          {sentencePattern && <p className={gradeStyles.sentencePattern}>{sentencePattern}</p>}
          {example && <p className={styles.model}>Example: {highlightWord(example, word)}</p>}
          {curriculumItems.length > 1 && <div className={gradeStyles.curriculumPager}>
            <span>{curriculumIndex + 1} / {curriculumItems.length}</span>
            <i className={gradeStyles.curriculumDots} aria-hidden="true">
              {curriculumItems.map((item, index) => (
                <b key={`${item.word}-${index}`} data-current={index === curriculumIndex} />
              ))}
            </i>
          </div>}
          {props.feedback && <p ref={feedbackRef} role="status" className={gradeStyles.feedback}>{props.feedback}</p>}
          {(props.studentTurnText || props.transcript) && <p className={styles.answer}>You said: {props.studentTurnText || props.transcript}</p>}
          {props.modelSentence && props.modelSentence !== example && <p className={styles.model}>Try saying: {props.modelSentence}</p>}
        </article>
      </div>

      <footer className={styles.controls}>
        <div className={styles.voiceStatus}>
          <span className={styles.voiceIndicator} aria-hidden="true"><i /><i /><i /><i /><i /></span>
          <p role="status" aria-live="polite"><strong>{phaseLabel}</strong><br />{props.statusText}</p>
        </div>
        <div className={styles.buttons}>
          {props.needsAudioGesture && <button type="button" onClick={props.onEnableAudio}>Enable sound</button>}
          <button className={styles.secondaryAction} type="button" onClick={props.onReplayJulie}
            disabled={props.isRecording || busy} aria-label="Replay Miss Julie">
            <Volume2 aria-hidden="true" /> Replay
          </button>
          <button className={styles.micAction} type="button"
            aria-label={props.isRecording ? 'Finish speaking' : phaseLabel}
            onClick={props.isRecording ? props.onStopMic : props.canInterruptTeacher ? props.onInterruptTeacher : props.onStartMic}
            disabled={!props.isRecording && !canSpeak && !props.canInterruptTeacher}>
            {props.isRecording ? <Square aria-hidden="true" /> : props.isCompleted ? <Check aria-hidden="true" /> : <Mic aria-hidden="true" />}
            <span>{props.isRecording ? 'Finish speaking' : phaseLabel}</span>
          </button>
          {props.isCompleted && <button type="button" onClick={props.onAdvance} disabled={busy}>
            Continue
          </button>}
        </div>
      </footer>
    </section>
  )
}
