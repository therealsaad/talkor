'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import {
  ArrowLeft,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCw,
  Volume2,
  Award,
  RotateCcw,
} from 'lucide-react'
import data from '../../../../../../backend/src/curriculum/spoken-v2/health-and-doctor.json'
import practiceSteps from '../../../../../../backend/src/curriculum/spoken-v2/health-and-doctor-practice-steps.json'
import { apiClient, getStoredToken } from '@/lib/api-client'
import { requestKGMicrophone } from '@/lib/kg-microphone'
import { supportedVoiceMime, monitorMicrophoneLoss } from '@/lib/voice-turn-safety'
import { watchVoiceActivity } from '@/lib/voice-activity'
import { JulieGardenActor } from '../../../JulieGardenActor'
import { useClassroomDisplay } from '../../../use-classroom-display'
import type { StoryVoicePhase } from '../../../use-story-voice'
import { SmartMicDock, type Class5MicState, type SentenceMode } from './SmartMicDock'
import { HealthSceneStage } from './HealthSceneStage'
import { watchClinicBargeIn } from './clinic-barge-in'
import styles from './health-doctor.module.css'

type Locale = 'en' | 'hi' | 'mr'
type TurnProfile = 'short-sentence' | 'conversational' | 'multi-sentence' | 'assessment'

type ListeningBudget = {
  silenceAfterSpeechMs: number
  noSpeechTimeoutMs: number
  maxDurationMs: number
}

type PromptResponse = {
  audioBase64: string
  contentType: string
  provider: string
  text: string
  ticket: string
  stage: number
  listenAfter: boolean
  listeningBudget: ListeningBudget
  sentenceMode: SentenceMode
  sentenceTemplate: string
}

type EvaluationSummary = {
  verdict: string
  accepted: boolean
  decisionSource: string
  wordCount: number
  sentenceCount: number
  coreWordsUsed: string[]
  extendedWordsUsed: string[]
  rubric: {
    vocabulary: { score: number; status: string }
    grammar: { score: number; status: string }
    fluency: { score: number | null; status: string }
    pronunciation: { score: number | null; status: string; note: string }
  }
  strengths: string[]
  focusSkill: string
  feedbackMessage: string
}

type TurnResponse = {
  audioBase64?: string
  contentType?: string
  provider?: string
  transcript: string
  heard: boolean
  retry: boolean
  advance: boolean
  verdict: string
  decisionSource: string
  message: string
  language?: string
  evaluation?: EvaluationSummary
  teacherContext?: string
  ackTicket?: string
  failedAttempts?: number
  stage?: number
  ticket?: string
  listeningBudget?: ListeningBudget
  inputMode?: 'text-accessible'
}

const BUDGET_FALLBACK: Record<TurnProfile, ListeningBudget> = {
  'short-sentence': { silenceAfterSpeechMs: 1800, noSpeechTimeoutMs: 9000, maxDurationMs: 12000 },
  conversational: { silenceAfterSpeechMs: 2400, noSpeechTimeoutMs: 10000, maxDurationMs: 12000 },
  'multi-sentence': { silenceAfterSpeechMs: 3200, noSpeechTimeoutMs: 11000, maxDurationMs: 24000 },
  assessment: { silenceAfterSpeechMs: 3600, noSpeechTimeoutMs: 12000, maxDurationMs: 28000 },
}

const STAGE_LABELS = ['Observe', 'Understand', 'Practise', 'Speak'] as const
function firstPracticePrompt(order: number, locale: Locale) {
  return practiceSteps[String(order) as keyof typeof practiceSteps][0].prompt[locale]
}

function mapMicToJulie(mic: Class5MicState): StoryVoicePhase {
  switch (mic) {
    case 'preparing': return 'loading'
    case 'teaching': return 'speaking'
    case 'listening':
    case 'detecting': return 'listening'
    case 'thinking': return 'thinking'
    case 'retry': return 'retry'
    case 'accepted': return 'feedback'
    case 'error': return 'error'
    case 'paused':
    default: return 'idle'
  }
}

