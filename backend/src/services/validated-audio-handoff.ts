import { createHash } from 'node:crypto'
import { AzureVoiceProvider } from '../providers/voice/AzureVoiceProvider'
import type { VoiceStreamResult } from '../providers/voice/VoiceProvider'
import { logger } from '../utils/logger'
import { voiceTiming } from './voice-latency-context'

export type ValidatedAudioScope = {
  studentId: string; schoolId: string; authVisitHash: string; sessionId: string;
  activityId: string; text: string; language: string
}
type Prepared = { bytes: Buffer; contentType: string; provider: string; metadata?: Record<string, string> }
type Entry = {
  scope: ValidatedAudioScope; controller: AbortController; timer: ReturnType<typeof setTimeout>;
  promise: Promise<Prepared | null>; claimed: boolean
}
const TTL_MS = 15_000
const MAX_BYTES = 2 * 1024 * 1024
const MAX_ENTRIES = 16

function key(scope: ValidatedAudioScope): string {
  return createHash('sha256').update(JSON.stringify([scope.studentId, scope.schoolId, scope.authVisitHash,
    scope.sessionId, scope.activityId, scope.text, scope.language])).digest('hex')
}

export class ValidatedAudioHandoff {
  private entries = new Map<string, Entry>()
  constructor(private synthesize: (scope: ValidatedAudioScope, signal: AbortSignal) => Promise<VoiceStreamResult> =
    (scope, signal) => new AzureVoiceProvider().synthesizeStream(scope.text, {
      conversation: true, class1Lesson: true, language: scope.language, progressive: true, persistent: true, signal,
    })) {}

  /** Only call after the exact teacher turn has been validated and saved. */
  prepare(scope: ValidatedAudioScope): boolean {
    const id = key(scope)
    if (this.entries.has(id)) return true
    if (this.entries.size >= MAX_ENTRIES) return false
    const controller = new AbortController()
    const entry: Entry = { scope, controller, claimed: false,
      timer: setTimeout(() => this.drop(id), TTL_MS), promise: Promise.resolve(null) }
    entry.timer.unref?.()
    this.entries.set(id, entry)
    const started = Date.now()
    entry.promise = this.collect(scope, controller.signal).then(audio => {
      if (controller.signal.aborted) return null
      logger.info('Validated Azure handoff prepared', { durationMs: Date.now() - started, bytes: audio.bytes.length })
      voiceTiming('azureHandoff', { durationMs: Date.now() - started, bytes: audio.bytes.length, success: true })
      return audio
    }).catch(() => {
      // No teacher text, learner identity, provider body or key in diagnostics.
      logger.warn('Validated Azure handoff unavailable', { durationMs: Date.now() - started })
      return null
    })
    return true
  }

  private async collect(scope: ValidatedAudioScope, signal: AbortSignal): Promise<Prepared> {
    const started = Date.now()
    const stream = await this.synthesize(scope, signal)
    if (!['azure', 'azure-neerja'].includes(stream.provider) ||
        !/^audio\/(mpeg|wav|x-wav|ogg)$/.test(stream.contentType) || signal.aborted) {
      await stream.body.cancel().catch(() => undefined)
      throw new Error('Invalid Azure audio')
    }
    const reader = stream.body.getReader()
    const chunks: Buffer[] = []
    let size = 0
    let first = true
    const onAbort = () => { void reader.cancel().catch(() => undefined) }
    signal.addEventListener('abort', onAbort, { once: true })
    try {
      while (!signal.aborted) {
        const next = await reader.read()
        if (next.done) break
        if (!next.value.byteLength) continue
        if (first) { first = false; logger.info('Validated Azure audio first chunk', { firstAudioMs: Date.now() - started }) }
        size += next.value.byteLength
        if (size > MAX_BYTES) throw new Error('Audio exceeds handoff bound')
        chunks.push(Buffer.from(next.value))
      }
      if (signal.aborted || size < 256) throw new Error('Audio unavailable')
      return { bytes: Buffer.concat(chunks), provider: stream.provider,
        contentType: stream.contentType, metadata: stream.metadata }
    } catch (error) {
      await reader.cancel().catch(() => undefined)
      throw error
    } finally {
      signal.removeEventListener('abort', onAbort)
      reader.releaseLock()
    }
  }

  async take(scope: ValidatedAudioScope, signal?: AbortSignal): Promise<Prepared | null> {
    const id = key(scope)
    const entry = this.entries.get(id)
    if (!entry || entry.claimed) return null
    entry.claimed = true
    const cancel = () => this.drop(id)
    if (signal?.aborted) { cancel(); return null }
    signal?.addEventListener('abort', cancel, { once: true })
    try {
      const started = Date.now()
      const value = await entry.promise
      if (entry.controller.signal.aborted || signal?.aborted) return null
      logger.info('Validated Azure handoff consumed', { hit: Boolean(value), waitMs: Date.now() - started })
      return value
    } finally {
      signal?.removeEventListener('abort', cancel)
      this.drop(id)
    }
  }

  cancelSession(studentId: string, sessionId: string): void {
    for (const [id, entry] of this.entries) {
      if (entry.scope.studentId === studentId && entry.scope.sessionId === sessionId) this.drop(id)
    }
  }

  close(): void { for (const id of this.entries.keys()) this.drop(id) }

  private drop(id: string): void {
    const entry = this.entries.get(id)
    if (!entry) return
    this.entries.delete(id)
    clearTimeout(entry.timer)
    entry.controller.abort()
  }
}
export const validatedAudioHandoff = new ValidatedAudioHandoff()
