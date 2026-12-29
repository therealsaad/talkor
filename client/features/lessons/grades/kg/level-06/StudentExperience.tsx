'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ArrowLeft, Check, LoaderCircle, Mic, RotateCw, Sparkles } from 'lucide-react'
import { KGRewardCelebration } from '../components/KGRewardCelebration'
import { AnimatedMissJulie } from '../level-01/components/AnimatedMissJulie'
import { requestKGMicrophone } from '@/lib/kg-microphone'
import { watchVoiceActivity } from '@/lib/voice-activity'
import { kgRewardsService, type KGRewardCollection } from '@/services/kg-rewards-service'
import { kgContinuationStudentService, type KGContinuationState } from '../continuation/continuation-service'
import { guardIntroSeek, LEVEL6_LETTERS, microphoneFailureMessage, type Level6Letter } from './level6-flow'
import '../level-01/styles/kg-alphabet.css'
import '../level-01/styles/kg-level1-polish.css'
import '../components/kindergarten-world.css'
import './level-06.css'

type Phase = 'narrating' | 'requesting' | 'listening' | 'checking' | 'feedback' | 'error' | 'finished'
type AccessStage = 'checking' | 'intro' | 'saving-intro' | 'lesson' | 'denied'

export function Level6StudentExperience() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const replayAll = searchParams.get('replay') === 'all'
  const replayRef = useRef(replayAll)
  const reducedMotion = useReducedMotion()
  const [accessStage, setAccessStage] = useState<AccessStage>('checking')
  const savingIntro = useRef(false)
  const [accessError, setAccessError] = useState('')
  const stateRef = useRef<KGContinuationState | null>(null)
  const [letter, setLetter] = useState<Level6Letter>('A')
  const [wave, setWave] = useState<number[]>([])
  const [phase, setPhase] = useState<Phase>('narrating')
  const [feedback, setFeedback] = useState('')
  const [outcome, setOutcome] = useState<'correct' | 'incorrect' | 'unclear' | ''>('')
  const [newReward, setNewReward] = useState<KGRewardCollection | null>(null)
  const [attemptCycle, setAttemptCycle] = useState(0)
  const [turnKey, setTurnKey] = useState(0)
  const videoRef = useRef<HTMLVideoElement>(null)
  const [videoUrl, setVideoUrl] = useState('')
  const [videoTicket, setVideoTicket] = useState('')
  const [videoLoading, setVideoLoading] = useState(true)
  const [needsPlay, setNeedsPlay] = useState(false)
  const [videoError, setVideoError] = useState('')
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const index = LEVEL6_LETTERS.indexOf(letter)

  const applyState = useCallback((next: KGContinuationState, syncLetter = true) => {
    stateRef.current = next
    if (syncLetter && next.activity && LEVEL6_LETTERS.includes(next.activity.letter as Level6Letter)) {
      setLetter(next.activity.letter as Level6Letter)
    }
  }, [])

  useEffect(() => {
    let active = true
    void kgContinuationStudentService.state(6).then(async (saved) => {
      if (!active) return
      applyState(saved)
      if (saved.completed) {
        if (replayRef.current) {
          setLetter('A')
          await kgContinuationStudentService.beginIntro(6, true)
          if (active) setAccessStage('intro')
          return
        }
        setPhase('finished')
        setAccessStage('lesson')
        return
      }
      await kgContinuationStudentService.beginIntro(6)
      if (active) setAccessStage('intro')
    }).catch((cause: unknown) => {
      if (!active) return
      setAccessError(cause instanceof Error
        ? cause.message
        : 'Level 6 is locked. Complete Level 5 and ask your principal for approval.')
      setAccessStage('denied')
    })
    return () => { active = false }
  }, [applyState])

  useEffect(() => {
    if (accessStage !== 'intro') return
    let active = true
    void kgContinuationStudentService.videoPlayback(6).then((playback) => {
      if (!active) return
      setVideoUrl(playback.url)
      setVideoTicket(playback.ticket)
    }).catch((cause: unknown) => {
      if (!active) return
      setVideoError(cause instanceof Error ? cause.message : 'The vowel introduction could not be loaded.')
    }).finally(() => {
      if (active) setVideoLoading(false)
    })
    return () => { active = false }
  }, [accessStage, turnKey])

  useEffect(() => {
    if (accessStage !== 'lesson' || stateRef.current?.completed) return
    const controller = new AbortController()
    let active = true
    let stream: MediaStream | null = null
    let recorder: MediaRecorder | null = null
    let stopWatcher: (() => void) | null = null
    let hardStop: number | undefined
    let transitionTimer: number | undefined
    let speechDetected = false
    let vadAvailable = true
    let startedAt = 0
    let submissionClaimed = false

    const releaseMicrophone = () => {
      stopWatcher?.()
      stopWatcher = null
      if (hardStop !== undefined) window.clearTimeout(hardStop)
      hardStop = undefined
      stream?.getTracks().forEach((track) => track.stop())
      stream = null
    }

    const fail = (cause: unknown) => {
      if (!active || controller.signal.aborted) return
      submissionClaimed = true
      if (recorder?.state === 'recording') {
        recorder.onstop = null
        recorder.stop()
      }
      releaseMicrophone()
      const error = cause as { name?: string; message?: string }
      setFeedback(error.name && [
        'NotAllowedError', 'SecurityError', 'NotFoundError', 'NotReadableError',
        'AbortError', 'NotSupportedError', 'TimeoutError',
      ].includes(error.name)
        ? microphoneFailureMessage(cause)
        : error.message?.includes('narration') || error.message?.includes('playback')
          ? 'Miss Julie could not play her voice. Tap Try again.'
          : 'Miss Julie could not finish that turn. Check the connection and try again.')
      setOutcome('')
      setPhase('error')
    }

    const advanceAfterFeedback = (updated: KGContinuationState, verdict: 'correct' | 'incorrect' | 'unclear') => {
      applyState(updated, false)
      if (updated.completed) {
        if (updated.reward) {
          void kgRewardsService.rewardForCompletedLevel(6, updated.reward).then((reward) => {
            if (active && reward) setNewReward(reward)
          })
          window.dispatchEvent(new CustomEvent('talkora:kg-reward-earned', {
            detail: { level: 6, reward: updated.reward },
          }))
        }
        transitionTimer = window.setTimeout(() => active && setPhase('finished'), reducedMotion ? 0 : 700)
        return
      }
      transitionTimer = window.setTimeout(() => {
        if (!active) return
        if (verdict === 'correct' && updated.activity) {
          setLetter(updated.activity.letter as Level6Letter)
          setAttemptCycle(0)
        } else {
          if (attemptCycle >= 2) {
            setFeedback('Take a breath. Tap Try again when you are ready.')
            setPhase('error')
            return
          }
          setAttemptCycle((cycle) => cycle + 1)
        }
      }, reducedMotion ? 0 : 850)
    }

    const deliverFeedback = async (
      submissionId: string,
      words: string,
      verdict: 'correct' | 'incorrect' | 'unclear',
    ) => {
      if (!active || controller.signal.aborted) return
      setFeedback(words)
      setOutcome(verdict)
      setPhase('feedback')
      if (!audioRef.current) audioRef.current = new Audio()
      await kgContinuationStudentService.playFeedback(6, submissionId, audioRef.current, controller.signal)
      if (!active || controller.signal.aborted) return
      const updated = await kgContinuationStudentService.acknowledge(6, submissionId, controller.signal)
      if (!active || controller.signal.aborted) return
      advanceAfterFeedback(updated, verdict)
    }

    const startListening = async () => {
      setPhase('requesting')
      const microphone = await requestKGMicrophone(controller.signal)
      if (!active || controller.signal.aborted) {
        microphone.getTracks().forEach((track) => track.stop())
        return
      }
      stream = microphone
      const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4']
      const mimeType = types.find((type) => MediaRecorder.isTypeSupported(type)) || ''
      recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      recorderRef.current = recorder
      const chunks: Blob[] = []
      speechDetected = false
      vadAvailable = true
      startedAt = performance.now()
      submissionClaimed = false
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data) }
      recorder.onerror = () => {
        fail(new Error('Microphone recording failed'))
      }
      recorder.onstop = () => {
        if (submissionClaimed) return
        submissionClaimed = true
        const durationMs = Math.min(12_000, Math.max(250, Math.round(performance.now() - startedAt)))
        const blob = new Blob(chunks, { type: recorder?.mimeType || mimeType || 'audio/webm' })
        releaseMicrophone()
        recorderRef.current = null
        if (!active || controller.signal.aborted) return
        setPhase('checking')
        const noSpeech = (!speechDetected && vadAvailable) || blob.size < 800
        const submission = {
          letter,
          submissionId: window.crypto.randomUUID(),
          audio: noSpeech ? undefined : blob,
          durationMs,
          noSpeech,
          signal: controller.signal,
        }
        const submitResult = replayRef.current
          ? kgContinuationStudentService.submitReplay(6, submission)
          : kgContinuationStudentService.submit(6, submission)
        void submitResult.then(async (result) => {
          if (!active || controller.signal.aborted) return
          if (replayRef.current) {
            setFeedback(result.feedbackText)
            setOutcome(result.outcome)
            setPhase('feedback')
            if (result.outcome === 'correct') {
              const nextIndex = LEVEL6_LETTERS.indexOf(letter) + 1
              transitionTimer = window.setTimeout(() => {
                if (!active) return
                if (nextIndex < LEVEL6_LETTERS.length) {
                  setLetter(LEVEL6_LETTERS[nextIndex])
                  setAttemptCycle((cycle) => cycle + 1)
                } else {
                  setPhase('finished')
                }
              }, reducedMotion ? 0 : 850)
            } else if (attemptCycle >= 2) {
              setFeedback('Take a breath. Tap Try again when you are ready.')
              setPhase('error')
            } else {
              setAttemptCycle((cycle) => cycle + 1)
            }
            return
          }
          if (!('state' in result)) return
          applyState(result.state)
          await deliverFeedback(result.submissionId, result.feedbackText, result.outcome)
        }).catch(fail)
      }
      recorder.start()
      setWave([])
      setPhase('listening')
      stopWatcher = watchVoiceActivity(stream, () => {
        if (recorder?.state === 'recording') recorder.stop()
      }, {
        silenceMs: 1100,
        minimumSpeechMs: 350,
        noSpeechTimeoutMs: 9500,
        speechThreshold: .017,
        resumeContext: true,
        sampleIntervalMs: 50,
        onLevel: rms => { if (active) setWave(prev => [...prev.slice(-10), Math.min(1, rms * 9)]) },
        onSpeech: () => { speechDetected = true },
        onUnavailable: () => { vadAvailable = false },
      })
      hardStop = window.setTimeout(() => {
        if (recorder?.state === 'recording') recorder.stop()
      }, 11700)
    }

    const run = async () => {
      const saved = stateRef.current
      if (saved?.pendingFeedback) {
        await deliverFeedback(
          saved.pendingFeedback.submissionId,
          saved.pendingFeedback.feedbackText,
          saved.pendingFeedback.outcome,
        )
        return
      }
      setFeedback('')
      setOutcome('')
      setPhase('narrating')
      if (!audioRef.current) audioRef.current = new Audio()
      await kgContinuationStudentService.playNarration(6, letter, audioRef.current, controller.signal)
      if (!active || controller.signal.aborted) return
      await new Promise(resolve => window.setTimeout(resolve, 300))
      if (active && !controller.signal.aborted) await startListening()
    }

    void run().catch(fail)
    return () => {
      active = false
      controller.abort()
      if (transitionTimer !== undefined) window.clearTimeout(transitionTimer)
      if (recorder) {
        recorder.ondataavailable = null
        recorder.onstop = null
        recorder.onerror = null
        if (recorder.state === 'recording') recorder.stop()
      }
      recorderRef.current = null
      releaseMicrophone()
      audioRef.current?.pause()
    }
  }, [accessStage, applyState, attemptCycle, letter, reducedMotion, turnKey])

  const beginLesson = async () => {
    if (replayRef.current) {
      setAccessStage('lesson')
      setPhase('narrating')
      setTurnKey((key) => key + 1)
      return
    }
    if (!videoTicket) {
      setVideoError('The introduction is not ready. Reload the video, then watch it fully.')
      return
    }
    if (savingIntro.current) return
    savingIntro.current = true
    setAccessStage('saving-intro')
    try {
      await kgContinuationStudentService.completeIntro(6, true, videoTicket)
      setAccessStage('lesson')
      setPhase('narrating')
      setTurnKey((key) => key + 1)
    } catch (cause) {
      savingIntro.current = false
      setAccessError(cause instanceof Error ? cause.message : 'The introduction could not be saved.')
      setAccessStage('intro')
    }
  }

  const retry = async () => {
    setPhase('requesting')
    try {
      const fresh = await kgContinuationStudentService.state(6)
      applyState(fresh)
      setPhase(fresh.completed ? 'finished' : 'narrating')
      if (!fresh.completed) {
        setAttemptCycle(0)
        setTurnKey((key) => key + 1)
      }
    } catch {
      setFeedback('Could not reconnect. Check your connection and try again.')
      setPhase('error')
    }
  }

  const characterState = phase === 'listening' ? 'listening'
    : phase === 'checking' ? 'thinking'
      : phase === 'finished' ? 'celebrating'
        : phase === 'feedback' ? outcome === 'correct' ? 'celebrating' : 'encouraging'
          : 'idle'

  if (accessStage === 'checking' || accessStage === 'saving-intro') {
    return <main className="kg-level6-preview" role="status">
      <LoaderCircle className="kg-spin" size={24} />
      <p>{accessStage === 'checking' ? 'Checking your Level 6 access…' : 'Getting the vowel lesson ready…'}</p>
    </main>
  }

  if (accessStage === 'denied') {
    return <main className="kg-level6-preview" role="alert">
      <h1>Level 6 is not ready yet</h1>
      <p>{accessError || 'Complete Level 5 and ask your principal for approval.'}</p>
      <Link className="kg-level6-preview__back" href="/student/kg/map"><ArrowLeft size={18} /> My learning garden</Link>
    </main>
  }

  return (
    <main className="kg-level6-preview" data-phase={phase} data-outcome={outcome} aria-label="KG Level 6 vowel lesson">
      <header className="kg-level6-preview__top">
        <button type="button" className="kg-level6-preview__back" onClick={() => router.push('/student/kg/map')}>
          <ArrowLeft size={18} /> My garden
        </button>
        <div className="kg-level6-preview__progress" aria-label={`Vowel ${index + 1} of ${LEVEL6_LETTERS.length}`}>
          <span>LEVEL 6 · VOWELS</span>
          <div className="kg-level6-preview__steps">{LEVEL6_LETTERS.map((item, position) =>
            <i key={item} className={position < index ? 'done' : position === index ? 'current' : ''} />)}</div>
        </div>
        <span className="kg-level6-preview__badge"><Sparkles size={15} /> MY LESSON</span>
      </header>

      <div className="kg-level6-preview__scene">
        <aside className="kg-level6-preview__teacher" aria-label="Miss Julie">
          <div className="kg-level6-podium" aria-label="Miss Julie teaching behind a wooden podium">
            <AnimatedMissJulie state={characterState} reducedMotion={Boolean(reducedMotion)} />
            <div className="kg-level6-podium__top" aria-hidden="true" />
            <div className="kg-level6-podium__front" aria-hidden="true">
              <span><Sparkles size={15} /> English vowels</span>
            </div>
          </div>
          <div className="kg-level6-preview__speech" role={phase === 'error' ? 'alert' : 'status'} aria-live="polite">
            {accessStage === 'intro'
              ? 'First, watch the vowel introduction. Miss Julie will teach you next.'
              : phase === 'finished'
                ? 'Wonderful! You explored A, E, I, O and U.'
                : phase === 'feedback'
                  ? feedback
                  : phase === 'listening'
                    ? `Your turn! Say the vowel ${letter}.`
                    : phase === 'checking'
                      ? 'Let me hear that…'
                      : phase === 'error'
                        ? feedback
                        : `Say the vowel ${letter}.`}
          </div>
        </aside>

        <section className="kg-level6-preview__board" aria-label="Level 6 vowel teaching board">
          <AnimatePresence mode="wait">
            {accessStage === 'intro' ? (
              <motion.div className="kg-vowel-intro" key="intro" initial={reducedMotion ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
                {videoLoading ? (
                  <div className="kg-level6-preview__status" role="status"><LoaderCircle className="kg-spin" size={20} /> Loading the vowel introduction…</div>
                ) : videoUrl ? (
                  <video ref={videoRef}
                    className="kg-level6-preview__video"
                    src={videoUrl}
                    controls={false}
                    disablePictureInPicture
                    disableRemotePlayback
                    onContextMenu={event => event.preventDefault()}
                    onRateChange={event => { event.currentTarget.playbackRate = 1 }}
                    onLoadedMetadata={event => { void event.currentTarget.play().catch(() => setNeedsPlay(true)) }}
                    onPlaying={() => setNeedsPlay(false)}
                    onPause={event => { if (!event.currentTarget.ended) setNeedsPlay(true) }}
                    playsInline
                    preload="metadata"
                    aria-label="KG Level 6 vowels introduction"
                    onSeeking={event => guardIntroSeek(event.currentTarget)}
                    onEnded={() => void beginLesson()}
                    onError={(event) => {
                      const code = event.currentTarget.error?.code
                      setVideoError(`The introduction could not play${code ? ` (media error ${code})` : ''}. Reload the video to try again.`)
                    }}
                  />
                ) : null}
                {needsPlay && !videoError && <button type="button" className="kg-level6-preview__action" onClick={() => void videoRef.current?.play().catch(() => setNeedsPlay(true))}>Play introduction</button>}
                {videoError || accessError ? <p role="alert">{videoError || accessError}</p> : null}
                {videoError ? (
                  <button type="button" className="kg-level6-preview__action" onClick={() => {
                    setVideoError('')
                    setVideoLoading(true)
                    setVideoTicket('')
                    setVideoUrl('')
                    setAccessStage('intro')
                    setTurnKey((key) => key + 1)
                  }}>
                    <RotateCw size={18} /> Reload video
                  </button>
                ) : null}
              </motion.div>
            ) : phase === 'finished' ? (
              <motion.div key="finished" initial={reducedMotion ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
                <div className="kg-level6-preview__letter" aria-hidden="true">✓</div>
                <h1>Level 6 complete!</h1>
                <p>Miss Julie is proud of your vowel practice. Your progress is saved.</p>
                <button type="button" className="kg-level6-preview__action" onClick={() => router.push('/student/kg/map')}>
                  <Check size={19} /> Back to my garden
                </button>
              </motion.div>
            ) : (
              <motion.div key={letter} initial={reducedMotion ? false : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={reducedMotion ? undefined : { opacity: 0, y: -8 }}>
                <span className="kg-level6-preview__eyebrow">SAY THIS VOWEL</span>
                <div className="kg-level6-preview__letter" aria-label={`Vowel ${letter} lowercase ${letter.toLowerCase()}`}>
                  <span>{letter}</span><small>{letter.toLowerCase()}</small>
                </div>
                {phase === 'listening' ? <div className="kg-level6-preview__status kg-vowel-mic" role="status"><Mic size={20} /><span className="kg-live-wave" aria-hidden="true">{wave.map((v,i) => <i key={i} style={{height: 4 + 22 * v}} />)}</span>Listening...</div> : null}
                {phase === 'narrating' || phase === 'requesting' || phase === 'checking'
                  ? <div className="kg-level6-preview__status" role="status"><LoaderCircle className="kg-spin" size={19} /> {phase === 'narrating' ? 'Miss Julie is speaking…' : phase === 'requesting' ? 'Starting microphone…' : 'Checking your answer…'}</div>
                  : null}
                {phase === 'error' ? <button type="button" className="kg-level6-preview__action" onClick={() => void retry()}>
                  <RotateCw size={18} /> Try again</button> : null}
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      </div>
      {newReward ? <KGRewardCelebration level={6} reward={newReward}
        onContinue={() => router.push('/student/kg/map')} onDismiss={() => setNewReward(null)} /> : null}
    </main>
  )
}
