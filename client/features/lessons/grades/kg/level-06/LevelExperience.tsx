'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ArrowLeft, LoaderCircle, Mic, RotateCw, Sparkles } from 'lucide-react'
import { requestKGMicrophone } from '@/lib/kg-microphone'
import { watchVoiceActivity } from '@/lib/voice-activity'
import { AnimatedMissJulie } from '../level-01/components/AnimatedMissJulie'
import { KindergartenWorld } from '../components/KindergartenWorld'
import type { LevelExperienceProps } from '../../../registry'
import { introVideo as videoUrl } from './assets.json'
import { guardIntroSeek, LEVEL6_LETTERS, microphoneFailureMessage, resolveLevel6Attempt, type Level6Letter } from './level6-flow'
import { kgLevel6PreviewService } from './services/kg-level6-preview-service'
import { Level6StudentExperience } from './StudentExperience'
import '../level-01/styles/kg-alphabet.css'
import '../level-01/styles/kg-level1-polish.css'
import '../components/kindergarten-world.css'
import './level-06.css'

type Phase = 'intro' | 'narrating' | 'requesting' | 'listening' | 'checking' | 'feedback' | 'error' | 'finished'

export function Level6StaffPreview({ preview = false, onPreviewBack }: LevelExperienceProps) {
  const router = useRouter()
  const reduceMotion = useReducedMotion()
  const [letter, setLetter] = useState<Level6Letter>('A')
  const [wave, setWave] = useState<number[]>([])
  const [phase, setPhase] = useState<Phase>('intro')
  const [feedback, setFeedback] = useState('')
  const [outcome, setOutcome] = useState<'correct' | 'incorrect' | 'unclear' | ''>('')
  const [attemptCycle, setAttemptCycle] = useState(0)
  const [turnKey, setTurnKey] = useState(0)
  const [needsPlay, setNeedsPlay] = useState(false)
  const [videoError, setVideoError] = useState('')
  const videoRef = useRef<HTMLVideoElement>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const selectedIndex = LEVEL6_LETTERS.indexOf(letter)

  useEffect(() => {
    if (!preview || !turnKey) return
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
      submissionClaimed = true
      releaseMicrophone()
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
            if (attemptCycle >= 2) {
              setFeedback('Take a breath. Tap Try again when you are ready.')
              setPhase('error')
              return
            }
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

    const startTurn = async () => {
      setFeedback('')
      setOutcome('')
      setPhase('narrating')
      if (!audioRef.current) audioRef.current = new Audio()
      await kgLevel6PreviewService.playIntroduction(letter, audioRef.current, controller.signal)
      if (!active || controller.signal.aborted) return
      await new Promise(resolve => window.setTimeout(resolve, 300))
      if (active && !controller.signal.aborted) await beginListening()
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
  }, [attemptCycle, letter, preview, turnKey])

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
              <motion.div className="kg-vowel-intro" key="intro" initial={reduceMotion ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
                <video
                  ref={videoRef}
                  onSeeking={event => guardIntroSeek(event.currentTarget)}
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
                {needsPlay && !videoError && <button type="button" className="kg-level6-preview__action" onClick={() => void videoRef.current?.play().catch(() => setNeedsPlay(true))}>Play introduction</button>}
                {videoError ? <p role="alert">{videoError}</p> : null}
                {videoError ? (
                  <button type="button" className="kg-level6-preview__action" onClick={() => { setVideoError(''); videoRef.current?.load() }}>
                    <RotateCw size={18} /> Retry video
                  </button>
                ) : null}
              </motion.div>
            ) : phase === 'finished' ? (
              <motion.div key="complete"><h1>All five vowels!</h1></motion.div>
            ) : (
              <motion.div key={letter} initial={reduceMotion ? false : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={reduceMotion ? undefined : { opacity: 0, y: -8 }}>
                <span className="kg-level6-preview__eyebrow">SAY THIS VOWEL</span>
                <div className="kg-level6-preview__letter" aria-label={`Vowel ${letter} lowercase ${letter.toLowerCase()}`}>
                  <span>{letter}</span><small>{letter.toLowerCase()}</small>
                </div>
                {phase === 'listening' ? <div className="kg-level6-preview__status kg-vowel-mic" role="status"><Mic size={20} /><span className="kg-live-wave" aria-hidden="true">{wave.map((v,i) => <i key={i} style={{height: 4 + 22 * v}} />)}</span>Listening...</div> : null}
                {phase === 'narrating' || phase === 'requesting' || phase === 'checking'
                  ? <div className="kg-level6-preview__status"><LoaderCircle className="kg-spin" size={19} /> {phase === 'narrating' ? 'Miss Julie is speaking…' : phase === 'requesting' ? 'Starting microphone…' : 'Checking your answer…'}</div>
                  : null}
                {phase === 'error'
                  ? <button type="button" className="kg-level6-preview__action" onClick={() => { setAttemptCycle(0); setTurnKey((key) => key + 1) }}><RotateCw size={18} /> Try again</button>
                  : null}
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
