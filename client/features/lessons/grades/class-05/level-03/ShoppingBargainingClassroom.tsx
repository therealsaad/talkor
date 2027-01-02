'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import {
  ArrowLeft,
  Award,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Sparkles,
  Volume2,
} from 'lucide-react'
import data from '../../../../../../backend/src/curriculum/spoken-v2/shopping-and-bargaining.json'
import { apiClient, getStoredToken } from '@/lib/api-client'
import { requestKGMicrophone } from '@/lib/kg-microphone'
import { supportedVoiceMime, monitorMicrophoneLoss } from '@/lib/voice-turn-safety'
import { watchVoiceActivity } from '@/lib/voice-activity'
import { JulieGardenActor } from '../../../JulieGardenActor'
import { useClassroomDisplay } from '../../../use-classroom-display'
import type { StoryVoicePhase } from '../../../use-story-voice'
import { SmartMicDock, type Class5MicState, type SentenceMode } from '../level-01/SmartMicDock'
import { ShoppingSceneStage } from './ShoppingSceneStage'
import styles from './shopping-bargaining.module.css'

type Locale = 'en' | 'hi' | 'mr'
type TurnProfile = 'short-sentence' | 'conversational' | 'multi-sentence' | 'assessment'

type ListeningBudget = { silenceAfterSpeechMs: number; noSpeechTimeoutMs: number; maxDurationMs: number }
type PromptResponse = {
  audioBase64: string
  contentType: string
  provider: string
  text: string
  ticket: string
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
  evaluation?: EvaluationSummary
  teacherContext?: string
  ackTicket?: string
  stagePermit?: string
  failedAttempts?: number
}

const BUDGET_FALLBACK: Record<TurnProfile, ListeningBudget> = {
  'short-sentence': { silenceAfterSpeechMs: 1800, noSpeechTimeoutMs: 9000, maxDurationMs: 12000 },
  conversational: { silenceAfterSpeechMs: 2400, noSpeechTimeoutMs: 10000, maxDurationMs: 12000 },
  'multi-sentence': { silenceAfterSpeechMs: 3200, noSpeechTimeoutMs: 11000, maxDurationMs: 12000 },
  assessment: { silenceAfterSpeechMs: 3600, noSpeechTimeoutMs: 12000, maxDurationMs: 12000 },
}

const WEEK_LABELS = ['Week 1 · Learn', 'Week 2 · Use', 'Week 3 · Perform', 'Week 4 · Review']

// Maps every session environment to verified generated 3D WebP files on disk (quota-blocked scenes reuse matching market scenes cleanly).
const SCENE_IMAGE_MAP: Record<string, { label: string; landscape: string; portrait: string }> = {
  'grand-marketplace': { label: 'Grand Marketplace', landscape: '/lessons/class-05/level-03/bg-grand-marketplace-landscape.webp', portrait: '/lessons/class-05/level-03/bg-grand-marketplace-portrait.webp' },
  'fruit-market': { label: 'Outdoor Fruit Market', landscape: '/lessons/class-05/level-03/bg-fruit-market-landscape.webp', portrait: '/lessons/class-05/level-03/bg-fruit-market-portrait.webp' },
  'vegetable-shop': { label: 'Vegetable Shop', landscape: '/lessons/class-05/level-03/bg-vegetable-shop-landscape.webp', portrait: '/lessons/class-05/level-03/bg-vegetable-shop-portrait.webp' },
  'clothing-showroom': { label: 'Clothing Showroom', landscape: '/lessons/class-05/level-03/bg-clothing-showroom-landscape.webp', portrait: '/lessons/class-05/level-03/bg-clothing-showroom-portrait.webp' },
  'footwear-store': { label: 'Footwear Store', landscape: '/lessons/class-05/level-03/bg-footwear-store-landscape.webp', portrait: '/lessons/class-05/level-03/bg-footwear-store-portrait.webp' },
  'billing-counter': { label: 'Billing Counter', landscape: '/lessons/class-05/level-03/bg-billing-counter-landscape.webp', portrait: '/lessons/class-05/level-03/bg-billing-counter-portrait.webp' },
  'stationery-shop': { label: 'Stationery Shop', landscape: '/lessons/class-05/level-03/bg-clothing-showroom-landscape.webp', portrait: '/lessons/class-05/level-03/bg-clothing-showroom-portrait.webp' },
  'supermarket': { label: 'Supermarket', landscape: '/lessons/class-05/level-03/bg-billing-counter-landscape.webp', portrait: '/lessons/class-05/level-03/bg-billing-counter-portrait.webp' },
  'toy-shop': { label: 'Toy Shop', landscape: '/lessons/class-05/level-03/bg-footwear-store-landscape.webp', portrait: '/lessons/class-05/level-03/bg-footwear-store-portrait.webp' },
  'shopping-mall': { label: 'Shopping Mall', landscape: '/lessons/class-05/level-03/bg-billing-counter-landscape.webp', portrait: '/lessons/class-05/level-03/bg-billing-counter-portrait.webp' },
  'pronunciation-studio': { label: 'Pronunciation Studio', landscape: '/lessons/class-05/level-03/bg-clothing-showroom-landscape.webp', portrait: '/lessons/class-05/level-03/bg-clothing-showroom-portrait.webp' },
  'celebration-stage': { label: 'Celebration Stage', landscape: '/lessons/class-05/level-03/bg-grand-marketplace-landscape.webp', portrait: '/lessons/class-05/level-03/bg-grand-marketplace-portrait.webp' },
}

