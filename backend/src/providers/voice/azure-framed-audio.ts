import { performance } from 'node:perf_hooks'
import { voiceTiming } from '../../services/voice-latency-context'
import type { AzureSpeechEvents } from './azure-speech-pool'

const MAX_AUDIO = 2 * 1024 * 1024
const MAX_VISEMES = 1024
const FRAME = 4096

/** A private nonfinal support stream. Explicit end only after provider success.
 * A failure after any audio has been published is terminal, never a retry. */
export function framedAzureAudio(input: {
  signal?: AbortSignal
  sdk?: (events: AzureSpeechEvents, signal: AbortSignal) => Promise<Buffer | null>
  rest: (signal: AbortSignal) => Promise<ReadableStream<Uint8Array>>
}): ReadableStream<Uint8Array> {
  const abort = new AbortController()
  const onAbort = () => abort.abort()
  const started = performance.now()
  let firstAudioMs: number | undefined
  let closed = false, bytes = 0, visemes = 0
  let timer: ReturnType<typeof setTimeout>
  let controller: ReadableStreamDefaultController<Uint8Array>
  const cleanup = () => {
    clearTimeout(timer)
    input.signal?.removeEventListener('abort', onAbort)
    abort.signal.removeEventListener('abort', fail)
  }
  const fail = () => {
    if (closed) return
    closed = true
    cleanup()
    abort.abort()
    controller.error(new Error('Teacher audio unavailable'))
  }
  const frame = (data: object) => {
    if (closed || abort.signal.aborted) throw new Error('Audio cancelled')
    controller.enqueue(new Uint8Array(Buffer.from(JSON.stringify(data) + '\n')))
  }
  const onAudio = (chunk: Uint8Array) => {
    if (!chunk.byteLength) return
    if (firstAudioMs === undefined) firstAudioMs = performance.now() - started
    bytes += chunk.byteLength
    if (bytes > MAX_AUDIO) throw new Error('Audio exceeds limit')
    for (let i = 0; i < chunk.byteLength; i += FRAME) {
      frame({ type: 'audio', data: Buffer.from(chunk.subarray(i, i + FRAME)).toString('base64') })
    }
  }
  const onViseme = (id: number, offsetMs: number) => {
    if (++visemes > MAX_VISEMES) throw new Error('Too many visemes')
    frame({ type: 'viseme', id, offsetMs })
  }
  return new ReadableStream<Uint8Array>({
    start(c) {
      controller = c
      timer = setTimeout(fail, 25_000)
      timer.unref?.()
      abort.signal.addEventListener('abort', fail, { once: true })
      input.signal?.addEventListener('abort', onAbort, { once: true })
      if (input.signal?.aborted) { fail(); return }
      void (async () => {
        try {
          const result = input.sdk ? await input.sdk({ onAudio, onViseme }, abort.signal) : null
          if (closed || abort.signal.aborted) return
          if (result) {
            if (!bytes) onAudio(result)
          } else {
            if (bytes || visemes) throw new Error('Incomplete SDK response')
            const stream = await input.rest(abort.signal)
            if (closed || abort.signal.aborted) { await stream.cancel(); return }
            const reader = stream.getReader()
            const stop = () => { void reader.cancel().catch(() => undefined) }
            abort.signal.addEventListener('abort', stop, { once: true })
            try {
              while (!abort.signal.aborted) {
                const next = await reader.read()
                if (next.done) break
                onAudio(next.value)
              }
            } catch (error) { await reader.cancel().catch(() => undefined); throw error }
            finally { abort.signal.removeEventListener('abort', stop); reader.releaseLock() }
          }
          if (closed || abort.signal.aborted) return
          if (bytes < 256) throw new Error('Empty audio')
          voiceTiming('azureFramed', { firstAudioMs, durationMs: performance.now() - started, bytes, success: true })
          frame({ type: 'end', bytes })
          closed = true
          cleanup()
          controller.close()
        } catch { fail() }
      })()
    },
    cancel() { if (!closed) { closed = true; cleanup(); abort.abort() } },
  })
}
