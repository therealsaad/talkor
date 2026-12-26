import { distributedRuntimeEnabled,providerRuntime } from '../../services/runtime/redis-coordination'
import { capacityInt, ProviderAdmission } from '../voice/azure-capacity'
import { ApiError } from '../../utils/ApiError'
import { logger } from '../../utils/logger'

let rest: ProviderAdmission | undefined

/** Separate admission from Azure; never keep raw speech or identity in metrics. */
export async function acquireSarvamRest(signal: AbortSignal): Promise<(() => void) | undefined> {
  if(distributedRuntimeEnabled())return providerRuntime('sarvam',signal)
  if (process.env.TALKORA_VOICE_CAPACITY_ENABLED !== 'true') return
  rest ??= new ProviderAdmission(capacityInt('TALKORA_SARVAM_REST_MAX_ACTIVE',4,1,32),
    capacityInt('TALKORA_SARVAM_REST_MAX_QUEUED',4,0,32),
    capacityInt('TALKORA_SARVAM_REST_QUEUE_WAIT_MS',250,50,2000))
  const started = Date.now()
  try {
    const release = await rest.acquire(signal)
    logger.info('Sarvam REST admission', { queueMs: Date.now() - started, ...rest.snapshot() })
    return release
  } catch {
    logger.warn('Sarvam REST capacity unavailable', rest.snapshot())
    throw ApiError.serviceUnavailable('Speech recognition is busy. Please try again shortly.')
  }
}