function mapMicToJulie(mic: Class5MicState): StoryVoicePhase {
  switch (mic) {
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

export function ShoppingBargainingClassroom({
  audience = 'staff',
  initialCursor = 0,
  runMode = 'learning',
  onCompletedAll,
}: {
  audience?: 'staff' | 'student'
  initialCursor?: number
  runMode?: 'learning' | 'replay'
  onCompletedAll?: () => void
}) {
  const apiBase = audience === 'student'
    ? '/spoken-v2-student/shopping-and-bargaining'
    : '/spoken-v2-staff-voice/shopping-and-bargaining'
  const display = useClassroomDisplay(true)
  const clampedStart = Math.max(0, Math.min(data.sessions.length - 1, initialCursor))
  const [sessionIndex, setSessionIndex] = useState(clampedStart)
  const [turnIndex, setTurnIndex] = useState(0)
  const [locale, setLocale] = useState<Locale>('en')
  const [micState, setMicState] = useState<Class5MicState>('paused')
  const [running, setRunning] = useState(false)
  const [muted, setMuted] = useState(false)
  const [playingTeacher, setPlayingTeacher] = useState(false)
  const [typingPreferred, setTypingPreferred] = useState(false)
  const typingRef = useRef(false)
  const stagePermitRef = useRef<string | null>(null)
  const silenceRetries = useRef(0)
  const [amplitude, setAmplitude] = useState(0)
  const [partialTranscript, setPartialTranscript] = useState('')
  const [finalTranscript, setFinalTranscript] = useState('')
  const [feedbackMessage, setFeedbackMessage] = useState('')
  const [teacherLine, setTeacherLine] = useState(data.sessions[clampedStart].interactions[0]?.prompt || data.sessions[clampedStart].teacherPrompt.en)
  const [hintLevel, setHintLevel] = useState(0)
  const [lastEvaluation, setLastEvaluation] = useState<EvaluationSummary | null>(null)
  const [serviceNotice, setServiceNotice] = useState<string | null>(null)
  const [completedAll, setCompletedAll] = useState(initialCursor >= data.sessions.length)
  const [completedIds, setCompletedIds] = useState<string[]>(data.sessions.slice(0, clampedStart).map(s => s.id))
  const [needsStartTap, setNeedsStartTap] = useState(false)

  const session = data.sessions[sessionIndex]
  const interaction = session.interactions[turnIndex] ?? session.interactions[0]
  const sceneMeta = SCENE_IMAGE_MAP[session.scene] ?? SCENE_IMAGE_MAP['grand-marketplace']
  const autoStartedRef = useRef<string | null>(null)
  const beginListeningRef = useRef<((gen: number) => Promise<void>) | null>(null)

  const resources = useRef<{
    generation: number
    abort: AbortController | null
    audio: HTMLAudioElement | null
    audioUrl: string | null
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
    generation: 0, abort: null, audio: null, audioUrl: null, stream: null, recorder: null,
    watchStop: null, micLossStop: null, maxTimer: null, advanceTimer: null, manualStopFn: null,
    ticket: null, teacherContext: null, listeningBudget: BUDGET_FALLBACK['short-sentence'],
  })

  const cleanup = useCallback(() => {
    const r = resources.current
    r.generation += 1
    r.abort?.abort(); r.abort = null
    r.watchStop?.(); r.watchStop = null
    r.micLossStop?.(); r.micLossStop = null
    r.manualStopFn = null
    if (r.maxTimer !== null) window.clearTimeout(r.maxTimer); r.maxTimer = null
    if (r.advanceTimer !== null) window.clearTimeout(r.advanceTimer); r.advanceTimer = null
    if (r.recorder) {
      r.recorder.ondataavailable = null; r.recorder.onstop = null; r.recorder.onerror = null
      if (r.recorder.state !== 'inactive') { try { r.recorder.stop() } catch { /* ignore */ } }
      r.recorder = null
    }
    if (r.stream) { r.stream.getTracks().forEach(t => t.stop()); r.stream = null }
    if (r.audio) { r.audio.pause(); r.audio.onended = null; r.audio.onerror = null; r.audio.removeAttribute('src') }
    if (r.audioUrl) { URL.revokeObjectURL(r.audioUrl); r.audioUrl = null }
    setAmplitude(0)
    setPlayingTeacher(false)
  }, [])

  useEffect(() => {
    setTeacherLine(interaction?.prompt || session.teacherPrompt[locale])
    setPartialTranscript('')
    setFinalTranscript('')
    setFeedbackMessage('')
    setHintLevel(0)
    setServiceNotice(null)
    resources.current.ticket = null
    resources.current.teacherContext = null
    resources.current.listeningBudget = BUDGET_FALLBACK[session.turnProfile as TurnProfile]
  }, [session, interaction, locale])

  useEffect(() => {
    const onHidden = () => {
      if (document.hidden) { cleanup(); setRunning(false); setMicState('paused') }
    }
    document.addEventListener('visibilitychange', onHidden)
    window.addEventListener('pagehide', cleanup)
    return () => { document.removeEventListener('visibilitychange', onHidden); window.removeEventListener('pagehide', cleanup); cleanup() }
  }, [cleanup])

  const playBase64Audio = useCallback(async (base64: string, contentType: string, gen: number) => {
    if (!base64 || resources.current.generation !== gen) throw new Error('Teacher audio unavailable')
    const signal = resources.current.abort?.signal
    if (signal?.aborted) throw new Error('Playback cancelled')
    const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0))
    const url = URL.createObjectURL(new Blob([bytes], { type: contentType || 'audio/mpeg' }))
    const audio = new Audio(url)
    resources.current.audio = audio
    if (resources.current.audioUrl) URL.revokeObjectURL(resources.current.audioUrl)
    resources.current.audioUrl = url
    setPlayingTeacher(true)
    try {
      await new Promise<void>((resolve, reject) => {
        const cancelled = () => done(new Error('Playback cancelled'))
        const timer = window.setTimeout(() => done(new Error('Playback timed out')), 90000)
        const done = (err?: Error) => {
          window.clearTimeout(timer)
          signal?.removeEventListener('abort', cancelled)
          audio.onended = null; audio.onerror = null
          if (err) { audio.pause(); reject(err) } else resolve()
        }
        signal?.addEventListener('abort', cancelled, { once: true })
        audio.onended = () => done()
        audio.onerror = () => done(new Error('Audio playback failed'))
        void audio.play().catch(err => done(err instanceof Error ? err : new Error('Playback blocked')))
      })
    } finally {
      if (resources.current.generation === gen) setPlayingTeacher(false)
    }
  }, [])

  const speakWord = useCallback(async (word: string) => {
    // A word tap never interrupts recording or an active teacher turn.
    if (running || playingTeacher || session.acceptance.independent || !getStoredToken()) return
    cleanup()
    const gen = resources.current.generation
    const abort = new AbortController()
    resources.current.abort = abort
    try {
      const audio = await apiClient<{audioBase64: string; contentType: string}>(`${apiBase}/word`, {
        method: 'POST', body: JSON.stringify({ sessionId: session.id, word, mode: runMode }), signal: abort.signal,
      })
      await playBase64Audio(audio.audioBase64, audio.contentType, gen)
    } catch { if (!abort.signal.aborted) setServiceNotice('Reviewed word audio is unavailable.') }
  }, [apiBase, cleanup, playBase64Audio, playingTeacher, runMode, running, session])

  const handleTurnResult = useCallback(async (res: TurnResponse, gen: number) => {
    if (resources.current.generation !== gen) return
    setPartialTranscript('')
    setFinalTranscript(res.transcript || '')
    setFeedbackMessage(res.message || '')
    setTeacherLine(res.message || interaction?.prompt || session.teacherPrompt[locale])
    if (res.evaluation) setLastEvaluation(res.evaluation)
    resources.current.teacherContext = res.teacherContext ?? null

    const hasNextInteraction = turnIndex + 1 < session.interactions.length
    setMicState(res.advance ? 'accepted' : 'retry')
    if (!res.advance) setHintLevel(prev => Math.min(3, res.failedAttempts ?? prev + 1))
    try {
      await playBase64Audio(res.audioBase64 || '', res.contentType || 'audio/mpeg', gen)
      if (resources.current.generation !== gen) return
      if (res.advance && hasNextInteraction && !res.stagePermit) throw new Error('Missing signed next-turn permit')
      if (res.advance && !hasNextInteraction && audience === 'student') {
        if (!res.ackTicket) throw new Error('Missing signed progress receipt')
        await apiClient(`${apiBase}/ack`, { method: 'POST', body: JSON.stringify({ sessionId: session.id, ticket: res.ackTicket, mode: runMode }), signal: resources.current.abort?.signal })
      }
    } catch {
      if (resources.current.generation === gen) {
        setMicState('error'); setRunning(false)
        setServiceNotice('Feedback or progress could not be confirmed. Resume from the saved classroom.')
      }
      return
    }
    if (resources.current.generation !== gen) return
    if (res.advance && !hasNextInteraction) setCompletedIds(prev => prev.includes(session.id) ? prev : [...prev, session.id])
    if (res.advance) stagePermitRef.current = res.stagePermit ?? null
    silenceRetries.current = 0

    if (res.advance) {
      resources.current.advanceTimer = window.setTimeout(() => {
        if (resources.current.generation !== gen) return
        autoStartedRef.current = null
        if (hasNextInteraction) {
          setTurnIndex(i => i + 1)
          setMicState('teaching')
          setRunning(true)
        } else if (sessionIndex + 1 < data.sessions.length) {
          setSessionIndex(idx => idx + 1)
          setTurnIndex(0)
          setLastEvaluation(null)
          setMicState('teaching')
          setRunning(true)
        } else {
          setCompletedAll(true)
          setRunning(false)
          setMicState('accepted')
          onCompletedAll?.()
        }
      }, 1150)
    } else if (res.retry && !muted && !typingRef.current) {
      resources.current.advanceTimer = window.setTimeout(() => {
        if (resources.current.generation !== gen) return
        void beginListeningRef.current?.(gen)
      }, 650)
    }
  }, [apiBase, audience, interaction, locale, muted, onCompletedAll, playBase64Audio, runMode, session, sessionIndex, turnIndex])

  const beginListening = useCallback(async (gen: number) => {
    if (resources.current.generation !== gen || muted || typingRef.current || !getStoredToken()) {
      setMicState('paused'); return
    }
    const abort = resources.current.abort ?? new AbortController()
    resources.current.abort = abort
    let stream: MediaStream
    try { stream = await requestKGMicrophone(abort.signal) } catch {
      if (resources.current.generation === gen) {
        setMicState('error')
        setServiceNotice('Microphone permission is needed for speaking. You can also use Type for accessibility.')
      }
      return
    }
    if (resources.current.generation !== gen) { stream.getTracks().forEach(t => t.stop()); return }

    resources.current.stream = stream
    const mime = supportedVoiceMime(t => MediaRecorder.isTypeSupported(t))
    const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream)
    resources.current.recorder = recorder
    const chunks: Blob[] = []
    const startedAt = performance.now()
    let heard = false
    let stopping = false
    const budget = resources.current.listeningBudget

    const stopCapture = () => {
      if (stopping || resources.current.generation !== gen) return
      stopping = true
      resources.current.watchStop?.(); resources.current.watchStop = null
      resources.current.micLossStop?.(); resources.current.micLossStop = null
      resources.current.manualStopFn = null
      if (resources.current.maxTimer !== null) window.clearTimeout(resources.current.maxTimer); resources.current.maxTimer = null
      if (recorder.state !== 'inactive') recorder.stop()
      stream.getTracks().forEach(t => t.stop()); resources.current.stream = null
      setAmplitude(0)
    }
    resources.current.manualStopFn = stopCapture

    recorder.ondataavailable = e => { if (e.data.size && resources.current.generation === gen) chunks.push(e.data) }
    recorder.onerror = () => { if (resources.current.generation === gen) setMicState('error') }
    resources.current.micLossStop = monitorMicrophoneLoss(stream, () => {
      if (resources.current.generation === gen) { stopCapture(); setMicState('error'); setServiceNotice('Microphone disconnected.') }
    })
    recorder.onstop = () => {
      if (resources.current.generation !== gen) return
      resources.current.recorder = null
      const durationMs = Math.round(performance.now() - startedAt)
      if (!heard || durationMs < 250 || !chunks.length || !resources.current.ticket) {
        setMicState('retry'); setFeedbackMessage('I did not hear speech clearly.'); setPartialTranscript('')
        if (!muted && !typingRef.current && !document.hidden && silenceRetries.current++ < 2) {
          resources.current.advanceTimer = window.setTimeout(() => void beginListeningRef.current?.(gen), 500)
        } else { setRunning(false); setServiceNotice('No clear speech after retries. Tap the mic or type your answer.') }
        return
      }
      const form = new FormData()
      form.append('audio', new Blob(chunks, { type: recorder.mimeType || chunks[0].type }), 'class5-l3-speech')
      form.append('durationMs', String(Math.min(durationMs, budget.maxDurationMs)))
      form.append('sessionId', session.id)
      if (interaction?.id) form.append('interactionId', interaction.id)
      form.append('locale', locale)
      form.append('mode', runMode)
      form.append('ticket', resources.current.ticket)
      if (resources.current.teacherContext) form.append('teacherContext', resources.current.teacherContext)

      setMicState('thinking'); setPartialTranscript('')
      void apiClient<TurnResponse>(`${apiBase}/turn`, { method: 'POST', body: form, signal: abort.signal })
        .then(reply => handleTurnResult(reply, gen))
        .catch(() => { if (resources.current.generation === gen) { setMicState('error'); setServiceNotice('Voice service unavailable right now.') } })
    }

    recorder.start(150); setMicState('listening'); setPartialTranscript('')
    resources.current.watchStop = watchVoiceActivity(stream, () => stopCapture(), {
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
        const n = Math.min(1, rms * 8.5)
        setAmplitude(n)
        if (n > 0.16) setMicState('detecting')
      },
      onSpeech: () => { heard = true; if (resources.current.generation === gen) setMicState('detecting') },
    })
    resources.current.maxTimer = window.setTimeout(stopCapture, budget.maxDurationMs)
  }, [apiBase, handleTurnResult, interaction, locale, muted, runMode, session.id])

  useEffect(() => { beginListeningRef.current = beginListening }, [beginListening])

  const startSessionTurn = useCallback(async () => {
    cleanup(); setServiceNotice(null); setRunning(true)
    const gen = resources.current.generation
    const abort = new AbortController()
    resources.current.abort = abort
    if (!getStoredToken()) {
      setServiceNotice('Preview mode: sign in with voice service enabled for live Sarvam STT and Azure TTS.')
      setMicState('paused'); setRunning(false); return
    }
    setMicState('teaching')
    try {
      const prompt = await apiClient<PromptResponse>(`${apiBase}/prompt`, {
        method: 'POST',
        body: JSON.stringify({ sessionId: session.id, interactionId: interaction?.id, locale, hintLevel, mode: runMode, stagePermit: stagePermitRef.current ?? undefined }),
        signal: abort.signal,
      })
      if (resources.current.generation !== gen) return
      resources.current.ticket = prompt.ticket
      resources.current.listeningBudget = prompt.listeningBudget || BUDGET_FALLBACK[session.turnProfile as TurnProfile]
      setTeacherLine(prompt.text)
      try { await playBase64Audio(prompt.audioBase64, prompt.contentType, gen) } catch {
        if (resources.current.generation === gen) { setNeedsStartTap(true); setRunning(false); setMicState('paused'); setServiceNotice('Teacher audio must play before answering. Tap Start Class to retry.') }
        return
      }
      if (resources.current.generation !== gen) return
      if (prompt.listenAfter && !muted && !typingRef.current) await beginListening(gen)
      else setMicState('paused')
    } catch {
      if (resources.current.generation !== gen) return
      setMicState('error'); setRunning(false)
      setServiceNotice('Shopping and Bargaining voice API is offline or unavailable for this account.')
    }
  }, [apiBase, beginListening, cleanup, hintLevel, interaction, locale, muted, playBase64Audio, runMode, session.id, session.turnProfile])

  useEffect(() => {
    if (completedAll || muted || !getStoredToken()) return
    const key = `${session.id}:${interaction?.id}:${locale}`
    if (autoStartedRef.current === key) return
    autoStartedRef.current = key
    const timer = window.setTimeout(() => { if (!document.hidden) void startSessionTurn() }, 350)
    return () => window.clearTimeout(timer)
  }, [completedAll, interaction, locale, muted, session.id, startSessionTurn])

  const handleAccessibleSubmit = useCallback(async (text: string) => {
    setFinalTranscript(text); setPartialTranscript('')
    if (!getStoredToken() || !resources.current.ticket) {
      setFeedbackMessage('Local preview only: sign in with backend enabled for Qwen/rubric evaluation.')
      setMicState('retry'); return
    }
    const gen = resources.current.generation
    setMicState('thinking')
    try {
      const reply = await apiClient<TurnResponse>(`${apiBase}/accessible-turn`, {
        method: 'POST',
        body: JSON.stringify({
          sessionId: session.id, interactionId: interaction?.id, locale, transcript: text,
          ticket: resources.current.ticket, teacherContext: resources.current.teacherContext ?? undefined,
          mode: runMode, inputMode: 'text-accessible',
        }),
      })
      await handleTurnResult(reply, gen)
    } catch { setMicState('error'); setServiceNotice('Could not evaluate typed answer.') }
  }, [apiBase, handleTurnResult, interaction, locale, runMode, session.id])

  const highlightedCharacterId = (() => {
    const lower = teacherLine.toLowerCase()
    for (const cid of session.characters) {
      if (lower.includes(cid.split('-').pop() || cid)) return cid
    }
    return null
  })()

  const progressPercent = Math.round(((sessionIndex + 1) / data.sessions.length) * 100)
  const canManualFinish = micState === 'detecting' || micState === 'listening'

  return (
    <main ref={display.root} className={styles.room} data-lesson-id="spoken-v2-g05-l03" data-audience={audience} lang={locale}>
      <div className={styles.backdropLayer} aria-hidden="true">
        <Image src={sceneMeta.landscape} alt="" fill sizes="100vw" unoptimized priority className={`${styles.backdropImg} ${styles.backdropLandscape}`} />
        <Image src={sceneMeta.portrait} alt="" fill sizes="100vw" unoptimized priority className={`${styles.backdropImg} ${styles.backdropPortrait}`} />
        <div className={styles.backdropTint} />
      </div>

      <header className={styles.hud}>
        <div className={styles.hudLeft}>
          <Link href={audience === 'student' ? '/student/levels' : '/school/curriculum-map?curriculum=spoken-v2'} className={styles.iconBtn} aria-label="Back to journey map">
            <ArrowLeft size={18} /><span>Map</span>
          </Link>
          <div className={styles.brandBlock}>
            <span className={styles.eyebrow}>Class 5 · Level 3 · CEFR A2</span>
            <h1 className={styles.title}>Shopping and Bargaining</h1>
          </div>
        </div>

        <div className={styles.hudCenter}>
          <span className={styles.weekBadge}>{WEEK_LABELS[session.week - 1]}</span>
          <span className={styles.progressPill}>
            <span>{sessionIndex + 1} / {data.sessions.length}</span>
            <span className={styles.progressTrack} aria-hidden="true"><span className={styles.progressFill} style={{ width: `${progressPercent}%` }} /></span>
          </span>
        </div>

        <div className={styles.hudRight}>
          {audience === 'staff' && (
            <select aria-label="Jump to session" className={styles.sessionPicker} value={sessionIndex} onChange={e => {
              cleanup(); stagePermitRef.current = null; setRunning(false); setCompletedAll(false); setTurnIndex(0); setMicState('paused'); setSessionIndex(Number(e.target.value))
            }}>
              {data.sessions.map((s, i) => <option key={s.id} value={i}>{s.order}. {s.title}</option>)}
            </select>
          )}
          <div className={styles.localeToggle} role="group" aria-label="Language help">
            {(['en', 'hi', 'mr'] as Locale[]).map(code => (
              <button key={code} type="button" data-active={locale === code} onClick={() => { if (locale !== code) { cleanup(); stagePermitRef.current = null; setTurnIndex(0); autoStartedRef.current = null; setLocale(code) } }}>{code.toUpperCase()}</button>
            ))}
          </div>

          <button type="button" className={styles.iconBtn} onClick={() => { if (running) { cleanup(); setRunning(false); setMicState('paused') } else void startSessionTurn() }} aria-label={running ? 'Pause lesson' : 'Start lesson'}>
            {running ? <Pause size={18} /> : <Play size={18} />}
          </button>
          <button type="button" className={styles.iconBtn} onClick={() => void display.rotate()} aria-label="Rotate screen"><RotateCw size={18} /></button>
          <button type="button" className={styles.iconBtn} onClick={() => void display.toggle()} aria-label={display.fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}>
            {display.fullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
          </button>
        </div>
      </header>

      {display.rotationHint && (
        <div className={styles.rotationBanner} role="status"><span>{display.rotationHint}</span><button type="button" onClick={display.clearRotationHint}>OK</button></div>
      )}

      {completedAll ? (
        <section className={styles.mainStage} style={{ gridTemplateColumns: '1fr', justifyItems: 'center', padding: '40px 20px' }}>
          <div className={styles.speechBubble} style={{ maxWidth: 680, textAlign: 'center' }}>
            <Award size={44} color="#f97316" style={{ margin: '0 auto 10px' }} aria-hidden="true" />
            <h2 style={{ margin: '0 0 8px', fontSize: '1.8rem' }}>Bazaar Square Complete!</h2>
            <p style={{ margin: '0 0 14px', color: '#334155', fontWeight: 600 }}>
              Sessions completed: {completedIds.length} / {data.sessions.length}. Pronunciation remains marked <strong>unverified</strong> until acoustic scoring or educator review.
            </p>
            <button type="button" className={styles.startBtn} onClick={() => { if (audience === 'student') { window.location.assign('/student/shopping-and-bargaining?mode=replay'); return } stagePermitRef.current = null; setCompletedAll(false); setSessionIndex(0); setTurnIndex(0); setMicState('paused') }}>
              <RotateCcw size={18} /><span>Replay Level 3</span>
            </button>
          </div>
        </section>
      ) : (
        <div className={styles.mainStage}>
          <aside className={styles.julieColumn}>
            <div className={styles.julieStage} data-mic-state={micState}>
              {/* Never pass fullBody=true — JulieGardenActor disables WebM videos when fullBody is true! */}
              <JulieGardenActor phase={mapMicToJulie(micState)} pointing={session.julieCue === 'pointing'} teachingGesture={session.julieCue} />
            </div>
            <div className={styles.julieNameplate}><Sparkles size={14} style={{ display: 'inline', marginRight: 5 }} aria-hidden="true" />Miss Julie</div>
            {needsStartTap && (
              <button type="button" className={styles.startBtn} onClick={() => { setNeedsStartTap(false); void startSessionTurn() }}>
                <Play size={16} /><span>Start Class</span>
              </button>
            )}
          </aside>

          <section className={styles.lessonColumn}>
            <div className={styles.speechBubble}>
              <div className={styles.speechHeader}>
                <span className={styles.speechSpeaker}>{interaction?.speaker || 'Miss Julie'} · {session.title}</span>
                <span className={styles.speechScene}>{sceneMeta.label}</span>
              </div>
              <p className={styles.speechQuestion}>{teacherLine}</p>
              <div className={styles.turnSteps} aria-label="Session interaction progress">
                {session.interactions.map((step, i) => (
                  <span key={step.id} className={styles.turnDot} data-state={i < turnIndex ? 'done' : i === turnIndex ? 'active' : 'pending'}>
                    Turn {i + 1} · {step.stage}
                  </span>
                ))}
              </div>
              <div className={styles.grammarHintRow}>
                <span className={styles.grammarPill}>Grammar: {session.grammarTarget}</span>
                <span className={styles.grammarPill}>Sound: {session.pronunciationFocus}</span>
                <span className={styles.safetyPill}>Fictional play-coin exercise only</span>
              </div>
            </div>

            {serviceNotice && (
              <div className={styles.offlineNotice} role="status"><Volume2 size={14} aria-hidden="true" /><span>{serviceNotice}</span></div>
            )}

            <ShoppingSceneStage session={session} locale={locale} lastEvaluation={lastEvaluation} highlightedCharacterId={highlightedCharacterId} onSpeakWord={word => void speakWord(word)} />
          </section>
        </div>
      )}

      {!completedAll && <SmartMicDock
        micState={micState}
        locale={locale}
        amplitude={amplitude}
        sentenceMode={session.sentenceMode as SentenceMode}
        sentenceTemplate={interaction?.template || session.sentenceTemplate}
        demoSentence={session.demoSentence}
        hintLevel={hintLevel}
        hints={session.hints}
        partialTranscript={partialTranscript}
        finalTranscript={finalTranscript}
        muted={muted}
        canManualFinish={canManualFinish}
        playingTeacher={playingTeacher}
        needsStartTap={needsStartTap}
        stage={turnIndex}
        typingPreferred={typingPreferred}
        canType={Boolean(resources.current.ticket && getStoredToken() && !playingTeacher && micState !== 'thinking' && micState !== 'accepted' && !needsStartTap)}
        independent={session.acceptance.independent}
        onOpenTyping={() => {
          typingRef.current = true; setTypingPreferred(true)
          const r = resources.current
          if (r.recorder) { r.recorder.onstop = null; r.manualStopFn?.() }
          setMicState('paused')
        }}
        onMicClick={() => {
          typingRef.current = false; setTypingPreferred(false)
          if (playingTeacher || micState === 'thinking') return
          if (canManualFinish) resources.current.manualStopFn?.()
          else if (resources.current.ticket && !needsStartTap && micState === 'paused' && !muted) void beginListening(resources.current.generation)
          else void startSessionTurn()
        }}
        onToggleMute={() => {
          const next = !muted
          if (next && canManualFinish) {
            if (resources.current.recorder) resources.current.recorder.onstop = null
            resources.current.manualStopFn?.(); setMicState('paused')
          }
          setMuted(next)
        }}
        onAccessibleSubmit={text => void handleAccessibleSubmit(text)}
      />}
    </main>
  )
}
