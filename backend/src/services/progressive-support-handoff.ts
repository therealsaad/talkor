import { createHash } from 'node:crypto'
import { AzureVoiceProvider } from '../providers/voice/AzureVoiceProvider'
import type { VoiceStreamResult } from '../providers/voice/VoiceProvider'
import type { ValidatedAudioScope } from './validated-audio-handoff'

type Entry = { scope: ValidatedAudioScope; stream: VoiceStreamResult; abort: AbortController; timer: ReturnType<typeof setTimeout> }
const entries = new Map<string, Entry>()
const active = new Map<string, { scope: ValidatedAudioScope; stop: () => void }>()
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
  if (active.has(id) || entries.size + active.size >= 8) return false
  const abort = new AbortController()
  const stream = new AzureVoiceProvider().openSupportStream(scope.text, scope.language, abort.signal)
  const timer = setTimeout(() => drop(id), 12_000)
  timer.unref?.()
  entries.set(id, { scope, stream, abort, timer })
  return true
}

export function takeProgressiveSupport(scope: ValidatedAudioScope, signal?: AbortSignal): VoiceStreamResult {
  const id = key(scope)
  if (signal?.aborted || active.has(id)) throw new Error('Support playback unavailable')
  let entry = entries.get(id)
  if (!entry) {
    if (!prepareProgressiveSupport(scope)) throw new Error('Support playback busy')
    entry = entries.get(id)!
  }
  entries.delete(id)
  clearTimeout(entry.timer)
  const claimed = entry
  const reader = claimed.stream.body.getReader()
  let cancelled = false, released = false
  let controller: ReadableStreamDefaultController<Uint8Array> | undefined
  const cleanup = () => {
    signal?.removeEventListener('abort', stop)
    if (active.get(id)?.stop === stop) active.delete(id)
  }
  const release = () => {
    if (!released) { released = true; try { reader.releaseLock() } catch { /* already released */ } }
  }
  const stop = () => {
    if (cancelled || released) return
    cancelled = true
    cleanup()
    claimed.abort.abort()
    // Fail the consumer immediately; a cancelled stream cannot look like
    // successful EOF even if the provider has already queued its final frame.
    try { controller?.error(new Error('Support playback cancelled')) } catch { /* already closed */ }
    void reader.cancel().catch(() => undefined).finally(release)
  }
  active.set(id, { scope, stop })
  signal?.addEventListener('abort', stop, { once: true })
  return { ...claimed.stream, body: new ReadableStream<Uint8Array>({
    start(c) {
      controller = c
      if (signal?.aborted) stop()
    },
    async pull(c) {
      try {
        const next = await reader.read()
        if (cancelled) return
        if (next.done) { cleanup(); release(); c.close() }
        else c.enqueue(next.value)
      } catch (error) {
        cleanup(); release()
        if (!cancelled) c.error(error)
      }
    },
    async cancel() { stop() },
  }, { highWaterMark: 0 }) }
}

export function cancelProgressiveSupport(studentId: string, sessionId: string) {
  for (const [id, e] of entries) if (e.scope.studentId === studentId && e.scope.sessionId === sessionId) drop(id)
  for (const e of active.values()) if (e.scope.studentId === studentId && e.scope.sessionId === sessionId) e.stop()
}

export function closeProgressiveSupport(): void {
  for (const id of entries.keys()) drop(id)
  for (const entry of active.values()) entry.stop()
}
