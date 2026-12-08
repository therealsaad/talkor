import { AsyncLocalStorage } from 'node:async_hooks'
import { performance } from 'node:perf_hooks'
import { logger } from '../utils/logger'

const ids = new AsyncLocalStorage<string>()
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
export function voiceTimingId(): string | undefined { return ids.getStore() }

export function withVoiceTiming<T>(header: unknown, stage: 'sttRequest' | 'teachingRequest' | 'audioRequest', fn: () => Promise<T>, isSuccessful: () => boolean = () => true): Promise<T> {
  if (process.env.TALKORA_VOICE_LATENCY_ENABLED !== 'true' || typeof header !== 'string' || !uuid.test(header)) return fn()
  return ids.run(header, async () => {
    const started = performance.now()
    let success = false
    try { const value = await fn(); success = isSuccessful(); return value }
    finally { voiceTiming(stage, { durationMs: performance.now() - started, success }) }
  })
}

const metrics = ['durationMs', 'firstAudioMs', 'firstFrameMs', 'bytes', 'success', 'reused', 'preconnected'] as const
export function voiceTiming(stage: 'sttRequest' | 'teachingRequest' | 'audioRequest' | 'azureSdk' | 'azureFramed' | 'azureHandoff', values: Record<string, unknown>) {
  const id = voiceTimingId()
  if (!id) return
  const clean: Record<string, number | boolean> = {}
  for (const key of metrics) {
    const v = values[key]
    if (typeof v === 'boolean') clean[key] = v
    else if (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= (key === 'bytes' ? 8 * 1024 * 1024 : 120_000)) clean[key] = Math.round(v)
  }
  logger.info('Voice latency timing', { timingId: id, stage, ...clean })
}
