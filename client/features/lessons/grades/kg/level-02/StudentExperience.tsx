'use client'
import { useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { CheckCircle2, LoaderCircle, Mic, RotateCw, Sparkles } from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { requestKGMicrophone } from '@/lib/kg-microphone'
import { watchVoiceActivity } from '@/lib/voice-activity'
import { lessonTurnTelemetry } from '@/lib/lesson-turn-telemetry'
import { nextKGStudentRoute } from '@/services/kg-resume-service'
import { LatencyReportButton } from '@/components/latency-report-button'
import { KGRewardCelebration } from '../components/KGRewardCelebration'
import { kgRewardsService, type KGRewardCollection } from '@/services/kg-rewards-service'
import { AnimatedMissJulie } from '../level-01/components/AnimatedMissJulie'
import { Level2JungleWorld } from './Level2JungleWorld'
import { LEVEL2_LETTERS, microphoneFailureMessage, type Level2Letter } from './level2-flow'
import { kgLevel2StudentService, type KGLevel2AttemptResult, type KGLevel2State } from './services/kg-level2-student-service'
import '../level-01/styles/kg-alphabet.css'
import '../level-01/styles/kg-level1-polish.css'
import '../components/kindergarten-world.css'
import './level-02.css'

const WORDS: Record<Level2Letter, string> = {
  E: 'Elephant', F: 'Fish', G: 'Grapes', H: 'House', I: 'Ice Cream', J: 'Juice',
}
const PICTURES: Record<Level2Letter, string> = {
  E: '/kg/pictures/level-2/elephant.jpg',
  F: '/kg/pictures/level-2/fish.jpg',
  G: '/kg/pictures/level-2/grapes.jpg',
  H: '/kg/pictures/level-2/house.jpg',
  I: '/kg/pictures/level-2/ice_cream.jpg',
  J: '/kg/pictures/level-2/juice.jpg',
}
type Phase = 'narrating' | 'ready' | 'requesting' | 'listening' | 'checking' | 'feedback' | 'error' | 'finished'

export function KGLevel2StudentExperience({ initial }: { initial: KGLevel2State }) {
  const router = useRouter()
  const reduceMotion = useReducedMotion()
  const [state, setState] = useState(initial)
  const [newReward, setNewReward] = useState<KGRewardCollection | null>(null)
  const [phase, setPhase] = useState<Phase>(initial.completed ? 'finished' : 'narrating')
  const [message, setMessage] = useState('')
  const [celebrating, setCelebrating] = useState(false)
  const [cycle, setCycle] = useState(0)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const startListeningRef = useRef<(() => void) | null>(null)
  const permissionPendingRef = useRef(false)
  const letter = state.activity?.letter
  const index = state.currentIndex
  const pendingId = state.pendingFeedback?.submissionId

  useEffect(() => {
    if (!celebrating) return
    const timer = window.setTimeout(() => setCelebrating(false), 1400)
    return () => window.clearTimeout(timer)
  }, [celebrating])

  useEffect(() => {
    if (state.completed || !letter) { setPhase('finished'); return }
    // Capture the guarded letter before nested async recording callbacks.
    const currentLetter: Level2Letter = letter
    const controller = new AbortController()
    let live = true
    let stream: MediaStream | undefined
    let recorder: MediaRecorder | undefined
    let stopWatcher: (() => void) | undefined
    let stopTimer: ReturnType<typeof setTimeout> | undefined
    let heardSpeechForTurn = false
    const audio = new Audio()
    function releaseMicrophone() {
      const releaseWatcher = stopWatcher
      stopWatcher = undefined
      releaseWatcher?.()
      if (stopTimer !== undefined) clearTimeout(stopTimer)
      stopTimer = undefined
      stream?.getTracks().forEach((track) => track.stop())
      stream = undefined
      if (recorderRef.current === recorder) recorderRef.current = null
      permissionPendingRef.current = false
    }
    async function deliverFeedback(submissionId: string, words: string, outcome: KGLevel2AttemptResult['outcome']) {
      if (!live || controller.signal.aborted) return
      setCelebrating(outcome === 'correct')
      setMessage(outcome === 'unclear'
        ? 'I could not hear a clear letter. Check your microphone and try saying it again.'
        : words)
      setPhase('feedback')
      await kgLevel2StudentService.playFeedback(submissionId, audio, controller.signal)
      if (!live || controller.signal.aborted) return
      const updated = await kgLevel2StudentService.acknowledge(submissionId, controller.signal)
      if (!live || controller.signal.aborted) return
      setCelebrating(false)
      setState(updated)
      if (updated.completed) {
        try { router.replace(await nextKGStudentRoute()) }
        catch { setMessage('Your progress is saved. Tap Continue when your connection returns.') }
        void kgRewardsService.rewardForCompletedLevel(2, updated.reward).then((reward) => {
          if (reward) {
            if (live && !controller.signal.aborted) setNewReward(reward)
            window.dispatchEvent(new CustomEvent('talkora:kg-reward-earned', { detail: { level: 2, reward } }))
          }
        })
        return
      }
      setCycle((n) => n + 1)
    }
    function fail(cause: unknown) {
      if (!live || controller.signal.aborted) return
      releaseMicrophone()
      setMessage(microphoneFailureMessage(cause))
      setPhase('error')
    }
    async function beginListening() {
      if (!live || permissionPendingRef.current || recorderRef.current) return
      permissionPendingRef.current = true
      setPhase('requesting')
      try {
        stream = await requestKGMicrophone(controller.signal)
      } finally {
        permissionPendingRef.current = false
      }
      if (!live || controller.signal.aborted) { releaseMicrophone(); return }
      const mimeTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4']
      const mimeType = mimeTypes.find((type) => MediaRecorder.isTypeSupported(type)) || ''
      const activeRecorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      recorder = activeRecorder
      recorderRef.current = activeRecorder
      const chunks: Blob[] = []
      let vadAvailable = true
      let recordingFinished = false
      const started = performance.now()
      activeRecorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data) }
      activeRecorder.onerror = () => {
        if (recordingFinished) return
        recordingFinished = true
        activeRecorder.onstop = null
        activeRecorder.onerror = null
        releaseMicrophone()
        fail(Object.assign(new Error('Microphone recording failed'), { name: 'NotReadableError' }))
      }
      activeRecorder.onstop = () => {
        if (recordingFinished) return
        recordingFinished = true
        lessonTurnTelemetry.mark('recorderStop', 'kg2')
        const durationMs = Math.min(11900, Math.max(250, Math.round(performance.now() - started)))
        const blob = new Blob(chunks, { type: activeRecorder.mimeType || mimeType || 'audio/webm' })
        releaseMicrophone()
        if (!live || controller.signal.aborted) return
        setPhase('checking')
        void kgLevel2StudentService.submit({
          letter: currentLetter, submissionId: window.crypto.randomUUID(), audio: blob, durationMs,
          noSpeech: (vadAvailable && !heardSpeechForTurn) || blob.size < 800,
          signal: controller.signal,
        }).then((result) => deliverFeedback(result.submissionId, result.feedbackText, result.outcome)).catch(fail)
      }
      activeRecorder.start()
      setPhase('listening')
      stopWatcher = watchVoiceActivity(stream, (info) => {
        if (info?.heardVoice) lessonTurnTelemetry.mark('speechEnd', 'kg2', info.lastVoiceAt)
        if (activeRecorder.state === 'recording') activeRecorder.stop()
      }, {
        silenceMs: 1100, minimumSpeechMs: 350, noSpeechTimeoutMs: 9500, confirmationFrames: 3,
        speechThreshold: .017, resumeContext: true, sampleIntervalMs: 50,
        onSpeech: () => { heardSpeechForTurn = true },
        onUnavailable: () => { vadAvailable = false },
      })
      stopTimer = setTimeout(() => { if (activeRecorder.state === 'recording') activeRecorder.stop() }, 11700)
    }
    const startFromButton = () => { void beginListening().catch(fail) }
    startListeningRef.current = startFromButton
    async function run() {
      if (state.pendingFeedback) {
        await deliverFeedback(state.pendingFeedback.submissionId, state.pendingFeedback.feedbackText, state.pendingFeedback.outcome)
      } else {
        setPhase('narrating')
        setMessage('Listen, then say the letter ' + letter + '!')
        await kgLevel2StudentService.playNarration(currentLetter, audio, controller.signal)
        if (!live || controller.signal.aborted) return
        const permission = await navigator.permissions?.query({ name: 'microphone' as PermissionName }).catch(() => undefined)
        if (!live || controller.signal.aborted) return
        if (permission?.state === 'granted') {
          startFromButton()
          return
        }
        setMessage('Tap Start speaking, then say the letter ' + letter + '.')
        setPhase('ready')
      }
    }
    void run().catch(fail)
    return () => {
      live = false
      if (startListeningRef.current === startFromButton) startListeningRef.current = null
      controller.abort()
      permissionPendingRef.current = false
      if (recorder?.state === 'recording') {
        recorder.onstop = null
        recorder.onerror = null
        recorder.ondataavailable = null
        recorder.stop()
      }
      releaseMicrophone()
      audio.pause()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, pendingId, cycle, state.completed, letter])

  async function retry() {
    setCelebrating(false)
    setPhase('requesting')
    setMessage('')
    try {
      // Retry saved feedback rather than submitting an answer twice.
      const fresh = await kgLevel2StudentService.state()
      setState(fresh)
      setCycle((old) => old + 1)
    } catch {
      setMessage('Could not reconnect. Check your connection and try again.')
      setPhase('error')
    }
  }
  async function continueToNextLesson() {
    setMessage('Opening your next lesson…')
    try { router.replace(await nextKGStudentRoute()) }
    catch { setMessage('Your progress is saved. Check your connection and try again.') }
  }
  const busy = phase === 'narrating' || phase === 'requesting' || phase === 'checking'
  const julieState = phase === 'listening' ? 'listening' : busy ? 'speaking' : state.completed ? 'celebrating' : phase === 'feedback' ? 'encouraging' : 'idle'
  const display = state.completed ? 'Wonderful! You finished Level 2!'
    : phase === 'listening' ? 'Your turn! Say "letter ' + letter + '".'
    : phase === 'narrating' ? 'Listen to Miss Julie first.'
    : phase === 'checking' ? 'Miss Julie is checking your answer.'
    : phase === 'requesting' ? 'Opening your microphone…' : message
  return (
    <main className="kg-alpha-play kg-level2-play kg-level2-visuals kg-level2-student" data-phase={phase} aria-label="Kindergarten Level 2 letters E to J">
      <Level2JungleWorld />
      <header className="kg-alpha-play-top">
        <Link className="kg-alpha-map-link" href="/student/kg/map">My garden</Link>
        <div className="kg-alpha-progress-wrap" aria-label={'Level 2, ' + index + ' of 6 letters complete'}>
          <span>LEVEL 2 · LETTERS E–J</span>
          <div className="kg-alpha-step-bar">
            {LEVEL2_LETTERS.map((name, i) => <i key={name} className={i < index ? 'done' : i === index ? 'current' : ''} />)}
          </div>
        </div>
        <span className="kg-alpha-level-pill"><Sparkles size={15} /> Miss Julie&apos;s class</span>
      </header>
      <div className="kg-alpha-scene">
        <aside className={`kg-alpha-teacher ${julieState === 'speaking' ? 'is-speaking' : ''}`}>
          <div className="kg-alpha-teacher-glow" aria-hidden="true" />
          <AnimatedMissJulie state={julieState} reducedMotion={Boolean(reduceMotion)} />
          <div className="kg-alpha-speech kg-level2-student-speech" data-microphone-warning={display === 'I could not find a microphone. Connect one, then tap Try again.' ? 'true' : undefined} role={phase === 'error' ? 'alert' : 'status'} aria-live="polite">{display}</div>
        </aside>
        <section className="kg-alpha-quest kg-alpha-teaching-board kg-level2-student-board" aria-label="Miss Julie's Level 2 teaching board"
          data-celebrating={celebrating ? 'true' : undefined} data-letter={letter}>
          <span className="kg-alpha-activity-label"><Sparkles size={17} /> LISTEN · LEARN · SPEAK</span>
          {state.completed ? (
            <div className="kg-alpha-ready kg-level2-finished">
              <div className="kg-level2-finished__letters" aria-hidden="true">E–J</div>
              <h1>Level 2 complete!</h1>
              <p>You said all six letters with Miss Julie. Hooray!</p>
              <p>Your progress is saved. Your next adventure will appear when it is ready.</p>
              <button type="button" className="kg-story-play" onClick={() => void continueToNextLesson()}>
                <CheckCircle2 size={18} /> Continue to next lesson
              </button>
              {message ? <p className="kg-alpha-status" role="status">{message}</p> : null}
            </div>
          ) : letter ? (
            <>
              <AnimatePresence mode="wait" initial={false}>
                <motion.div key={letter} className="kg-alpha-learning kg-level2-learning"
                  initial={reduceMotion ? false : { opacity: 0, y: 18, scale: .97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={reduceMotion ? undefined : { opacity: 0, y: -10 }}
                  transition={{ duration: reduceMotion ? 0 : .32 }}>
                  <div className="kg-alpha-lesson-art kg-board-lesson kg-level2-lesson-art">
                    <div className="kg-alpha-letter-orb kg-level2-letter-orb" aria-label={`Letter ${letter}`}>
                      <span>{letter}</span>
                      <small>{letter} is for</small>
                    </div>
                    <div className="kg-board-object kg-level2-word-picture">
                      <Image src={PICTURES[letter]} alt={`${WORDS[letter]} for letter ${letter}`} width={480} height={450}
                        sizes="(max-width: 760px) 36vw, 320px" />
                    </div>
                  </div>
                  <h1><span>{letter}</span> for <strong>{WORDS[letter]}!</strong></h1>
                  <p>Listen to Miss Julie, then say the letter <b>{letter}</b>. You can try again anytime.</p>
                  <span className="kg-level2-student-progress">{index + 1} of {LEVEL2_LETTERS.length} letters</span>
                  <div className="kg-level2-play__interaction">
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.div key={phase} className="kg-level2-play__interaction-state"
                        initial={reduceMotion ? false : { opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }}
                        exit={reduceMotion ? undefined : { opacity: 0, y: -4 }}
                        transition={{ duration: reduceMotion ? 0 : .18, ease: 'easeOut' }}>
                        {busy ? <span className="kg-alpha-status"><LoaderCircle className="kg-spin" size={19} /> {display}</span> : null}
                        {phase === 'ready' ? <button type="button" className="kg-story-play" onClick={() => startListeningRef.current?.()}>
                          <Mic size={22} /> Start speaking
                        </button> : null}
                        {phase === 'listening' ? <button type="button" className="kg-mic-pulse" onClick={() => {
                          if (recorderRef.current?.state === 'recording') recorderRef.current.stop()
                        }}><Mic size={22} /><span>Done speaking</span></button> : null}
                        {phase === 'feedback' ? <p className="kg-alpha-status is-feedback">{message}</p> : null}
                        {phase === 'error' ? <button type="button" className="kg-story-play" onClick={() => void retry()}>
                          <RotateCw size={18} /> Try again
                        </button> : null}
                      </motion.div>
                    </AnimatePresence>
                  </div>
                </motion.div>
              </AnimatePresence>
            </>
          ) : null}
        </section>
      </div>
      <LatencyReportButton />
      {newReward ? <KGRewardCelebration level={2} reward={newReward} onContinue={() => void continueToNextLesson()} onDismiss={() => setNewReward(null)} /> : null}
    </main>
  )
}
