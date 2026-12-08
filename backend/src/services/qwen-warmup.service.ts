import { env } from '../config/env'
import { logger } from '../utils/logger'

// Private brain only; never send a student's PIN, name, microphone or history.
let pending: Promise<boolean> | undefined

export async function warmQwen(fetcher: typeof fetch = fetch): Promise<boolean> {
  const key = env.talkoraServiceKey.trim()
  if (env.isProd && key.length < 32) return false
  const response = await fetcher('http://127.0.0.1:8002/v1/brain/warmup', {
    method: 'POST',
    headers: key ? { 'X-Talkora-Service-Key': key } : {},
    signal: AbortSignal.timeout(35000),
    redirect: 'error',
  })
  if (!response.ok) return false
  const result = await response.json() as { ready?: boolean; model?: string; context?: number }
  return result.ready === true && result.model === 'talkora-qwen:16k' && result.context === 16384
}

export function scheduleQwenWarmup(): void {
  if ((process.env.TALKORA_QWEN_LOGIN_WARMUP ?? (env.nodeEnv === 'test' ? 'false' : 'true')) !== 'true' || pending) return
  const started = Date.now()
  pending = warmQwen().then(ready => {
    logger.info('Qwen login warmup', { ready, durationMs: Date.now() - started })
    return ready
  }).catch(() => {
    logger.warn('Qwen login warmup unavailable; login remains usable')
    return false
  }).finally(() => { pending = undefined })
}
