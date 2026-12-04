'use client'

import Image from 'next/image'
import Link from 'next/link'
import { ArrowLeft, ArrowRight, Check, CircleAlert, LoaderCircle, Trophy, Volume2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { MultipleChoiceResponse } from '@/components/student/lesson/activity-response'
import { SpeakButton } from '@/components/lessons/speak-button'
import { TalkoraLoader } from '@/components/student/talkora-loader'
import { MissJulieCharacter } from '@/components/student/lesson/miss-julie-character'
import { talkoraAssets } from '@/config/talkora-assets'
import { useMissJulieVoice } from '@/hooks/use-miss-julie-voice'
import {
  class1VolumeService,
  type Class1VolumeActivity,
  type Class1VolumePackage,
} from '@/services/class1-volume-service'

import styles from './class1-volume-player.module.css'

export function Class1VolumePlayer({ volumeId }: { volumeId: string }) {
  const [volume, setVolume] = useState<Class1VolumePackage | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [videoEnded, setVideoEnded] = useState(false)
  const [videoError, setVideoError] = useState('')
  const [videoSaving, setVideoSaving] = useState(false)
  const [videoSaveError, setVideoSaveError] = useState('')
  const [practiceStarted, setPracticeStarted] = useState(false)
  const [activeActivityId, setActiveActivityId] = useState('')
  const [selectedAnswer, setSelectedAnswer] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [attemptError, setAttemptError] = useState('')
  const [feedback, setFeedback] = useState<{ correct: boolean; message: string } | null>(null)
  const [julieMessage, setJulieMessage] = useState('Let’s learn our five vowel letters together!')
  const activityStartedAt = useRef(new Date().toISOString())
  const julie = useMissJulieVoice()

  const loadVolume = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      const result = await class1VolumeService.getVolume(volumeId)
      setVolume(result)
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : 'This volume could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [volumeId])

  useEffect(() => {
    void loadVolume()
  }, [loadVolume])

  useEffect(() => {
    if (!volume || activeActivityId) return
    const firstIncomplete = volume.activities.find(
      (activity) => !volume.completedActivityIds.includes(activity.id),
    )
    setActiveActivityId(firstIncomplete?.id || '')
  }, [activeActivityId, volume])

  const activeActivity = useMemo(
    () => volume?.activities.find((activity) => activity.id === activeActivityId) || null,
    [activeActivityId, volume],
  )

  const markVideoComplete = useCallback(async () => {
    setVideoSaving(true)
    setVideoSaveError('')
    try {
      const updated = await class1VolumeService.completeVideo(volumeId)
      setVolume(updated)
      setVideoEnded(true)
    } catch (cause) {
      setVideoSaveError(cause instanceof Error ? cause.message : 'Video progress could not be saved.')
    } finally {
      setVideoSaving(false)
    }
  }, [volumeId])

  const submitAnswer = useCallback(async (activity: Class1VolumeActivity, answer: string) => {
    if (!volume || submitting || feedback?.correct) return
    setSubmitting(true)
    setAttemptError('')
    try {
      const result = await class1VolumeService.submitAttempt(volumeId, activity.id, {
        answer,
        startedAt: activityStartedAt.current,
        hintsUsed: 0,
        idempotencyKey: window.crypto.randomUUID(),
      })
      setVolume((current) => current ? { ...current, ...result.progress } : current)
      const message = result.attempt.correct
        ? 'Wonderful work! You got it right.'
        : 'Good try. Listen to the prompt and choose again.'
      setJulieMessage(message)
      setFeedback({ correct: result.attempt.correct, message: result.attempt.feedback })
      if (result.attempt.correct) {
        void julie.speak(message, `class1-volume:${activity.id}:${result.attempt.attemptNumber}`, 'PAGE_GUIDANCE')
      }
    } catch (cause) {
      setAttemptError(cause instanceof Error ? cause.message : 'Your answer could not be saved. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }, [feedback?.correct, julie.speak, submitting, volume, volumeId])

  const handleTranscript = useCallback((activity: Class1VolumeActivity, transcript: string) => {
    void submitAnswer(activity, transcript)
  }, [submitAnswer])

  const handleActiveTranscript = useCallback((transcript: string) => {
    if (activeActivity) handleTranscript(activeActivity, transcript)
  }, [activeActivity, handleTranscript])

  const handleMicrophoneRetry = useCallback(() => {
    setFeedback(null)
    setAttemptError('')
  }, [])

  const startPractice = () => {
    activityStartedAt.current = new Date().toISOString()
    setPracticeStarted(true)
  }

  const continuePractice = () => {
    if (!volume) return
    const nextActivity = volume.activities.find(
      (activity) => !volume.completedActivityIds.includes(activity.id),
    )
    setActiveActivityId(nextActivity?.id || '')
    setSelectedAnswer('')
    setFeedback(null)
    setAttemptError('')
    activityStartedAt.current = new Date().toISOString()
  }

  if (loading) return <TalkoraLoader compact message="Opening your vowel lesson..." />

  if (loadError || !volume) {
    return (
      <main className={styles.page}>
        <div className={styles.errorCard} role="alert">
          <CircleAlert aria-hidden="true" />
          <p>{loadError || 'This volume could not be loaded.'}</p>
          <button type="button" className={styles.primaryButton} onClick={() => void loadVolume()}>
            Try again
          </button>
          <Link href="/student/class-1" className={styles.backLink}>Back to Class 1 Volumes</Link>
        </div>
      </main>
    )
  }

  const activityProgress = volume.activityCount
    ? Math.round((volume.completedActivityCount / volume.activityCount) * 100)
    : 0
  const videoComplete = Boolean(volume.videoCompletedAt)
  const practiceComplete = volume.status === 'completed'

  return (
    <main className={styles.page}>
      <header className={styles.topBar}>
        <Link href="/student/class-1" className={styles.backLink}>
          <ArrowLeft size={18} aria-hidden="true" /> Class 1 Volumes
        </Link>
        <span className={styles.volumeTag}>VOLUME {String(volume.order).padStart(2, '0')}</span>
      </header>

      <section className={styles.hero}>
        <div>
          <p className={styles.kicker}>CLASS 1 · VOLUME {volume.order}</p>
          <h1>{volume.title}</h1>
          <p>{volume.description}</p>
        </div>
        <div className={styles.heroCharacter}>
          <MissJulieCharacter
            state={feedback?.correct ? 'celebrating' : feedback ? 'gentle-correction' : 'teaching'}
            isSpeaking={julie.isSpeaking}
          />
        </div>
      </section>

      <section className={styles.videoSection} aria-labelledby="video-heading">
        <div className={styles.sectionHeading}>
          <div>
            <p className={styles.kicker}>FIRST, WATCH TOGETHER</p>
            <h2 id="video-heading">Meet the vowels</h2>
          </div>
          {videoComplete && <span className={styles.completeBadge}><Check size={16} /> Watched</span>}
        </div>
        <video
          className={styles.video}
          controls
          playsInline
          preload="metadata"
          aria-label="Class 1 Vowels lesson video"
          onEnded={() => {
            setVideoEnded(true)
            void markVideoComplete()
          }}
          onError={() => setVideoError('The lesson video could not be played. Check your connection and try again.')}
          onLoadedData={() => setVideoError('')}
        >
          <source src={volume.video.src} type={volume.video.mimeType} />
          Your browser does not support this lesson video.
        </video>
        {videoError && <p className={styles.errorText} role="alert">{videoError}</p>}
        {videoSaving && <p className={styles.statusText} role="status"><LoaderCircle className={styles.spin} size={16} /> Saving your video progress…</p>}
        {videoSaveError && (
          <div className={styles.inlineError} role="alert">
            <p>{videoSaveError}</p>
            {videoEnded && <button type="button" className={styles.secondaryButton} onClick={() => void markVideoComplete()}>Retry saving</button>}
          </div>
        )}
        {!videoComplete && !videoEnded && <p className={styles.helperText}>You can pause or replay the video. Practice opens when it finishes.</p>}
        {videoComplete && <p className={styles.helperText}>You can replay the video any time. Your practice progress is saved as you go.</p>}
        {!practiceStarted && (
          <button
            type="button"
            className={styles.primaryButton}
            onClick={startPractice}
            disabled={!videoComplete || videoSaving}
          >
            Start vowel practice <ArrowRight size={18} aria-hidden="true" />
          </button>
        )}
      </section>

      {practiceStarted && (
        <section className={styles.practiceSection} aria-labelledby="practice-heading">
          <div className={styles.sectionHeading}>
            <div>
              <p className={styles.kicker}>YOUR TURN</p>
              <h2 id="practice-heading">Practice the vowels</h2>
            </div>
            <span className={styles.progressCount}>{volume.completedActivityCount} / {volume.activityCount}</span>
          </div>
          <div
            className={styles.progressTrack}
            role="progressbar"
            aria-label="Vowel practice progress"
            aria-valuemin={0}
            aria-valuemax={volume.activityCount}
            aria-valuenow={volume.completedActivityCount}
          >
            <span style={{ width: `${activityProgress}%` }} />
          </div>

          {practiceComplete || !activeActivity ? (
            <div className={styles.completionCard} role="status">
              <Trophy size={34} aria-hidden="true" />
              <h3>You learned A, E, I, O, U!</h3>
              <p>Great work recognizing, matching, and saying all five vowels.</p>
              <Link href="/student/class-1" className={styles.primaryButton}>
                Back to volumes <ArrowRight size={18} aria-hidden="true" />
              </Link>
            </div>
          ) : (
            <article className={styles.activityCard}>
              <div className={styles.activityTitleRow}>
                <span className={styles.activityNumber}>ACTIVITY {activeActivity.order}</span>
                <button
                  type="button"
                  className={styles.listenButton}
                  onClick={() => void julie.speak(activeActivity.prompt, `class1-prompt:${activeActivity.id}`, 'PAGE_GUIDANCE')}
                  aria-label="Hear Miss Julie read the question"
                >
                  <Volume2 size={18} aria-hidden="true" /> Hear the question
                </button>
              </div>
              <h3>{activeActivity.title}</h3>
              <p className={styles.prompt}>{activeActivity.prompt}</p>

              {activeActivity.type === 'MCQ' && activeActivity.choices && (
                <>
                  <MultipleChoiceResponse
                    choices={activeActivity.choices}
                    selected={selectedAnswer}
                    disabled={submitting || feedback?.correct === true}
                    label="Choose one answer:"
                    onSelect={(answer) => {
                      setSelectedAnswer(answer)
                      setFeedback(null)
                      setAttemptError('')
                    }}
                  />
                  <button
                    type="button"
                    className={styles.primaryButton}
                    onClick={() => void submitAnswer(activeActivity, selectedAnswer)}
                    disabled={!selectedAnswer || submitting || feedback?.correct === true}
                  >
                    {submitting ? 'Checking…' : 'Check answer'}
                  </button>
                </>
              )}

              {activeActivity.type === 'SPEAK_PROMPT' && activeActivity.phrase && !feedback?.correct && (
                <SpeakButton
                  key={activeActivity.id}
                  phrase={activeActivity.phrase}
                  onTranscript={handleActiveTranscript}
                  onComplete={handleMicrophoneRetry}
                />
              )}

              {submitting && <p className={styles.statusText} role="status"><LoaderCircle className={styles.spin} size={16} /> Miss Julie is checking…</p>}
              {feedback && (
                <p className={feedback.correct ? styles.successText : styles.retryText} role="status">
                  {feedback.correct ? <Check size={18} aria-hidden="true" /> : <CircleAlert size={18} aria-hidden="true" />}
                  {feedback.message}
                </p>
              )}
              {attemptError && <p className={styles.errorText} role="alert">{attemptError}</p>}

              {feedback?.correct && (
                <button type="button" className={styles.primaryButton} onClick={continuePractice}>
                  Next activity <ArrowRight size={18} aria-hidden="true" />
                </button>
              )}

              <div className={styles.julieNote} aria-live="polite">
                <Image
                  src={julie.isSpeaking ? talkoraAssets.julie.speaking : talkoraAssets.julie.encouraging}
                  alt=""
                  width={52}
                  height={68}
                  aria-hidden="true"
                />
                <div>
                  <strong>Miss Julie</strong>
                  <p>{julieMessage}</p>
                </div>
              </div>
            </article>
          )}
        </section>
      )}
    </main>
  )
}
