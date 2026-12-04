'use client'

import { useEffect, useRef, useState } from 'react'
import { gsap } from 'gsap'
import { useReducedMotion } from 'framer-motion'
import { Mic, Square, Volume2 } from 'lucide-react'
import { MissJulieCharacter } from '@/components/student/lesson/miss-julie-character'
import type { ImmersiveLessonStageProps } from '@/components/student/lesson/immersive-lesson-stage'
import { draftLessonFlow } from './activities'
import { class2TeachingScenes } from './scene-catalog'
import { class2AnimationClip } from './class2-animation-assets'
import styles from './class2-student-world.module.css'

/** Presentation only. ActivityEngine owns teaching, microphone, receipts and progression. */
export function Class2StudentWorld(props: ImmersiveLessonStageProps) {
  const reducedMotion = useReducedMotion()
  const [failedBackground, setFailedBackground] = useState('')
  const [typedAnswer, setTypedAnswer] = useState('')
  const [inputLanguage, setInputLanguage] = useState<'en-IN' | 'hi-IN' | 'mr-IN'>('en-IN')
  const [localSpeechStatus, setLocalSpeechStatus] = useState('')
  const sceneryRef = useRef<HTMLDivElement>(null)
  const teacherRef = useRef<HTMLDivElement>(null)
  const lessonRef = useRef<HTMLDivElement>(null)
  const feedbackRef = useRef<HTMLParagraphElement>(null)
  const beat = draftLessonFlow.find(item => item.activityKeys.includes(props.activity.activityKey || ''))
  const scene = beat ? class2TeachingScenes.find(item => item.beatId === beat.id) : undefined
  const environment = scene?.environment
  const independentActivity = props.activity.activityKey === 'class2-l01-v1-independent-feeling'
  const hasAttemptedIndependentResponse = Boolean(props.studentTurnText || props.transcript)
  const beatState: typeof props.julieState = beat?.animation === 'welcome' ? 'greeting'
    : beat?.animation === 'listening' ? 'listening'
      : beat?.animation === 'thinking' ? 'thinking'
        : beat?.animation === 'explaining' ? 'teaching'
          : beat?.animation === 'celebrating' ? 'celebrating' : 'modeling'
  const state = props.isRecording ? 'listening' : props.isProcessing ? 'thinking' : props.isJulieSpeaking ? 'speaking'
    : props.feedback ? 'encouraging' : beatState || props.julieState
  const clip = class2AnimationClip(state, 'right')
  const showModelSentence = !independentActivity || hasAttemptedIndependentResponse
  const busy = props.isProcessing || props.isJulieSpeaking
  const canSpeak = props.teacherReady && !busy && !props.isCompleted && props.audioEnabled !== false && !props.needsAudioGesture
  const speakLocally = () => {
    if (!props.localDraftAcceptance || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setLocalSpeechStatus('Local speech is unavailable; Miss Julie’s words remain visible.')
      return
    }
    const voice = window.speechSynthesis.getVoices().find(item =>
      item.localService && item.lang.toLowerCase() === inputLanguage.toLowerCase(),
    )
    if (!voice) {
      setLocalSpeechStatus(`No installed ${inputLanguage} voice is available; read Miss Julie’s words above.`)
      return
    }
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(props.julieMessage || props.canonicalPrompt || props.activity.prompt)
    utterance.lang = inputLanguage
    utterance.voice = voice
    utterance.onerror = () => setLocalSpeechStatus('Local speech could not play; Miss Julie’s words remain visible.')
    utterance.onend = () => setLocalSpeechStatus('')
    setLocalSpeechStatus('Miss Julie is speaking with an installed device voice.')
    window.speechSynthesis.speak(utterance)
  }

  useEffect(() => {
    const scenery = sceneryRef.current
    const teacher = teacherRef.current
    const lesson = lessonRef.current
    if (!scene || !scenery || !teacher || !lesson) return
    const context = gsap.context(() => {
      gsap.killTweensOf([scenery, teacher, lesson])
      if (reducedMotion) {
        gsap.set([scenery, teacher, lesson], { clearProps: 'all' })
        return
      }
      const offset = scene.entranceAnimation === 'arrive-from-left' ? -22
        : scene.entranceAnimation === 'arrive-from-right' ? 22 : 0
      const timeline = gsap.timeline()
      timeline.fromTo(scenery, { autoAlpha: .65, x: offset * .35 }, { autoAlpha: 1, x: 0, duration: .48, ease: 'power2.out' })
      timeline.fromTo(teacher, { autoAlpha: 0, x: offset, y: 8, scale: .98 }, {
        autoAlpha: 1, x: 0, y: 0, scale: 1, duration: .58, ease: 'power2.out',
      }, '-=.25')
      timeline.fromTo(lesson, { autoAlpha: .75, y: 10 }, { autoAlpha: 1, y: 0, duration: .32, ease: 'power1.out' }, '-=.28')
    })
    return () => context.revert()
  }, [reducedMotion, scene])

  useEffect(() => {
    const feedback = feedbackRef.current
    if (!feedback || !props.feedback || reducedMotion) return
    const timeline = gsap.timeline()
    timeline.fromTo(feedback, { scale: .98 }, { scale: 1.015, duration: .18, yoyo: true, repeat: 1, ease: 'sine.inOut' })
    return () => { timeline.kill() }
  }, [props.feedback, reducedMotion])

  if (!beat || !environment || !scene) return <section role="alert" className={styles.unavailable}>
    <h1>Miss Julie is preparing this activity</h1><p>Please ask your teacher to check this lesson.</p>
  </section>
  return <section className={styles.world} aria-label="Holidays Are Over learning adventure" data-class2-student-world data-activity-key={props.activity.activityKey}>
    <div ref={sceneryRef} className={styles.scenery} key={environment.id} aria-hidden="true">
      {failedBackground !== environment.background && <img src={environment.background} alt="" decoding="async" onError={() => setFailedBackground(environment.background)} />}
    </div>
    <header className={styles.header}><span>Holidays Are Over</span><span>Step {props.index + 1} of {props.totalActivities}</span></header>
    <div className={styles.stage}>
      <div ref={teacherRef} className={styles.teacher} data-gesture={scene.gesture}>
        <MissJulieCharacter state={state} isSpeaking={props.isJulieSpeaking} animationSrcOverride={clip?.src} poseSrcOverride={clip?.pose} />
      </div>
      <div ref={lessonRef} className={styles.lesson}>
        <p className={styles.chapter}>Class 2 · {beat.phase}</p>
        <h1>{beat.title}</h1>
        <p className={styles.caption} aria-live="polite">{props.julieMessage || props.canonicalPrompt || props.activity.prompt}</p>
        {props.feedback && <p ref={feedbackRef} role="status">{props.feedback}</p>}
        {(props.studentTurnText || props.transcript) && <p className={styles.answer}>You said: {props.studentTurnText || props.transcript}</p>}
        {props.modelSentence && showModelSentence && <p className={styles.model}>Try saying: {props.modelSentence}</p>}
      </div>
    </div>
    <footer className={styles.controls}>
      <p role="status" aria-live="polite">{props.statusText || (props.isRecording ? 'Listening to you' : 'Listen to Miss Julie, then take your turn.')}</p>
      {props.localDraftAcceptance && <form onSubmit={(event) => {
        event.preventDefault()
        const answer = typedAnswer.trim()
        if (!answer || props.isProcessing || props.isCompleted) return
        props.onSubmitText(answer, inputLanguage)
        setTypedAnswer('')
      }} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <label htmlFor="class2-local-language">Answer language</label>
        <select id="class2-local-language" value={inputLanguage} onChange={(event) => {
          if (event.target.value === 'en-IN' || event.target.value === 'hi-IN' || event.target.value === 'mr-IN') {
            setInputLanguage(event.target.value)
          }
        }}>
          <option value="en-IN">English</option>
          <option value="hi-IN">Hindi</option>
          <option value="mr-IN">Marathi</option>
        </select>
        <label htmlFor="class2-local-answer">Type your answer</label>
        <input id="class2-local-answer" aria-label="Type your answer" value={typedAnswer} onChange={(event) => setTypedAnswer(event.target.value)} maxLength={500} disabled={props.isProcessing || props.isCompleted} />
        <button type="submit" disabled={!typedAnswer.trim() || props.isProcessing || props.isCompleted}>Send answer</button>
      </form>}
      {localSpeechStatus && <p role="status" aria-live="polite">{localSpeechStatus}</p>}
      <div className={styles.buttons}>
        {props.localDraftAcceptance
          ? <button type="button" onClick={speakLocally} disabled={busy}><Volume2 aria-hidden="true" />Hear Miss Julie (device voice)</button>
          : <>
            {props.needsAudioGesture && <button type="button" onClick={props.onEnableAudio}>Enable sound</button>}
            <button type="button" onClick={props.onReplayJulie} disabled={props.isRecording || props.isProcessing || props.isJulieSpeaking}><Volume2 aria-hidden="true" />Listen again</button>
            {props.isRecording
              ? <button type="button" onClick={props.onStopMic}><Square aria-hidden="true" />Finish speaking</button>
              : <button type="button" onClick={props.onStartMic} disabled={!canSpeak}><Mic aria-hidden="true" />My turn</button>}
          </>}
        {props.isCompleted && <button type="button" onClick={props.onAdvance} disabled={busy}>Continue</button>}
      </div>
    </footer>
  </section>
}
