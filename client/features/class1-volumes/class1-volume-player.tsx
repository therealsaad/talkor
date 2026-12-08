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

const initialVolumeTitles: Record<string, string> = {
  'g01-v01': 'Vowels',
  'g01-v02': 'Two-Letter Words',
}

const TWO_LETTER_CLUES: Record<string, { emoji: string; label: string }> = {
  MY: { emoji: '📖', label: 'Something I can call my own' },
  NO: { emoji: '🛑', label: 'The word we say when we disagree' },
  OF: { emoji: '🥛', label: 'A little word inside a phrase' },
  SO: { emoji: '😊', label: 'How we can feel very happy' },
  TO: { emoji: '🏫', label: 'A word used when going somewhere' },
  WE: { emoji: '👧🏽🧒🏽', label: 'You and I together' },
}

const TWO_LETTER_AUDIO: Record<number, string> = {
  1: 'MY', 2: 'NO', 3: 'OF', 4: 'SO', 5: 'TO', 6: 'WE',
  7: 'MY', 8: 'NO', 9: 'OF', 10: 'SO', 11: 'TO', 12: 'WE',
  13: 'MY', 14: 'OF', 15: 'WE',
  18: 'This is blank bag.', 19: 'Blank are friends.', 20: 'I go blank school.', 21: 'A cup blank milk.', 22: 'I am blank happy!',
  23: 'MY, NO', 24: 'OF, SO', 25: 'TO, WE',
}

