import { createHash } from 'node:crypto'
import { AzureVoiceProvider } from '../providers/voice/AzureVoiceProvider'
import type { VoiceStreamResult } from '../providers/voice/VoiceProvider'
import type { ValidatedAudioScope } from './validated-audio-handoff'

type Entry = { scope: ValidatedAudioScope; stream: VoiceStreamResult; abort: AbortController; timer: ReturnType<typeof setTimeout> }
const entries = new Map<string, Entry>()
const key = (s: ValidatedAudioScope) => createHash('sha256').update(JSON.stringify(
  [s.studentId, s.schoolId, s.authVisitHash, s.sessionId, s.activityId, s.text, s.language])).digest('hex')

export const progressiveSupportEnabled = () => process.env.TALKORA_PROGRESSIVE_SUPPORT_ENABLED === 'true' &&
  (process.env.AZURE_SPEECH_OUTPUT_FORMAT?.trim() || 'audio-24khz-48kbitrate-mono-mp3') === 'audio-24khz-48kbitrate-mono-mp3'

function drop(id: string) {
  const e = entries.get(id)
  if (!e) return
  entries.delete(id)
  clearTimeout(e.timer)
  e.abort.abort()
  void e.stream.body.cancel().catch(() => undefined)
}

export function prepareProgressiveSupport(scope: ValidatedAudioScope): boolean {
  const id = key(scope)
  if (entries.has(id)) return true
  if (entries.size >= 8) return false
  const abort = new AbortController()
  const stream = new AzureVoiceProvider().openSupportStream(scope.text, scope.language, abort.signal)
  const timer = setTimeout(() => drop(id), 12_000)
  timer.unref?.()
  entries.set(id, { scope, stream, abort, timer })
  return true
}

export function takeProgressiveSupport(scope: ValidatedAudioScope, signal?: AbortSignal): VoiceStreamResult {
  const id = key(scope)
  const entry = entries.get(id)
  if (!entry) return new AzureVoiceProvider().openSupportStream(scope.text, scope.language, signal)
  entries.delete(id)
  clearTimeout(entry.timer)
  const reader = entry.stream.body.getReader()
  const stop = () => { entry.abort.abort(); void reader.cancel().catch(() => undefined) }
  signal?.addEventListener('abort', stop, { once: true })
  if (signal?.aborted) stop()
  const cleanup = () => signal?.removeEventListener('abort', stop)
  return { ...entry.stream, body: new ReadableStream<Uint8Array>({
    async pull(c) {
      try {
        const next = await reader.read()
        if (signal?.aborted) throw new Error('Cancelled')
        if (next.done) { cleanup(); reader.releaseLock(); c.close() }
        else c.enqueue(next.value)
      } catch (error) { cleanup(); try { reader.releaseLock() } catch { /* closed */ } c.error(error) }
    },
    async cancel() { cleanup(); entry.abort.abort(); await reader.cancel().catch(() => undefined); reader.releaseLock() },
  }, { highWaterMark: 0 }) }
}

export function cancelProgressiveSupport(studentId: string, sessionId: string) {
  for (const [id, e] of entries) if (e.scope.studentId === studentId && e.scope.sessionId === sessionId) drop(id)
}
