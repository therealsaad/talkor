'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ArrowLeft, LoaderCircle, RotateCw, Sparkles } from 'lucide-react'
import { requestKGMicrophone } from '@/lib/kg-microphone'
import { watchVoiceActivity } from '@/lib/voice-activity'
import { AnimatedMissJulie } from '../level-01/components/AnimatedMissJulie'
import { KindergartenWorld } from '../components/KindergartenWorld'
import type { LevelExperienceProps } from '../../../registry'
import { LEVEL6_LETTERS, microphoneFailureMessage, resolveLevel6Attempt, type Level6Letter } from './level6-flow'
import { kgLevel6PreviewService } from './services/kg-level6-preview-service'
import { Level6StudentExperience } from './StudentExperience'
import '../level-01/styles/kg-alphabet.css'
import '../level-01/styles/kg-level1-polish.css'
import '../components/kindergarten-world.css'
import './level-06.css'

type Phase = 'intro' | 'narrating' | 'requesting' | 'listening' | 'checking' | 'feedback' | 'error' | 'finished'

function Level6StaffPreview({ preview = false, onPreviewBack }: LevelExperienceProps) {
  const router = useRouter()
  const reduceMotion = useReducedMotion()
  const [letter, setLetter] = useState<Level6Letter>('A')
  const [phase, setPhase] = useState<Phase>('intro')
  const [feedback, setFeedback] = useState('')
  const [outcome, setOutcome] = useState<'correct' | 'incorrect' | 'unclear' | ''>('')
  const [attemptCycle, setAttemptCycle] = useState(0)
  const [turnKey, setTurnKey] = useState(0)
  const [videoUrl, setVideoUrl] = useState('')
  const [videoLoading, setVideoLoading] = useState(true)
  const [videoError, setVideoError] = useState('')
  const [videoRetrying, setVideoRetrying] = useState(false)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const selectedIndex = LEVEL6_LETTERS.indexOf(letter)

  const retryVideo = async () => {
    setVideoRetrying(true)
    setVideoLoading(true)
    setVideoError('')
    try {
      const playback = await kgLevel6PreviewService.videoPlayback()
      setVideoUrl(playback.url)
    } catch (cause) {
      setVideoError(cause instanceof Error ? cause.message : 'The vowel introduction could not be loaded.')
    } finally {
      setVideoLoading(false)
      setVideoRetrying(false)
    }
  }

  useEffect(() => {
    if (!preview || phase !== 'intro') return
    let active = true
    void kgLevel6PreviewService.videoPlayback().then((playback) => {
      if (active) setVideoUrl(playback.url)
    }).catch((cause: unknown) => {
      if (active) setVideoError(cause instanceof Error ? cause.message : 'The vowel introduction could not be loaded.')
    }).finally(() => {
      if (active) setVideoLoading(false)
    })
    return () => { active = false }
  }, [preview, phase])

  useEffect(() => {
    if (!preview || phase === 'intro') return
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

    const fail = (error: unknown) => {
      if (!active || controller.signal.aborted) return
      setFeedback(error instanceof Error && ['NotAllowedError', 'SecurityError', 'NotFoundError', 'NotReadableError', 'AbortError', 'NotSupportedError', 'TimeoutError'].includes(error.name)
        ? microphoneFailureMessage(error)
        : 'Miss Julie could not finish that step. Check the connection and try again.')
      setOutcome('')
      setPhase('error')
    }

    const beginListening = async () => {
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

      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data) }
      recorder.onerror = () => fail(new Error('Microphone recording failed'))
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
        void kgLevel6PreviewService.submitAttempt({
          letter,
          audio: noSpeech ? undefined : blob,
          durationMs,
          noSpeech,
          signal: controller.signal,
        }).then(async (result) => {
          if (!active || controller.signal.aborted) return
          const transition = resolveLevel6Attempt(letter, result.outcome)
          setOutcome(result.outcome)
          setFeedback(transition.retry
            ? result.outcome === 'unclear'
              ? 'I could not hear the vowel clearly. Let’s try again!'
              : `Good try! Listen once more and say the vowel ${letter}.`
            : transition.complete
              ? 'Wonderful! You explored all five vowels!'
              : `Great job! Let’s meet the next vowel, ${transition.letter}.`)
          setPhase('feedback')
          if (!audioRef.current) audioRef.current = new Audio()
          await kgLevel6PreviewService.playFeedback(
            result.outcome === 'correct' ? 'great' : result.outcome === 'unclear' ? 'repeat' : 'try-again',
            audioRef.current,
            controller.signal,
          )
          if (!active || controller.signal.aborted) return
          if (transition.retry) {
            setAttemptCycle((cycle) => cycle + 1)
            return
          }
          transitionTimer = window.setTimeout(() => {
            if (!active) return
            if (transition.complete) {
              setPhase('finished')
              return
            }
            setLetter(transition.letter)
            setAttemptCycle(0)
          }, 900)
        }).catch(fail)
      }

      recorder.start()
      setPhase('listening')
      stopWatcher = watchVoiceActivity(stream, () => {
        if (recorder?.state === 'recording') recorder.stop()
      }, {
        silenceMs: 1100,
        minimumSpeechMs: 350,
        noSpeechTimeoutMs: 6500,
        speechThreshold: .017,
        resumeContext: true,
        sampleIntervalMs: 50,
        onSpeech: () => { speechDetected = true },
        onUnavailable: () => { vadAvailable = false },
      })
      hardStop = window.setTimeout(() => {
        if (recorder?.state === 'recording') recorder.stop()
      }, 9800)
    }

    const startTurn = async () => {
      setFeedback('')
      setOutcome('')
      setPhase('narrating')
      if (!audioRef.current) audioRef.current = new Audio()
      await kgLevel6PreviewService.playIntroduction(letter, audioRef.current, controller.signal)
      if (!active || controller.signal.aborted) return
      await beginListening()
    }

    void startTurn().catch(fail)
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
  }, [attemptCycle, letter, phase, preview, turnKey])

  useEffect(() => () => { audioRef.current?.pause() }, [])

  if (!preview) {
    return <main className="kg-level6-preview" role="alert"><p>Level 6 is available only in the authenticated staff preview.</p></main>
  }

  const characterState = phase === 'listening'
    ? 'listening'
    : phase === 'checking'
      ? 'thinking'
      : phase === 'finished'
        ? 'celebrating'
        : phase === 'feedback'
          ? outcome === 'correct' ? 'celebrating' : 'encouraging'
          : 'idle'

  return (
    <main className="kg-level6-preview" data-phase={phase} data-outcome={outcome} aria-label="Staff preview of KG Level 6 vowels">
      <KindergartenWorld />
      <header className="kg-level6-preview__top">
        {onPreviewBack
          ? <button type="button" className="kg-level6-preview__back" onClick={onPreviewBack}><ArrowLeft size={18} /> Back to preview</button>
          : <button type="button" className="kg-level6-preview__back" onClick={() => router.push('/school/kg-preview')}><ArrowLeft size={18} /> KG previews</button>}
        <div className="kg-level6-preview__progress" aria-label={`Vowel ${selectedIndex + 1} of ${LEVEL6_LETTERS.length}`}>
          <span>LEVEL 6 · VOWELS</span>
          <div className="kg-level6-preview__steps">{LEVEL6_LETTERS.map((item, index) => <i key={item} className={index < selectedIndex ? 'done' : index === selectedIndex ? 'current' : ''} />)}</div>
        </div>
        <span className="kg-level6-preview__badge"><Sparkles size={15} /> STAFF-ONLY PREVIEW</span>
      </header>

      <div className="kg-level6-preview__scene">
        <aside className="kg-level6-preview__teacher">
          <AnimatedMissJulie state={characterState} reducedMotion={Boolean(reduceMotion)} />
          <div className="kg-level6-preview__speech" role={phase === 'error' ? 'alert' : 'status'} aria-live="polite">
            {phase === 'intro'
              ? 'First, watch the complete vowel introduction.'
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
            {phase === 'intro' ? (
              <motion.div key="intro" initial={reduceMotion ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
                {videoLoading ? (
                  <div className="kg-level6-preview__status" role="status"><LoaderCircle className="kg-spin" size={20} /> Loading the vowel introduction…</div>
                ) : videoUrl ? (
                  <video
                    className="kg-level6-preview__video"
                    src={videoUrl}
                    controls
                    playsInline
                    preload="metadata"
                    aria-label="KG Level 6 vowels introduction preview"
                    onEnded={() => {
                      setPhase('narrating')
                      setTurnKey((key) => key + 1)
                    }}
                    onError={(event) => {
                      const code = event.currentTarget.error?.code
                      setVideoError(`The introduction could not play${code ? ` (media error ${code})` : ''}. Tap retry to refresh playback.`)
                    }}
                  />
                ) : null}
                {videoError ? <p role="alert">{videoError}</p> : null}
                {videoError ? (
                  <button type="button" className="kg-level6-preview__action" onClick={() => void retryVideo()} disabled={videoRetrying}>
                    {videoRetrying ? <LoaderCircle className="kg-spin" size={18} /> : <RotateCw size={18} />}
                    {videoRetrying ? 'Reloading video…' : 'Retry video'}
                  </button>
                ) : null}
              </motion.div>
            ) : (
              <motion.div key={letter} initial={reduceMotion ? false : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={reduceMotion ? undefined : { opacity: 0, y: -8 }}>
                <span className="kg-level6-preview__eyebrow">SAY THIS VOWEL</span>
                <div className="kg-level6-preview__letter" aria-label={`Vowel ${letter} lowercase ${letter.toLowerCase()}`}>
                  {letter}<small>{letter.toLowerCase()}</small>
                </div>
                <h1>Meet the vowel <strong>{letter}</strong></h1>
                <p>{phase === 'finished' ? feedback : 'Miss Julie teaches one vowel at a time. A correct answer advances automatically.'}</p>
                {phase === 'narrating' || phase === 'requesting' || phase === 'checking'
                  ? <div className="kg-level6-preview__status"><LoaderCircle className="kg-spin" size={19} /> {phase === 'narrating' ? 'Miss Julie is speaking…' : phase === 'requesting' ? 'Starting microphone…' : 'Checking your answer…'}</div>
                  : null}
                {phase === 'error'
                  ? <button type="button" className="kg-level6-preview__action" onClick={() => setAttemptCycle((cycle) => cycle + 1)}><RotateCw size={18} /> Try again</button>
                  : null}
                {phase === 'feedback' ? <div className="kg-level6-preview__status" role="status">{feedback}</div> : null}
                {phase === 'finished' ? <div className="kg-level6-preview__status" role="status">{feedback}</div> : null}
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      </div>
    </main>
  )
}

export default function LevelExperience(props: LevelExperienceProps) {
  return props.studentMode
    ? <Level6StudentExperience />
    : <Level6StaffPreview {...props} />
}