export function Class1VolumePlayer({ volumeId }: { volumeId: string }) {
  const [loadedVolume, setLoadedVolume] = useState<Class1VolumePackage | null>(null)
  const volume = loadedVolume?.id === volumeId ? loadedVolume : null
  const [loadFailure, setLoadFailure] = useState<{ volumeId: string; message: string } | null>(null)
  const loadError = loadFailure?.volumeId === volumeId ? loadFailure.message : ''
  const loading = !volume && !loadError
  const [videoEnded, setVideoEnded] = useState(false)
  const [videoError, setVideoError] = useState('')
  const [videoSaving, setVideoSaving] = useState(false)
  const [videoSaveError, setVideoSaveError] = useState('')
  const [selectedAnswer, setSelectedAnswer] = useState('')
  const [letterOrder, setLetterOrder] = useState<string[]>([])
  const [selectedOptionIds, setSelectedOptionIds] = useState<string[]>([])
  const [matchingSelections, setMatchingSelections] = useState<Array<{ left: string; right: string }>>([])
  const [selectedMatchingLeft, setSelectedMatchingLeft] = useState('')
  const [sequentialStep, setSequentialStep] = useState(0)
  const [sequentialAnswers, setSequentialAnswers] = useState<string[]>([])
  const [feedbackPlaybackDone, setFeedbackPlaybackDone] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [attemptError, setAttemptError] = useState('')
  const [feedback, setFeedback] = useState<{ correct: boolean; message: string } | null>(null)
  const [julieMessage, setJulieMessage] = useState('Let’s learn together!')
  const activityStartedAt = useRef(new Date().toISOString())
  const videoRef = useRef<HTMLVideoElement>(null)
  const maximumVideoTimeRef = useRef(0)
  const lastVideoTimeRef = useRef(0)
  const videoCheckpointsRef = useRef<number[]>([])
  const videoCompletionHandledRef = useRef(false)
  const [videoBlocked, setVideoBlocked] = useState(false)
  const correctAdvanceTimerRef = useRef<number | undefined>(undefined)
  const loadRequestRef = useRef(0)
  const julie = useMissJulieVoice()
  const speak = julie.speak
  const loadingTitle = volume?.title ?? initialVolumeTitles[volumeId]
  const loadingMessage = loadingTitle
    ? `Opening your ${loadingTitle} lesson...`
    : 'Opening your lesson...'

  const loadVolume = useCallback(async () => {
    const requestId = ++loadRequestRef.current
    try {
      const result = await class1VolumeService.getVolume(volumeId)
      if (requestId !== loadRequestRef.current) return
      setLoadedVolume(result)
      setLoadFailure(null)
      setJulieMessage(`Let’s learn ${result.title} together!`)
    } catch (cause) {
      if (requestId !== loadRequestRef.current) return
      setLoadFailure({
        volumeId,
        message: cause instanceof Error ? cause.message : 'This volume could not be loaded.',
      })
    }
  }, [volumeId])

  useEffect(() => {
    let active = true
    const requestId = ++loadRequestRef.current
    void class1VolumeService.getVolume(volumeId)
      .then((result) => {
        if (!active || requestId !== loadRequestRef.current) return
        setLoadedVolume(result)
        setLoadFailure(null)
        setJulieMessage(`Let’s learn ${result.title} together!`)
      })
      .catch((cause: unknown) => {
        if (!active || requestId !== loadRequestRef.current) return
        setLoadFailure({
          volumeId,
          message: cause instanceof Error ? cause.message : 'This volume could not be loaded.',
        })
      })

    return () => {
      active = false
      loadRequestRef.current += 1
    }
  }, [volumeId])

  const loadedVolumeId = volume?.id
  const videoCompletedAt = volume?.videoCompletedAt
  useEffect(() => {
    if (!loadedVolumeId || videoCompletedAt) return
    const video = videoRef.current
    if (!video) return
    void video.play().catch(() => setVideoBlocked(true))
  }, [loadedVolumeId, videoCompletedAt])

  useEffect(() => {
    const preventPlaybackShortcuts = (event: KeyboardEvent) => {
      if ([' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'k', 'K', 'j', 'J', 'l', 'L', 'Escape'].includes(event.key)) {
        event.preventDefault()
        event.stopPropagation()
      }
    }
    window.addEventListener('keydown', preventPlaybackShortcuts, true)
    return () => window.removeEventListener('keydown', preventPlaybackShortcuts, true)
  }, [])

  useEffect(() => () => {
    if (correctAdvanceTimerRef.current !== undefined) window.clearTimeout(correctAdvanceTimerRef.current)
  }, [])

  const activeActivity = useMemo(
    () => volume?.activities.find((activity) => !volume.completedActivityIds.includes(activity.id)) || null,
    [volume],
  )

  const markVideoComplete = useCallback(async () => {
    if (!volume || videoCompletionHandledRef.current) return
    const video = videoRef.current
    if (!video || !video.ended) return
    const threshold = Math.max(88, video.duration - 2)
    if (!Number.isFinite(video.duration) || video.currentTime < threshold || maximumVideoTimeRef.current < threshold) {
      setVideoError('The introduction did not finish naturally. Replay it from the beginning.')
      return
    }
    videoCompletionHandledRef.current = true
    setVideoSaving(true)
    setVideoSaveError('')
    try {
      const updated = await class1VolumeService.completeVideo(volumeId, {
        playbackId: volume.playbackId,
        watchedSeconds: maximumVideoTimeRef.current,
        durationSeconds: video.duration,
        checkpoints: videoCheckpointsRef.current,
      })
      setLoadedVolume(updated)
    } catch (cause) {
      videoCompletionHandledRef.current = false
      setVideoSaveError(cause instanceof Error ? cause.message : 'Video progress could not be saved.')
    } finally {
      setVideoSaving(false)
    }
  }, [volume, volumeId])

  const submitAnswer = useCallback(async (activity: Class1VolumeActivity, answer: string) => {
    if (!volume || submitting || feedback?.correct) return
    setSubmitting(true)
    setAttemptError('')
    try {
      let submittedAnswer = answer
      if (activity.type === 'LISTENING_CHOICE' || activity.type === 'MISSING_LETTER' || activity.type === 'SENTENCE_COMPLETION') {
        submittedAnswer = JSON.stringify({ optionId: answer })
      } else if (activity.type === 'LETTER_ORDER') {
        submittedAnswer = JSON.stringify({ order: letterOrder.join('') })
      } else if (activity.type === 'MULTIPLE_SELECT') {
        submittedAnswer = JSON.stringify({ optionIds: selectedOptionIds })
      } else if (activity.type === 'MATCHING') {
        submittedAnswer = JSON.stringify({ pairs: matchingSelections })
      } else if (activity.type === 'SEQUENTIAL_SPEAK') {
        submittedAnswer = answer.trim().startsWith('{')
          ? answer
          : JSON.stringify({ steps: sequentialAnswers })
      }
      const result = await class1VolumeService.submitAttempt(volumeId, activity.id, {
        answer: submittedAnswer,
        startedAt: activityStartedAt.current,
        hintsUsed: 0,
        idempotencyKey: window.crypto.randomUUID(),
      })
      setLoadedVolume((current) => current ? { ...current, ...result.progress } : current)
      const message = result.attempt.correct
        ? 'Wonderful work! You got it right.'
        : 'Good try. Listen to the prompt and choose again.'
      setJulieMessage(message)
      setFeedback({ correct: result.attempt.correct, message: result.attempt.feedback })
      if (result.attempt.correct) {
        setFeedbackPlaybackDone(false)
        void speak(message, `class1-volume:${activity.id}:${result.attempt.attemptNumber}`, 'FEEDBACK')
          .then((playback) => {
            if (playback !== 'spoken') {
              setAttemptError('Miss Julie’s feedback could not play. Tap the replay button, then continue.')
              return
            }
            setFeedbackPlaybackDone(true)
            if (correctAdvanceTimerRef.current !== undefined) window.clearTimeout(correctAdvanceTimerRef.current)
            correctAdvanceTimerRef.current = window.setTimeout(() => {
              if (!volume) return
              setSelectedAnswer('')
              setLetterOrder([])
              setSelectedOptionIds([])
              setMatchingSelections([])
              setSelectedMatchingLeft('')
              setSequentialStep(0)
              setSequentialAnswers([])
              setFeedback(null)
              setFeedbackPlaybackDone(false)
              setAttemptError('')
              activityStartedAt.current = new Date().toISOString()
            }, 350)
          })
      }
    } catch (cause) {
      setAttemptError(cause instanceof Error ? cause.message : 'Your answer could not be saved. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }, [
    feedback?.correct,
    speak,
    letterOrder,
    matchingSelections,
    selectedOptionIds,
    sequentialAnswers,
    submitting,
    volume,
    volumeId,
  ])

  const handleTranscript = useCallback((activity: Class1VolumeActivity, transcript: string) => {
    void submitAnswer(activity, transcript)
  }, [submitAnswer])

  const handleActiveTranscript = useCallback((transcript: string) => {
    if (!activeActivity) return
    if (activeActivity.type === 'SEQUENTIAL_SPEAK') {
      const collected = [...sequentialAnswers, transcript]
      setSequentialAnswers(collected)
      if (collected.length >= 2) {
        const payload = JSON.stringify({ steps: collected.slice(0, 2) })
        setSequentialAnswers([])
        setSequentialStep(0)
        void submitAnswer(activeActivity, payload)
      } else {
        setSequentialStep(1)
      }
    } else {
      handleTranscript(activeActivity, transcript)
    }
  }, [activeActivity, handleTranscript, sequentialAnswers, submitAnswer])

  const handleMicrophoneRetry = useCallback(() => {
    setFeedback(null)
    setAttemptError('')
  }, [])

  if (loading) return <TalkoraLoader compact message={loadingMessage} />

  if (loadError || !volume) {
    return (
      <main className={styles.page}>
        <div className={styles.errorCard} role="alert">
          <CircleAlert aria-hidden="true" />
          <p>{loadError || 'This volume could not be loaded.'}</p>
          <button
            type="button"
            className={styles.primaryButton}
            onClick={() => {
              setLoadFailure(null)
              void loadVolume()
            }}
          >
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
            <h2 id="video-heading">Watch: {volume.title}</h2>
          </div>
          {videoComplete && <span className={styles.completeBadge}><Check size={16} /> Watched</span>}
        </div>
        <video
          ref={videoRef}
          className={styles.video}
          controls={false}
          autoPlay
          playsInline
          preload="metadata"
          disablePictureInPicture
          disableRemotePlayback
          controlsList="nodownload noplaybackrate noremoteplayback"
          onContextMenu={(event) => event.preventDefault()}
          onKeyDown={(event) => event.preventDefault()}
          onSeeking={(event) => {
            const video = event.currentTarget
            if (video.currentTime > maximumVideoTimeRef.current + 1.25) {
              video.currentTime = lastVideoTimeRef.current
            }
          }}
          onRateChange={(event) => {
            if (event.currentTarget.playbackRate !== 1) event.currentTarget.playbackRate = 1
          }}
          onTimeUpdate={(event) => {
            const video = event.currentTarget
            if (!video.seeking) {
              if (video.currentTime > maximumVideoTimeRef.current + 1.25) {
                video.currentTime = lastVideoTimeRef.current
                return
              }
              maximumVideoTimeRef.current = Math.max(maximumVideoTimeRef.current, video.currentTime)
              lastVideoTimeRef.current = video.currentTime
              const checkpoint = Math.floor(video.currentTime / 10) * 10
              if (checkpoint > 0 && !videoCheckpointsRef.current.includes(checkpoint)) {
                videoCheckpointsRef.current = [...videoCheckpointsRef.current, checkpoint].slice(-20)
              }
            }
          }}
          onPlay={() => setVideoBlocked(false)}
          onPause={(event) => {
            if (!event.currentTarget.ended && !videoCompletionHandledRef.current) {
              void event.currentTarget.play().catch(() => setVideoBlocked(true))
            }
          }}
          aria-label={`Class 1 ${volume.title} lesson video`}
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
        {videoBlocked && !videoComplete ? (
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => {
              const video = videoRef.current
              if (!video) return
              void video.play().then(() => setVideoBlocked(false)).catch(() => setVideoBlocked(true))
            }}
          >
            Tap to play with sound
          </button>
        ) : null}
        {!videoComplete && !videoEnded && <p className={styles.helperText}>The introduction plays continuously. Practice unlocks only after it finishes naturally.</p>}
        {videoComplete && <p className={styles.helperText}>Introduction complete. Your practice progress is saved as you go.</p>}
      </section>

      {videoComplete && (
        <section className={styles.practiceSection} aria-labelledby="practice-heading">
          <div className={styles.sectionHeading}>
            <div>
              <p className={styles.kicker}>YOUR TURN</p>
              <h2 id="practice-heading">Practice {volume.title}</h2>
            </div>
            <span className={styles.progressCount}>{volume.completedActivityCount} / {volume.activityCount}</span>
          </div>
          <div
            className={styles.progressTrack}
            role="progressbar"
            aria-label={`${volume.title} practice progress`}
            aria-valuemin={0}
            aria-valuemax={volume.activityCount}
            aria-valuenow={volume.completedActivityCount}
          >
            <span style={{ width: `${activityProgress}%` }} />
          </div>

          {practiceComplete || !activeActivity ? (
            <div className={styles.completionCard} role="status">
              <Trophy size={34} aria-hidden="true" />
              <h3>
                {volume.id === 'g01-v01'
                  ? 'You learned A, E, I, O, U!'
                  : volume.id === 'g01-v02'
                    ? 'You learned MY, NO, OF, SO, TO, WE!'
                    : `You completed ${volume.title}!`}
              </h3>
              <p>
                {volume.id === 'g01-v01'
                  ? 'Great work recognizing, matching, and saying all five vowels.'
                  : `Great work learning ${volume.title}. Your progress is saved.`}
              </p>
              <Link href="/student/class-1" className={styles.primaryButton}>
                Back to volumes <ArrowRight size={18} aria-hidden="true" />
              </Link>
            </div>
          ) : (
            <article
              className={styles.activityCard}
              data-feedback={feedback ? (feedback.correct ? 'correct' : 'retry') : undefined}
              aria-busy={submitting}
            >
              <div className={styles.activityTitleRow}>
                <span className={styles.activityNumber}>ACTIVITY {activeActivity.order}</span>
                <button
                  type="button"
                  className={styles.listenButton}
                  onClick={() => void julie.speak(activeActivity.spokenPrompt ?? TWO_LETTER_AUDIO[activeActivity.order] ?? activeActivity.prompt, `class1-prompt:${activeActivity.id}`, 'PAGE_GUIDANCE')}
                  aria-label={activeActivity.spokenPrompt ? 'Listen to Miss Julie say the word' : 'Hear Miss Julie read the question'}
                >
                  <Volume2 size={18} aria-hidden="true" /> {activeActivity.spokenPrompt ? 'Listen to the word' : 'Hear the question'}
                </button>
              </div>
              <h3>{activeActivity.title}</h3>
              <p className={styles.prompt}>{activeActivity.prompt}</p>
              {volume.id === 'g01-v02' && (
                <div className={styles.visualClue} aria-label="Picture clue">
                  <span aria-hidden="true">
                    {activeActivity.prompt.includes('I found') ? TWO_LETTER_CLUES.MY.emoji
                      : activeActivity.prompt.includes('thank you') ? TWO_LETTER_CLUES.NO.emoji
                      : activeActivity.prompt.includes('cup') ? TWO_LETTER_CLUES.OF.emoji
                      : activeActivity.prompt.includes('happy') ? TWO_LETTER_CLUES.SO.emoji
                      : activeActivity.prompt.includes('school') ? TWO_LETTER_CLUES.TO.emoji
                      : activeActivity.prompt.includes('friends') ? TWO_LETTER_CLUES.WE.emoji
                      : '🔤'}
                  </span>
                  <b>
                    {activeActivity.spokenPrompt
                      ? 'Listen carefully, then choose.'
                      : activeActivity.prompt.includes('letters together')
                        ? 'Build the word from the two letters.'
                        : 'Look at the clue and think before choosing.'}
                  </b>
                </div>
              )}

              {(activeActivity.type === 'LISTENING_CHOICE' || activeActivity.type === 'MISSING_LETTER' || activeActivity.type === 'SENTENCE_COMPLETION') && (
                <>
                  {activeActivity.type === 'MISSING_LETTER' && <div className={styles.patternBoard} aria-label={`Word pattern ${activeActivity.pattern}`}>{activeActivity.pattern}</div>}
                  {activeActivity.type === 'SENTENCE_COMPLETION' && activeActivity.sentenceParts && (
                    <div className={styles.sentenceBoard}><span>{activeActivity.sentenceParts[0]}</span><b>___</b><span>{activeActivity.sentenceParts[1]}</span></div>
                  )}
                  <div className={styles.optionGrid} role="group" aria-label="Choose an answer">
                    {(activeActivity.choices || []).map((choice) => {
                      const option = typeof choice === 'string' ? { id: choice, label: choice } : choice
                      return (
                        <button
                          type="button"
                          key={option.id}
                          className={`${styles.answerTile} ${selectedAnswer === option.id ? styles.answerTileSelected : ''}`}
                          onClick={() => { setSelectedAnswer(option.id); setFeedback(null); setAttemptError('') }}
                          disabled={submitting || feedback?.correct === true}
                          aria-pressed={selectedAnswer === option.id}
                        >
                          {option.label}
                        </button>
                      )
                    })}
                  </div>
                  <button type="button" className={styles.primaryButton} onClick={() => void submitAnswer(activeActivity, selectedAnswer)} disabled={!selectedAnswer || submitting || feedback?.correct === true}>
                    {submitting ? 'Checking…' : 'Check answer'}
                  </button>
                </>
              )}

              {activeActivity.type === 'LETTER_ORDER' && (
                <div className={styles.orderBoard}>
                  <div className={styles.letterSlots} aria-label="Built word">{letterOrder.map((letter, index) => <button type="button" key={`${letter}-${index}`} className={styles.letterTile} onClick={() => setLetterOrder((current) => current.filter((_, i) => i !== index))}>{letter}</button>)}</div>
                  <div className={styles.optionGrid}>
                    {(activeActivity.letters || []).map((letter, index) => (
                      <button type="button" key={`${letter}-${index}`} className={styles.answerTile} disabled={letterOrder.filter((item) => item === letter).length >= (activeActivity.letters || []).filter((item) => item === letter).length || submitting} onClick={() => setLetterOrder((current) => [...current, letter])}>{letter}</button>
                    ))}
                  </div>
                  <button type="button" className={styles.secondaryButton} onClick={() => setLetterOrder([])}>Clear letters</button>
                  <button type="button" className={styles.primaryButton} onClick={() => void submitAnswer(activeActivity, letterOrder.join(''))} disabled={letterOrder.length !== 2 || submitting || feedback?.correct === true}>{submitting ? 'Checking…' : 'Check word'}</button>
                </div>
              )}

              {activeActivity.type === 'MULTIPLE_SELECT' && (
                <>
                  <div className={styles.optionGrid}>
                    {(activeActivity.choices || []).map((choice) => {
                      const option = typeof choice === 'string' ? { id: choice, label: choice } : choice
                      const selected = selectedOptionIds.includes(option.id)
                      return <button type="button" key={option.id} className={`${styles.answerTile} ${selected ? styles.answerTileSelected : ''}`} aria-pressed={selected} disabled={submitting || feedback?.correct === true} onClick={() => setSelectedOptionIds((current) => current.includes(option.id) ? current.filter((id) => id !== option.id) : [...current, option.id])}>{option.label}</button>
                    })}
                  </div>
                  <button type="button" className={styles.primaryButton} onClick={() => void submitAnswer(activeActivity, '')} disabled={selectedOptionIds.length === 0 || submitting || feedback?.correct === true}>{submitting ? 'Checking…' : 'Check selected words'}</button>
                </>
              )}

              {activeActivity.type === 'MATCHING' && (
                <div className={styles.matchBoard}>
                  <div className={styles.matchColumns}>
                    <div>
                      {(activeActivity.matchingLefts || []).map((left) => (
                        <button type="button" key={`left-${left}`} className={`${styles.matchTile} ${selectedMatchingLeft === left ? styles.answerTileSelected : ''}`} disabled={submitting || feedback?.correct === true} onClick={() => setSelectedMatchingLeft(left)}>{left}</button>
                      ))}
                    </div>
                    <div>
                      {(activeActivity.matchingRights || []).map((right) => (
                        <button type="button" key={`right-${right}`} className={styles.matchTile} disabled={submitting || !selectedMatchingLeft || feedback?.correct === true} onClick={() => {
                          setMatchingSelections((current) => [...current.filter((item) => item.left !== selectedMatchingLeft), { left: selectedMatchingLeft, right }])
                          setSelectedMatchingLeft('')
                        }}>{right}</button>
                      ))}
                    </div>
                  </div>
                  {matchingSelections.length > 0 && <p className={styles.helperText}>Matched {matchingSelections.length} of {activeActivity.matchingLefts?.length || 0}</p>}
                  <button type="button" className={styles.primaryButton} onClick={() => void submitAnswer(activeActivity, '')} disabled={matchingSelections.length !== (activeActivity.matchingLefts?.length || 0) || submitting || feedback?.correct === true}>{submitting ? 'Checking…' : 'Check matches'}</button>
                </div>
              )}

              {activeActivity.type === 'MCQ' && activeActivity.choices && (
                <>
                  <MultipleChoiceResponse
                    choices={activeActivity.choices.filter((choice): choice is string => typeof choice === 'string')}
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

              {activeActivity.type === 'SEQUENTIAL_SPEAK' && activeActivity.phrases && !feedback?.correct && (
                <div className={styles.speakSequence}>
                  <p className={styles.helperText}>Speaking step {sequentialStep + 1} of {activeActivity.phrases.length}: <b>{activeActivity.phrases[sequentialStep]}</b></p>
                  <SpeakButton
                    key={`${activeActivity.id}-${sequentialStep}`}
                    phrase={activeActivity.phrases[sequentialStep]}
                    onTranscript={handleActiveTranscript}
                    onComplete={handleMicrophoneRetry}
                  />
                </div>
              )}

              {submitting && <p className={styles.statusText} role="status"><LoaderCircle className={styles.spin} size={16} /> Miss Julie is checking…</p>}
              {feedback && (
                <p className={feedback.correct ? styles.successText : styles.retryText} role="status">
                  {feedback.correct ? <Check size={18} aria-hidden="true" /> : <CircleAlert size={18} aria-hidden="true" />}
                  {feedback.message}
                </p>
              )}
              {attemptError && <p className={styles.errorText} role="alert">{attemptError}</p>}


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
