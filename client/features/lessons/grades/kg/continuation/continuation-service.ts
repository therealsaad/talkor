import { apiClient, apiClientBlob, getStoredToken } from '@/lib/api-client'
import type { KGRewardCollection } from '@/services/kg-rewards-service'
import { lessonTurnTelemetry, setTelemetrySession } from '@/lib/lesson-turn-telemetry'
export type KGContinuationLevel = 3 | 4 | 5
type KGApiLevel = KGContinuationLevel | 6
type KGLevel6Vowel = 'A' | 'E' | 'I' | 'O' | 'U'

// Telemetry compares logins through a fingerprint so a new student never inherits the last student's timings.
setTelemetrySession(() => getStoredToken())
export interface KGContinuationState {
  level: KGContinuationLevel
  title: string
  currentIndex: number
  totalActivities: number
  completed: boolean
  completedAt: string | null
  activity: { letter: string; mode: 'speak' } | null
  pendingFeedback: {
    submissionId: string; letter: string; outcome: 'correct' | 'incorrect' | 'unclear'; feedbackText: string
  } | null
  reward?: KGRewardCollection
}
export interface KGContinuationOverview {
  nextLevel: KGApiLevel | null
  levels: Array<{ level: KGApiLevel; title: string; status: 'CURRENT' | 'COMPLETED' | 'LOCKED'; currentIndex: number; totalActivities: number }>
  unavailableLevels: number[]
}
export interface KGContinuationAttemptResponse {
  outcome: 'correct' | 'incorrect' | 'unclear'
  submissionId: string
  feedbackText: string
  state: KGContinuationState
}
export interface KGLevel6State extends Omit<KGContinuationState, 'level'> {
  level: 6
  activity: { letter: KGLevel6Vowel; mode: 'speak' } | null
  pendingFeedback: {
    submissionId: string; letter: KGLevel6Vowel; outcome: 'correct' | 'incorrect' | 'unclear'; feedbackText: string
  } | null
}
export interface KGLevel6AttemptResponse extends Omit<KGContinuationAttemptResponse, 'state'> {
  state: KGLevel6State
}
export interface KGLevel6Intro {
  playbackId: string
  introAlreadyCompleted?: boolean
  videoUrl?: string
}
export interface KGLevel6PreviewAttemptResponse {
  outcome: 'correct' | 'incorrect' | 'unclear'
  feedbackText: string
}
const url = (level: KGApiLevel) => '/kg-continuation/' + level
let ticket: string | null = null
let owner: string | null = null
let ticketLevel: KGApiLevel | null = null
let pending: Promise<KGLevel6Intro> | null = null
let pendingOwner: string | null = null
let pendingLevel: KGApiLevel | null = null
const receipts = new Map<string, string>()
function headers(level: KGApiLevel): Record<string, string> {
  const token = getStoredToken()
  if (!token || token !== owner || level !== ticketLevel || !ticket) {
    throw Error('The introduction must be watched again for your own login')
  }
  return { 'X-KG-Continuation-Intro': ticket }
}
function key(level: KGApiLevel, id: string) { return level + ':' + id }
function resetTicket() { ticket = null; owner = null; ticketLevel = null; receipts.clear() }
function playBlob(blob: Blob, audio: HTMLAudioElement, signal?: AbortSignal, onPlaying?: () => void): Promise<void> {
  signal?.throwIfAborted()
  const objectUrl = URL.createObjectURL(blob)
  audio.pause()
  audio.src = objectUrl
  audio.currentTime = 0
  return new Promise((resolve, reject) => {
    const clean = () => {
      window.clearTimeout(timeout)
      audio.onended = null
      audio.onerror = null
      audio.onplaying = null
      signal?.removeEventListener('abort', abort)
      URL.revokeObjectURL(objectUrl)
    }
    const fail = (cause: unknown) => { clean(); audio.pause(); reject(cause) }
    const abort = () => fail(signal?.reason || new DOMException('Session ended', 'AbortError'))
    const timeout = window.setTimeout(() => fail(Error('Audio playback timed out')), 35000)
    audio.onended = () => { clean(); resolve() }
    audio.onerror = () => fail(Error('Miss Julie audio could not play'))
    if (onPlaying) audio.onplaying = () => { audio.onplaying = null; onPlaying() }
    signal?.addEventListener('abort', abort, { once: true })
    void audio.play().catch(fail)
  })
}
async function beginIntroFor(level: KGApiLevel): Promise<KGLevel6Intro> {
  const token = getStoredToken()
  if (!token) throw Error('Sign in to watch Miss Julie')
  if (pending && pendingOwner === token && pendingLevel === level) return pending
  resetTicket()
  pendingOwner = token
  pendingLevel = level
  let request: Promise<KGLevel6Intro>
  request = apiClient<KGLevel6Intro>(url(level) + '/intro/start', { method: 'POST' })
    .then((result) => {
      if (pending === request && pendingOwner === token && pendingLevel === level && getStoredToken() === token) {
        ticket = result.playbackId
        owner = token
        ticketLevel = level
      }
      return result
    }).finally(() => {
      if (pending === request) { pending = null; pendingOwner = null; pendingLevel = null }
    })
  pending = request
  const result = await request
  headers(level)
  return result
}
async function completeIntroFor(level: KGApiLevel) {
  await apiClient(url(level) + '/intro/complete', {
    method: 'POST', body: JSON.stringify({ playbackId: headers(level)['X-KG-Continuation-Intro'], videoEnded: true }),
  })
}
async function playNarrationFor(level: KGApiLevel, letter: string, audio: HTMLAudioElement, signal?: AbortSignal) {
  const parts = level === 6 ? ['letter-', 'prompt-'] : ['letter-', 'word-', 'prompt-']
  for (const part of parts) {
    const blob = await apiClientBlob(url(level) + '/narration/' + part + letter.toLowerCase(), {
      headers: headers(level), cache: 'no-store', signal,
    })
    await playBlob(blob, audio, signal)
  }
}
async function submitFor<TResponse>(level: KGApiLevel, data: {
  letter: string; submissionId: string; audio?: Blob; durationMs: number; noSpeech: boolean; signal?: AbortSignal
}, preview = false): Promise<TResponse> {
  let audioBase64: string | undefined
  if (data.audio && !data.noSpeech) {
    audioBase64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result).split(',')[1] || '')
      reader.onerror = () => reject(Error('Could not read the microphone recording'))
      reader.readAsDataURL(data.audio!)
    })
  }
  data.signal?.throwIfAborted()
  lessonTurnTelemetry.bind(data.submissionId)
  lessonTurnTelemetry.markFor(data.submissionId, 'requestStart')
  return apiClient<TResponse>(url(level) + (preview ? '/preview/attempt' : '/attempt'), {
    method: 'POST', signal: data.signal, headers: preview ? undefined : headers(level),
    body: JSON.stringify({
      letter: data.letter, submissionId: data.submissionId, audioBase64,
      mimeType: data.audio?.type, durationMs: data.durationMs, noSpeech: data.noSpeech,
    }),
  }).then((result) => { lessonTurnTelemetry.markFor(data.submissionId, 'apiResponse'); return result })
}
async function playFeedbackFor(level: KGApiLevel, id: string, audio: HTMLAudioElement, signal?: AbortSignal) {
  receipts.delete(key(level, id))
  lessonTurnTelemetry.markFor(id, 'audioRequestStart')
  let receipt = ''
  const blob = await apiClientBlob(url(level) + '/attempt/' + encodeURIComponent(id) + '/feedback-audio', {
    headers: headers(level), cache: 'no-store', signal,
  }, (responseHeaders) => { receipt = responseHeaders.get('X-KG-Feedback-Receipt') || '' })
  if (!/^v1\.[0-9]+\.[a-f0-9]{32}\.[a-f0-9]{64}$/.test(receipt)) throw Error('Miss Julie audio receipt missing')
  lessonTurnTelemetry.markFor(id, 'audioDownloaded')
  await playBlob(blob, audio, signal, () => lessonTurnTelemetry.markFor(id, 'audioPlaying'))
  lessonTurnTelemetry.markFor(id, 'audioEnded')
  headers(level)
  receipts.set(key(level, id), receipt)
}
async function acknowledgeFor<TState>(level: KGApiLevel, id: string, signal?: AbortSignal): Promise<TState> {
  const receipt = receipts.get(key(level, id))
  if (!receipt) throw Error('Listen to Miss Julie before continuing')
  const updated = await apiClient<TState>(url(level) + '/attempt/' + encodeURIComponent(id) + '/feedback-played', {
    method: 'POST', headers: headers(level), signal, body: JSON.stringify({ feedbackReceipt: receipt }),
  })
  receipts.delete(key(level, id))
  lessonTurnTelemetry.markFor(id, 'ackDone')
  return updated
}
export const kgContinuationStudentService = {
  overview: () => apiClient<KGContinuationOverview>('/kg-continuation/overview', { cache: 'no-store' }),
  state: (level: KGContinuationLevel) => apiClient<KGContinuationState>(url(level) + '/state', { cache: 'no-store' }),
  async beginIntro(level: KGContinuationLevel) { await beginIntroFor(level) },
  completeIntro: completeIntroFor,
  playNarration: playNarrationFor,
  submit: (level: KGContinuationLevel, data: Parameters<typeof submitFor>[1]) =>
    submitFor<KGContinuationAttemptResponse>(level, data),
  playFeedback: playFeedbackFor,
  acknowledge: (level: KGContinuationLevel, id: string, signal?: AbortSignal) =>
    acknowledgeFor<KGContinuationState>(level, id, signal),
  resetForNewVisit: resetTicket,
}
export const kgLevel6StudentService = {
  state: () => apiClient<KGLevel6State>(url(6) + '/state', { cache: 'no-store' }),
  beginIntro: () => beginIntroFor(6),
  completeIntro: () => completeIntroFor(6),
  playNarration: (letter: KGLevel6Vowel, audio: HTMLAudioElement, signal?: AbortSignal) =>
    playNarrationFor(6, letter, audio, signal),
  submit: (data: {
    letter: KGLevel6Vowel; submissionId: string; audio?: Blob; durationMs: number; noSpeech: boolean; signal?: AbortSignal
  }) => submitFor<KGLevel6AttemptResponse>(6, data),
  playFeedback: (id: string, audio: HTMLAudioElement, signal?: AbortSignal) =>
    playFeedbackFor(6, id, audio, signal),
  acknowledge: (id: string, signal?: AbortSignal) =>
    acknowledgeFor<KGLevel6State>(6, id, signal),
  resetForNewVisit: resetTicket,
}
export const kgLevel6StaffPreviewService = {
  beginIntro: () => apiClient<{ videoUrl: string }>(url(6) + '/preview/intro/start', { cache: 'no-store' }),
  async playNarration(letter: KGLevel6Vowel, audio: HTMLAudioElement, signal?: AbortSignal) {
    for (const part of ['letter-', 'prompt-']) {
      const blob = await apiClientBlob(url(6) + '/preview/narration/' + part + letter.toLowerCase(), {
        cache: 'no-store', signal,
      })
      await playBlob(blob, audio, signal)
    }
  },
  submit(data: {
    letter: KGLevel6Vowel; submissionId: string; audio?: Blob; durationMs: number; noSpeech: boolean; signal?: AbortSignal
  }) {
    return submitFor<KGLevel6PreviewAttemptResponse>(6, data, true)
  },
}
