import { env } from '../config/env'
import { brainOrigin } from '../config/voice-service-origins'
import { logger } from '../utils/logger'
import { CANONICAL_QWEN_MODEL, CANONICAL_QWEN_CONTEXT, canonicalQwenConfigured } from '../config/qwen-runtime'

// Private brain only; never send a student's PIN, name, microphone or history.
let pending: Promise<boolean> | undefined

export async function warmQwen(fetcher: typeof fetch = fetch): Promise<boolean> {
  const key = process.env.TALKORA_SERVICE_KEY || env.talkoraServiceKey
  const fail = (reason: string, meta: Record<string, unknown> = {}) => {
    logger.warn('Qwen warmup rejected', { reason, ...meta })
    return false
  }
  if (!canonicalQwenConfigured()) return fail('configured_model_mismatch')
  const expectedModel = CANONICAL_QWEN_MODEL
  let origin: string
  try { origin = brainOrigin() } catch { return fail('invalid_origin') }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname)
  if ((env.isProd || !local) && key.length < 32) return fail('missing_service_credential')
  try {
    const response = await fetcher(origin + '/v1/brain/warmup', {
      method: 'POST',
      headers: key ? { 'X-Talkora-Service-Key': key } : {},
      signal: AbortSignal.timeout(35000),
      redirect: 'error',
    })
    if (!response.ok) return fail('http_status', { status: response.status })
    const result = await response.json() as { ready?: boolean; model?: string; context?: number }
    if (result?.ready !== true) return fail('runner_not_ready')
    if (result.model !== expectedModel || result.context !== CANONICAL_QWEN_CONTEXT)
      return fail('runner_contract_mismatch', {
        modelMatches: result.model === expectedModel, contextMatches: result.context === CANONICAL_QWEN_CONTEXT,
      })
    return true
  } catch {
    return fail('transport_or_invalid_response')
  }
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