export function HealthDoctorClassroom({
  audience = 'staff',
  initialCursor = 0,
  runMode = 'learning',
  onCompletedAll,
  onReplay,
}: {
  audience?: 'staff' | 'student'
  initialCursor?: number
  runMode?: 'learning' | 'replay'
  onCompletedAll?: () => void
  onReplay?: () => void
}) {
  const apiBase = audience === 'student' ? '/spoken-v2-student/health-and-doctor' : '/spoken-v2-staff-voice/health-and-doctor'
  const display = useClassroomDisplay(true)
  const clampedStart = Math.max(0, Math.min(data.sessions.length - 1, initialCursor))
  const [sessionIndex, setSessionIndex] = useState(clampedStart)
  const [locale, setLocale] = useState<Locale>('en')
  const [micState, setMicState] = useState<Class5MicState>('paused')
  const [running, setRunning] = useState(false)
  const [muted, setMuted] = useState(false)
  const [amplitude, setAmplitude] = useState(0)
  const [partialTranscript, setPartialTranscript] = useState('')
  const [finalTranscript, setFinalTranscript] = useState('')
  const [stage, setStage] = useState(0)
  const [teacherLine, setTeacherLine] = useState(firstPracticePrompt(data.sessions[clampedStart].order, 'en'))
  const [hintLevel, setHintLevel] = useState(0)
  const [lastEvaluation, setLastEvaluation] = useState<EvaluationSummary | null>(null)
  const [serviceNotice, setServiceNotice] = useState<string | null>(null)
  const [completedAll, setCompletedAll] = useState(initialCursor >= data.sessions.length)
  const [completedIds, setCompletedIds] = useState<string[]>(
    data.sessions.slice(0, Math.min(data.sessions.length, initialCursor)).map(s => s.id),
  )
  const [playingTeacher, setPlayingTeacher] = useState(false)
  const [bargeListening, setBargeListening] = useState(false)
  const [clarificationMode, setClarificationMode] = useState(false)
  const clarifyOnly = useRef(false)

  const session = data.sessions[sessionIndex]
  const sceneMeta = data.scenes[session.scene as keyof typeof data.scenes] ?? data.scenes['health-entrance']

  const autoStartedRef = useRef<string | null>(null)
  const autoAdvanceRef = useRef(false)
  const hasStartedRef = useRef(false)
  const silenceRetries = useRef(0)
  const busyRef = useRef(false)
  const pendingAckRef = useRef<TurnResponse | null>(null)
  const beginListeningRef = useRef<((gen: number) => Promise<void>) | null>(null)
  const [needsStartTap, setNeedsStartTap] = useState(false)
  const typingPreferenceRef = useRef(false)

  const resources = useRef<{
    generation: number
    abort: AbortController | null
    audio: HTMLAudioElement | null
    audioUrl: string | null
    cancelAudio: (() => void) | null
    stream: MediaStream | null
    recorder: MediaRecorder | null
    watchStop: (() => void) | null
    micLossStop: (() => void) | null
    maxTimer: number | null
    advanceTimer: number | null
    manualStopFn: (() => void) | null
    ticket: string | null
    teacherContext: string | null
    listeningBudget: ListeningBudget
  }>({
    generation: 0,
    abort: null,
    audio: null,
    audioUrl: null,
    cancelAudio: null,
    stream: null,
    recorder: null,
    watchStop: null,
    micLossStop: null,
    maxTimer: null,
    advanceTimer: null,
    manualStopFn: null,
    ticket: null,
    teacherContext: null,
    listeningBudget: BUDGET_FALLBACK['short-sentence'],
  })

  const cleanup = useCallback(() => {
    const r = resources.current
    r.generation += 1
    autoAdvanceRef.current = false
    busyRef.current = false
    r.cancelAudio?.()
    r.cancelAudio = null
    setPlayingTeacher(false)
    setBargeListening(false)
    r.abort?.abort()
    r.abort = null
    r.watchStop?.()
    r.watchStop = null
    r.micLossStop?.()
    r.micLossStop = null
    r.manualStopFn = null
    if (r.maxTimer !== null) window.clearTimeout(r.maxTimer)
    r.maxTimer = null
    if (r.advanceTimer !== null) window.clearTimeout(r.advanceTimer)
    r.advanceTimer = null
    if (r.recorder) {
      r.recorder.ondataavailable = null
      r.recorder.onstop = null
      r.recorder.onerror = null
      if (r.recorder.state !== 'inactive') {
        try { r.recorder.stop() } catch { /* ignore */ }
      }
      r.recorder = null
    }
    if (r.stream) {
      r.stream.getTracks().forEach(t => t.stop())
      r.stream = null
    }
    if (r.audio) {
      r.audio.pause()
      r.audio.onended = null
      r.audio.onplaying = null
      r.audio.onerror = null
      r.audio.removeAttribute('src')
    }
    if (r.audioUrl) {
      URL.revokeObjectURL(r.audioUrl)
      r.audioUrl = null
    }
    setAmplitude(0)
  }, [])

  useEffect(() => {
    setStage(0)
    clarifyOnly.current = false
    setClarificationMode(false)
    setTeacherLine(firstPracticePrompt(session.order, locale))
    setPartialTranscript('')
    setFinalTranscript('')
    setHintLevel(0)
    silenceRetries.current = 0
    pendingAckRef.current = null
    setLastEvaluation(null)
    setServiceNotice(null)
    resources.current.ticket = null
    resources.current.teacherContext = null
    resources.current.listeningBudget = BUDGET_FALLBACK[session.turnProfile as TurnProfile]
  }, [session, locale])

  useEffect(() => {
    const onHidden = () => {
      if (document.hidden) {
        cleanup()
        setRunning(false)
        setMicState('paused')
      }
    }
    document.addEventListener('visibilitychange', onHidden)
    window.addEventListener('pagehide', cleanup)
    return () => {
      document.removeEventListener('visibilitychange', onHidden)
      window.removeEventListener('pagehide', cleanup)
      cleanup()
    }
  }, [cleanup])

  const playBase64Audio = useCallback(async (base64: string, contentType: string, gen: number, mayInterrupt = false): Promise<boolean> => {
    if (!base64 || resources.current.generation !== gen) throw new Error('Playback unavailable')
    const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0))
    const url = URL.createObjectURL(new Blob([bytes], { type: contentType || 'audio/mpeg' }))
    const audio = resources.current.audio ?? new Audio()
    resources.current.audio = audio
    if (resources.current.audioUrl) URL.revokeObjectURL(resources.current.audioUrl)
    resources.current.audioUrl = url
    audio.src = url
    return await new Promise<boolean>((resolve, reject) => {
      let settled = false
      let stopInterruption: (() => void) | undefined
      const done = (err?: Error, interrupted = false) => {
        if (settled) return
        settled = true
        stopInterruption?.()
        resources.current.cancelAudio = null
        audio.onended = null
        audio.onplaying = null
        audio.onerror = null
        if (resources.current.generation === gen) setPlayingTeacher(false)
        if (err) reject(err)
        else resolve(!interrupted)
      }
      resources.current.cancelAudio = () => done(new Error('Playback cancelled'))
      audio.onplaying = () => {
        if (resources.current.generation !== gen || settled) return
        setPlayingTeacher(true)
        const signal = resources.current.abort?.signal
        if (mayInterrupt && signal && !stopInterruption && !typingPreferenceRef.current) {
          stopInterruption = watchClinicBargeIn(signal, () => {
            if (settled || resources.current.generation !== gen) return
            audio.pause()
            done(undefined, true)
          }, active => { if (resources.current.generation === gen) setBargeListening(active) })
        }
      }
      audio.onended = () => done()
      audio.onerror = () => done(new Error('Audio playback failed'))
      void audio.play().catch(err => done(err instanceof Error ? err : new Error('Playback blocked')))
    })
  }, [])

  const speakWord = useCallback(async (word: string) => {
    if (session.acceptance.independent || session.sentenceMode === 'independent' || session.sentenceMode === 'assessment' || pendingAckRef.current ||
        muted || (busyRef.current && micState !== 'listening' && micState !== 'detecting')) return
    const resumeCapture = running && !!resources.current.ticket
    cleanup()
    const gen = resources.current.generation
    const abort = new AbortController()
    resources.current.abort = abort
    busyRef.current = true
    setMicState('teaching')
    try {
      const audio = await apiClient<{ audioBase64: string; contentType: string }>(`${apiBase}/word`, {
        method: 'POST',
        body: JSON.stringify({ sessionId: session.id, word, mode: runMode }),
        signal: abort.signal,
      })
      if (resources.current.generation !== gen) return
      if (!audio.audioBase64) throw new Error('Word audio unavailable')
      await playBase64Audio(audio.audioBase64, audio.contentType, gen)
      if (resources.current.generation !== gen) return
      busyRef.current = false
      if (resumeCapture && !typingPreferenceRef.current) await beginListeningRef.current?.(gen)
      else { setRunning(false); setMicState('paused') }
    } catch {
      if (resources.current.generation !== gen) return
      busyRef.current = false
      setRunning(false)
      setMicState('error')
      setServiceNotice('Word audio is temporarily unavailable. Tap the mic to continue.')
    }
  }, [apiBase, cleanup, micState, muted, playBase64Audio, running, runMode, session])
  const handleTurnResult = useCallback(async (res: TurnResponse, gen: number) => {
    if (resources.current.generation !== gen) return
    setServiceNotice(null)
    setPartialTranscript('')
    setFinalTranscript(res.transcript || '')
    setTeacherLine(res.message || session.teacherPrompt[locale])
    if (res.evaluation) setLastEvaluation(res.evaluation)

    // Never acknowledge an accepted turn whose feedback is missing. A retry
    // fetches a fresh turn rather than persisting unplayed feedback.
    if (!res.audioBase64 || (res.advance && (res.stage !== 3 || (audience === 'student' && !res.ackTicket)))) {
      resources.current.ticket = null
      resources.current.teacherContext = null
      pendingAckRef.current = null
      busyRef.current = false
      setRunning(false)
      setMicState('error')
      setServiceNotice('Feedback is temporarily unavailable. Tap the mic to try again.')
      return
    }
    if (res.advance) {
      setRunning(true)
      setMicState('accepted')
      pendingAckRef.current = res
    } else {
      setMicState(res.verdict === 'practice-complete' ? 'teaching' : 'retry')
      setHintLevel(prev => Math.min(3, res.failedAttempts ?? prev + 1))
    }

    // An accepted answer is not a saved session until feedback playback finishes
    // and the authoritative student acknowledgement succeeds.
    let feedbackCompleted = true
    if (res.audioBase64) {
      try {
        feedbackCompleted = await playBase64Audio(res.audioBase64, res.contentType || 'audio/mpeg', gen, !res.advance && res.retry && !muted && !typingPreferenceRef.current)
      } catch {
        if (resources.current.generation !== gen) return
        setMicState('error')
        setRunning(false)
        busyRef.current = false
        if (!res.advance) {
          resources.current.ticket = null
          resources.current.teacherContext = null
          setStage(0)
          setTeacherLine(firstPracticePrompt(session.order, locale))
        }
        setServiceNotice('Feedback playback was interrupted. Tap the mic to retry.')
        return
      }
    }
    if (resources.current.generation !== gen) return
    clarifyOnly.current = !feedbackCompleted
    setClarificationMode(!feedbackCompleted)
    if (res.ticket) resources.current.ticket = res.ticket
    if (res.listeningBudget) resources.current.listeningBudget = res.listeningBudget
    resources.current.teacherContext = res.teacherContext ?? null
    if (typeof res.stage === 'number' && res.stage >= 0 && res.stage <= 3) {
      setStage(res.stage)
      if (res.verdict === 'practice-complete') {
        setFinalTranscript('')
        setHintLevel(0)
      }
    }

    if (!feedbackCompleted) {
      // The interrupted question is not heard in full. A fresh clarification-only
      // turn cannot advance, grant XP, or obtain a final receipt.
      busyRef.current = false
      setRunning(true)
      setTeacherLine({en:'Miss Julie paused. Ask your question now.',hi:'मिस जूली रुक गई हैं। अपना सवाल पूछो।',mr:'मिस ज्युली थांबल्या. आता प्रश्न विचार.'}[locale])
      await beginListeningRef.current?.(gen)
      return
    }
    if (res.advance) {
      let nextCursor = sessionIndex + 1
      if (audience === 'student') {
        try {
          if (!res.ackTicket) throw new Error('Missing acknowledgement')
          const saved = await apiClient<{ cursor: number; total: number }>(`${apiBase}/ack`, {
            method: 'POST',
            signal: resources.current.abort?.signal,
            body: JSON.stringify({ sessionId: session.id, ticket: res.ackTicket, mode: runMode }),
          })
          if (saved.total !== data.sessions.length || saved.cursor !== sessionIndex + 1) throw new Error('Cursor changed')
          nextCursor = saved.cursor
        } catch {
          if (resources.current.generation !== gen) return
          busyRef.current = false
          setRunning(false)
          setMicState('error')
          setServiceNotice('Your answer was accepted, but saving is not confirmed. Tap the mic to try saving again.')
          return
        }
      }
      if (resources.current.generation !== gen) return
      pendingAckRef.current = null
      setCompletedIds(prev => (prev.includes(session.id) ? prev : [...prev, session.id]))
      resources.current.advanceTimer = window.setTimeout(() => {
        if (resources.current.generation !== gen) return
        busyRef.current = false
        if (nextCursor < data.sessions.length) {
          autoAdvanceRef.current = true
          autoStartedRef.current = null
          setSessionIndex(nextCursor)
          setMicState('paused')
        } else {
          setCompletedAll(true)
          setRunning(false)
          setMicState('accepted')
          onCompletedAll?.()
        }
      }, 950)
    } else if (res.retry && !muted && !typingPreferenceRef.current && res.inputMode !== 'text-accessible') {
      busyRef.current = false
      setMicState('preparing')
      resources.current.advanceTimer = window.setTimeout(() => {
        if (resources.current.generation === gen) { setRunning(true); void beginListeningRef.current?.(gen) }
      }, 650)
    } else {
      busyRef.current = false
      setRunning(false)
      setMicState('paused')
      if (!res.retry) {
        resources.current.ticket = null
        resources.current.teacherContext = null
      }
      setServiceNotice(res.retry && res.inputMode === 'text-accessible' ? null : 'Take a moment, then resume when you are ready.')
    }
  }, [apiBase, audience, locale, muted, onCompletedAll, playBase64Audio, runMode, session.id, session.order, session.teacherPrompt, sessionIndex])

  const beginListening = useCallback(async (gen: number) => {
    if (resources.current.generation !== gen) return
    if (busyRef.current || pendingAckRef.current) return
    if (muted || !getStoredToken()) {
      setMicState('paused')
      return
    }
    busyRef.current = true
    const abort = resources.current.abort ?? new AbortController()
    resources.current.abort = abort
    let stream: MediaStream
    try {
      stream = await requestKGMicrophone(abort.signal)
    } catch {
      if (resources.current.generation === gen) {
        busyRef.current = false
        setRunning(false)
        setMicState('error')
        setServiceNotice('Microphone permission is required for speaking. You can also use Type for accessibility.')
      }
      return
    }
    if (resources.current.generation !== gen) {
      stream.getTracks().forEach(t => t.stop())
      return
    }

    resources.current.stream = stream
    let recorder: MediaRecorder
    try {
      const mime = supportedVoiceMime(t => MediaRecorder.isTypeSupported(t))
      recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream)
    } catch {
      cleanup()
      setRunning(false)
      setMicState('error')
      setServiceNotice('Recording is unavailable on this device. You can type an accessible answer.')
      return
    }
    resources.current.recorder = recorder
    const chunks: Blob[] = []
    const startedAt = performance.now()
    let heard = false
    let stopping = false
    const budget = resources.current.listeningBudget

    const stopCapture = () => {
      if (stopping || resources.current.generation !== gen) return
      stopping = true
      resources.current.watchStop?.()
      resources.current.watchStop = null
      resources.current.micLossStop?.()
      resources.current.micLossStop = null
      resources.current.manualStopFn = null
      if (resources.current.maxTimer !== null) window.clearTimeout(resources.current.maxTimer)
      resources.current.maxTimer = null
      if (recorder.state !== 'inactive') recorder.stop()
      stream.getTracks().forEach(t => t.stop())
      resources.current.stream = null
      setAmplitude(0)
    }
    resources.current.manualStopFn = stopCapture

    recorder.ondataavailable = e => {
      if (e.data.size && resources.current.generation === gen) chunks.push(e.data)
    }
    recorder.onerror = () => {
      if (resources.current.generation === gen) { cleanup(); setRunning(false); setMicState('error'); setServiceNotice('Microphone recording stopped. Tap to retry.') }
    }
    resources.current.micLossStop = monitorMicrophoneLoss(stream, () => {
      if (resources.current.generation === gen) {
        cleanup()
        setRunning(false)
        setMicState('error')
        setServiceNotice('Microphone disconnected. Please reconnect or use Type.')
      }
    })

    recorder.onstop = () => {
      if (resources.current.generation !== gen) return
      resources.current.recorder = null
      const durationMs = Math.round(performance.now() - startedAt)
      if (!heard || durationMs < 250 || !chunks.length || !resources.current.ticket) {
        busyRef.current = false
        setMicState('retry')
        setServiceNotice('I did not hear speech clearly. Let’s try again.')
        setPartialTranscript('')
        if (++silenceRetries.current <= 2 && !muted && resources.current.ticket) {
          resources.current.advanceTimer = window.setTimeout(() => {
            if (resources.current.generation === gen) void beginListeningRef.current?.(gen)
          }, 850)
        } else {
          setRunning(false)
          setMicState('paused')
          setServiceNotice('Tap the mic when you are ready to continue.')
        }
        return
      }
      silenceRetries.current = 0
      const audioBlob = new Blob(chunks, { type: recorder.mimeType || chunks[0].type })
      const form = new FormData()
      form.append('audio', audioBlob, 'class5-speech')
      form.append('durationMs', String(Math.min(durationMs, budget.maxDurationMs)))
      form.append('sessionId', session.id)
      form.append('locale', locale)
      form.append('mode', runMode)
      form.append('intent', clarifyOnly.current ? 'clarify' : 'answer')
      form.append('ticket', resources.current.ticket)
      if (resources.current.teacherContext) form.append('teacherContext', resources.current.teacherContext)

      setMicState('thinking')
      setPartialTranscript('')
      void apiClient<TurnResponse>(`${apiBase}/turn`, {
        method: 'POST',
        body: form,
        signal: abort.signal,
      })
        .then(reply => handleTurnResult(reply, gen))
        .catch(() => {
          if (resources.current.generation === gen) {
            busyRef.current = false
            setRunning(false)
            setMicState('error')
            setServiceNotice('Voice service is temporarily unavailable. Tap to restart the session.')
            resources.current.ticket = null
            resources.current.teacherContext = null
          }
        })
    }

    try { recorder.start(150) } catch { cleanup(); setRunning(false); setMicState('error'); return }
    setMicState('listening')
    setServiceNotice(null)
    setFinalTranscript('')
    setPartialTranscript('')
    const unwatch = watchVoiceActivity(
      stream,
      () => stopCapture(),
      {
        silenceMs: 1600,
        silenceAfterSpeechMs: budget.silenceAfterSpeechMs,
        quickSpeechMs: 700,
        hesitationMs: 600,
        minimumSpeechMs: 250,
        noSpeechTimeoutMs: budget.noSpeechTimeoutMs,
        sampleIntervalMs: 50,
        resumeContext: true,
        onLevel: rms => {
          if (resources.current.generation !== gen) return
          const normalized = Math.min(1, rms * 8.5)
          setAmplitude(normalized)
          if (normalized > 0.16) setMicState('detecting')
        },
        onSpeech: () => {
          heard = true
          if (resources.current.generation === gen) setMicState('detecting')
        },
      },
    )
    resources.current.watchStop = unwatch
    resources.current.maxTimer = window.setTimeout(stopCapture, budget.maxDurationMs)
  }, [apiBase, cleanup, handleTurnResult, locale, muted, runMode, session.id])

  useEffect(() => {
    beginListeningRef.current = beginListening
  }, [beginListening])

  const startSessionTurn = useCallback(async () => {
    if (pendingAckRef.current || completedAll) return
    cleanup()
    autoStartedRef.current = `${session.id}:${locale}`
    resources.current.ticket = null
    clarifyOnly.current = false
    setClarificationMode(false)
    setServiceNotice(null)
    setNeedsStartTap(false)
    setRunning(true)
    hasStartedRef.current = true
    silenceRetries.current = 0
    busyRef.current = true
    const gen = resources.current.generation
    const abort = new AbortController()
    resources.current.abort = abort

    if (!getStoredToken()) {
      busyRef.current = false
      setServiceNotice('Please sign in to use the live classroom.')
      setMicState('paused')
      setRunning(false)
      return
    }

    setMicState('preparing')
    try {
      const prompt = await apiClient<PromptResponse>(`${apiBase}/prompt`, {
        method: 'POST',
        body: JSON.stringify({ sessionId: session.id, locale, hintLevel, mode: runMode }),
        signal: abort.signal,
      })
      if (resources.current.generation !== gen) return
      if (prompt.stage !== 0 || !prompt.ticket) throw new Error('Classroom protocol unavailable')
      resources.current.teacherContext = null
      resources.current.listeningBudget = prompt.listeningBudget || BUDGET_FALLBACK[session.turnProfile as TurnProfile]
      setStage(prompt.stage ?? 0)
      setTeacherLine(prompt.text)
      setMicState('teaching')

      let promptCompleted = true
      if (prompt.audioBase64) {
        try {
          promptCompleted = await playBase64Audio(prompt.audioBase64, prompt.contentType, gen, !muted && !typingPreferenceRef.current)
        } catch {
          if (resources.current.generation !== gen) return
          busyRef.current = false
          setRunning(false)
          setMicState('paused')
          setNeedsStartTap(true)
          setServiceNotice('Tap Start to enable Miss Julie’s voice.')
          return
        }
      } else {
        busyRef.current = false
        setRunning(false)
        setMicState('error')
        setServiceNotice('Miss Julie’s voice is temporarily unavailable. Tap to retry.')
        return
      }

      if (resources.current.generation !== gen) return
      resources.current.ticket = prompt.ticket
      clarifyOnly.current = !promptCompleted
      setClarificationMode(!promptCompleted)
      if (!promptCompleted) setTeacherLine({en:'Miss Julie paused. Ask your question now.',hi:'मिस जूली रुक गई हैं। अपना सवाल पूछो।',mr:'मिस ज्युली थांबल्या. आता प्रश्न विचार.'}[locale])
      busyRef.current = false
      if (prompt.listenAfter && !muted && !typingPreferenceRef.current) {
        await beginListening(gen)
      } else {
        setRunning(false)
        setMicState('paused')
      }
    } catch {
      if (resources.current.generation !== gen) return
      setMicState('error')
      setRunning(false)
      busyRef.current = false
      setServiceNotice('The classroom voice service is temporarily unavailable. Tap to retry.')
    }
  }, [apiBase, beginListening, cleanup, completedAll, hintLevel, locale, muted, playBase64Audio, runMode, session.id, session.turnProfile])

  // Resume automatically only after permission is granted or a deliberate start.
  // A pause, device error or blocked autoplay never reopens the mic by itself.
  useEffect(() => {
    if (completedAll || muted || !getStoredToken()) return
    const key = `${session.id}:${locale}`
    if (autoStartedRef.current === key) return
    const approvedAdvance = autoAdvanceRef.current
    let cancelled = false
    let timer: number | undefined
    const launch = () => {
      if (cancelled || document.hidden) return
      timer = window.setTimeout(() => { if (!cancelled && !document.hidden) { autoAdvanceRef.current = false; void startSessionTurn() } }, 250)
    }
    if (approvedAdvance) launch()
    else if (!hasStartedRef.current && navigator.permissions) {
      void navigator.permissions.query({ name: 'microphone' as PermissionName }).then(result => {
        if (result.state === 'granted') launch()
        else if (!cancelled) setNeedsStartTap(true)
      }).catch(() => { if (!cancelled) setNeedsStartTap(true) })
    } else if (!hasStartedRef.current) setNeedsStartTap(true)
    return () => { cancelled = true; if (timer !== undefined) window.clearTimeout(timer) }
  }, [completedAll, locale, muted, session.id, startSessionTurn])

  // Detect which fictional character Miss Julie is currently talking about so they spotlight live!
  const highlightedCharacterId = (() => {
    if (session.acceptance.independent || session.sentenceMode === 'independent' || session.sentenceMode === 'assessment') return null
    const lower = teacherLine.normalize('NFKC').toLocaleLowerCase()
    const mentioned = session.characters
      .map(id => data.characters.find(character => character.id === id))
      .filter((character): character is (typeof data.characters)[number] => Boolean(character))
      .map(character => ({ id: character.id, index: lower.indexOf(character.name.toLocaleLowerCase()) }))
      .filter(character => character.index >= 0)
      .sort((a, b) => a.index - b.index)
    return mentioned[0]?.id ?? null
  })()

  const handleAccessibleSubmit = useCallback(async (text: string) => {
    if (busyRef.current || pendingAckRef.current || completedAll) return
    setFinalTranscript(text)
    setPartialTranscript('')
    if (!getStoredToken() || !resources.current.ticket) {
      setServiceNotice('Please start the signed-in classroom before answering.')
      setMicState('retry')
      return
    }
    const gen = resources.current.generation
    busyRef.current = true
    setMicState('thinking')
    try {
      const reply = await apiClient<TurnResponse>(`${apiBase}/accessible-turn`, {
        method: 'POST',
        signal: resources.current.abort?.signal,
        body: JSON.stringify({
          sessionId: session.id,
          locale,
          transcript: text,
          ticket: resources.current.ticket,
          teacherContext: resources.current.teacherContext ?? undefined,
          mode: runMode,
          inputMode: 'text-accessible',
          intent: clarifyOnly.current ? 'clarify' : 'answer',
        }),
      })
      await handleTurnResult(reply, gen)
    } catch {
      if (resources.current.generation !== gen) return
      busyRef.current = false
      setRunning(false)
      setMicState('error')
      setServiceNotice('Could not evaluate typed answer. Restart the session and try again.')
      resources.current.ticket = null
      resources.current.teacherContext = null
    }
  }, [apiBase, completedAll, handleTurnResult, locale, runMode, session.id])

  const effectiveMicState = micState
  const progressPercent = Math.round((completedIds.length / data.sessions.length) * 100)
  const canManualFinish = effectiveMicState === 'detecting' || effectiveMicState === 'listening'

  return (
    <main ref={display.root} className={styles.room} data-lesson-id="spoken-v2-g05-l02" data-audience={audience} lang={locale}>
      <div className={styles.backdropLayer} aria-hidden="true">
        <Image
          src={sceneMeta.landscape}
          alt=""
          fill
          sizes="100vw"
          unoptimized
          priority
          className={`${styles.backdropImg} ${styles.backdropLandscape}`}
        />
        <Image
          src={sceneMeta.portrait}
          alt=""
          fill
          sizes="100vw"
          unoptimized
          priority
          className={`${styles.backdropImg} ${styles.backdropPortrait}`}
        />
        <div className={styles.backdropTint} data-scene={session.scene} />
      </div>

      <header className={styles.hud}>
        <div className={styles.hudLeft}>
          <Link
            href={audience === 'student' ? '/student/levels' : '/school/curriculum-map?curriculum=spoken-v2'}
            className={styles.iconBtn}
            aria-label="Back to journey map"
          >
            <ArrowLeft size={18} />
            <span>Map</span>
          </Link>
          <div className={styles.brandBlock}>
            <span className={styles.eyebrow}>Class 5 · Level 2 · Fictional English practice</span>
            <h1 className={styles.title}>Health and the Doctor</h1>
          </div>
        </div>

        <div className={styles.hudCenter}>
          
          <span className={styles.progressPill}>
            <span>{completedIds.length} / {data.sessions.length} practised</span>
            <span className={styles.progressTrack} aria-hidden="true">
              <span className={styles.progressFill} style={{ width: `${progressPercent}%` }} />
            </span>
          </span>
        </div>

        <div className={styles.hudRight}>
          {audience === 'staff' && (
            <select
              aria-label="Jump to session"
              className={styles.sessionPicker}
              value={sessionIndex}
              onChange={e => {
                cleanup()
                setRunning(false)
                setCompletedAll(false)
                setMicState('paused')
                autoStartedRef.current = null
                autoAdvanceRef.current = true
                setSessionIndex(Number(e.target.value))
              }}
            >
              {data.sessions.map((s, i) => (
                <option key={s.id} value={i}>
                  {s.order}. {s.title}
                </option>
              ))}
            </select>
          )}

          <div className={styles.localeToggle} role="group" aria-label="Language help">
            {(['en', 'hi', 'mr'] as Locale[]).map(code => (
              <button
                key={code}
                type="button"
                data-active={locale === code}
                disabled={!!pendingAckRef.current || locale === code}
                onClick={() => { cleanup(); setRunning(false); setMicState('paused'); setLocale(code); autoStartedRef.current = null; autoAdvanceRef.current = running }}
              >
                {code.toUpperCase()}
              </button>
            ))}
          </div>

          <button
            type="button"
            className={styles.iconBtn}
            onClick={() => {
              if (pendingAckRef.current && !busyRef.current) {
                resources.current.abort = new AbortController()
                busyRef.current = true
                void handleTurnResult(pendingAckRef.current, resources.current.generation)
              } else if (running) {
                cleanup()
                setRunning(false)
                setMicState('paused')
              } else if (!busyRef.current && !completedAll) {
                void startSessionTurn()
              }
            }}
            aria-label={running ? 'Pause lesson' : 'Start or replay Miss Julie'}
          >
            {running ? <Pause size={18} /> : <Play size={18} />}
          </button>

          <button
            type="button"
            className={styles.iconBtn}
            onClick={() => void display.rotate()}
            aria-label="Rotate screen orientation"
            title="Rotate screen"
          >
            <RotateCw size={18} />
          </button>

          <button
            type="button"
            className={styles.iconBtn}
            onClick={() => void display.toggle()}
            aria-label={display.fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            aria-pressed={display.fullscreen}
          >
            {display.fullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
          </button>
        </div>
      </header>

      {display.rotationHint && (
        <div className={styles.rotationBanner} role="status">
          <span>{display.rotationHint}</span>
          <button type="button" onClick={display.clearRotationHint}>OK</button>
        </div>
      )}

      {completedAll ? (
        <section className={styles.mainStage} data-complete="true" style={{ gridTemplateColumns: '1fr', justifyItems: 'center', padding: '40px 20px' }}>
          <div className={styles.speechBubble} style={{ maxWidth: 680, textAlign: 'center' }}>
            <Award size={44} color="#f97316" style={{ margin: '0 auto 10px' }} aria-hidden="true" />
            <h2 style={{ margin: '0 0 8px', fontSize: '1.8rem' }}>Wellness Clinic Complete!</h2>
            <p style={{ margin: '0 0 12px', color: '#334155', fontWeight: 600 }}>
              Sessions completed: {completedIds.length} / {data.sessions.length}.
              Pronunciation remains marked <strong>unverified</strong> until acoustic scoring or educator review.
            </p>
            <button
              type="button"
              className={styles.accessibleSend}
              onClick={() => {
                if (audience === 'student') { onReplay?.(); return }
                cleanup(); setCompletedIds([]); setCompletedAll(false); setSessionIndex(0); setMicState('paused')
                autoStartedRef.current = null; autoAdvanceRef.current = true
              }}
            >
              <RotateCcw size={18} />
              <span>Replay Level 2</span>
            </button>
          </div>
        </section>
      ) : (
        <div key={session.scene} className={styles.mainStage} data-scene={session.scene} data-scene-layout="clinic">
          <div className={styles.dialoguePanel}>
            <div className={styles.speechBubble} role="status" aria-live="polite">
              <div className={styles.speechHeader}>
                <span className={styles.speechSpeaker}>Miss Julie · {session.title}</span>
                <span className={styles.speechScene}>Session {session.order} · {STAGE_LABELS[stage]} {stage + 1}/4</span>
              </div>
              <p className={styles.speechQuestion}>{teacherLine}</p>

            </div>

            {serviceNotice && (
              <div className={styles.offlineNotice} role="status">
                <Volume2 size={14} aria-hidden="true" />
                <span>{serviceNotice}</span>
              </div>
            )}

          </div>
          <aside className={styles.julieColumn} data-julie-cue={session.julieCue}>
            <div className={styles.julieStage} data-mic-state={effectiveMicState}>
              {/* IMPORTANT: Do NOT pass fullBody=true — JulieGardenActor disables WebM video when fullBody is true! */}
              <JulieGardenActor
                phase={playingTeacher ? 'speaking' : mapMicToJulie(effectiveMicState)}
                pointing={stage === 1 || session.julieCue === 'pointing'}
                teachingGesture={playingTeacher ? (stage === 0 && session.order === 1 ? 'welcome' : stage < 3 ? 'pointing' : session.julieCue) : undefined}
                campusChoreography
              />
            </div>
            <div className={styles.julieNameplate}>Miss Julie</div>
          </aside>

          <section className={styles.lessonColumn}>
            <HealthSceneStage
              key={session.id}
              session={session}
              stage={stage}
              demonstrating={playingTeacher}
              locale={locale}
              lastEvaluation={lastEvaluation}
              highlightedCharacterId={highlightedCharacterId}
              onSpeakWord={word => void speakWord(word)}
            />
          </section>
        </div>
      )}

      {!completedAll && <SmartMicDock
        key={session.id}
        micState={effectiveMicState}
        playingTeacher={playingTeacher}
        bargeListening={bargeListening}
        clarificationMode={clarificationMode}
        needsStartTap={needsStartTap}
        stage={stage}
        typingPreferred={typingPreferenceRef.current}
        locale={locale}
        amplitude={amplitude}
        sentenceMode={session.sentenceMode as SentenceMode}
        sentenceTemplate={session.sentenceTemplate}
        demoSentence={session.demoSentence}
        independent={stage === 3 || session.acceptance.independent || session.sentenceMode === 'independent' || session.sentenceMode === 'assessment'}
        hintLevel={hintLevel}
        hints={session.hints}
        partialTranscript={partialTranscript}
        finalTranscript={finalTranscript}
        muted={muted}
        canManualFinish={canManualFinish}
        onMicClick={() => {
          if (muted) return
          typingPreferenceRef.current = false
          if (canManualFinish) {
            resources.current.manualStopFn?.()
          } else if (pendingAckRef.current && !busyRef.current) {
            resources.current.abort = new AbortController()
            busyRef.current = true
            void handleTurnResult(pendingAckRef.current, resources.current.generation)
          } else if (!busyRef.current && !pendingAckRef.current) {
            if (resources.current.ticket && (resources.current.teacherContext || clarifyOnly.current)) {
              resources.current.abort = new AbortController()
              setRunning(true)
              void beginListening(resources.current.generation)
              return
            }
            void startSessionTurn()
          }
        }}
        onToggleMute={() => {
          if (!muted) {
            cleanup()
            setMuted(true)
            setRunning(false)
            setMicState('paused')
          } else {
            setMuted(false)
            setMicState('paused')
          }
        }}
        canType={!pendingAckRef.current && !!resources.current.ticket && (canManualFinish || !busyRef.current)}
        onOpenTyping={() => {
          typingPreferenceRef.current = true
          cleanup()
          resources.current.abort = new AbortController()
          setRunning(false)
          setMicState('paused')
        }}
        onAccessibleSubmit={text => void handleAccessibleSubmit(text)}
      />}
    </main>
  )
}
