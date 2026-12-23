import { brainOrigin } from '../../config/voice-service-origins'
import type { AIStructuredResponse } from '../../types'
import type { MissJulieContext } from './AIProvider'
import { ApiError } from '../../utils/ApiError'
import { env } from '../../config/env'
import { voiceTimingId } from '../../services/voice-latency-context'

export async function generateSharedSupport(context: MissJulieContext): Promise<AIStructuredResponse> {
  const packet = context.sharedContext
  const key = process.env.TALKORA_SERVICE_KEY || env.talkoraServiceKey
  const allowed = (process.env.TALKORA_SHARED_BRAIN_LEVELS || '').split(',').map(s => s.trim())
  if (process.env.TALKORA_SHARED_BRAIN_ENABLED !== 'true' || !packet || key.length < 32 ||
      packet.grade !== context.grade || !allowed.includes(packet.lessonKey)) {
    throw ApiError.provider('SHARED_BRAIN_CONTEXT_OR_AUTH_REQUIRED')
  }
  const timingId = voiceTimingId()
  const response = await fetch(brainOrigin()+'/v1/brain/respond', {
    method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json', 'X-Talkora-Service-Key': key, ...(timingId ? { 'X-Talkora-Latency-Id': timingId } : {}) },
    signal: AbortSignal.timeout(5000),
    body: JSON.stringify({ grade: packet.grade, levelId: packet.lessonKey,
      studentMessage: context.studentMessage.slice(0, 500),
      preferredExplanationLanguage: context.preferredExplanationLanguage || 'English', sharedContext: packet }),
  })
  if (!response.ok) throw ApiError.provider('SHARED_BRAIN_UNAVAILABLE')
  const data = await response.json() as { message?: unknown; activityComplete?: unknown }
  if (typeof data.message !== 'string' || !data.message.trim() || data.message.length > 240 ||
      (data.message.match(/[?؟]/g) || []).length > 1 || data.activityComplete !== false) {
    throw ApiError.provider('SHARED_BRAIN_RESPONSE_REJECTED')
  }
  return supportResponse(data.message, 'AI')
}

/** Reviewed authored wording on a local model failure; no cloud fallback. */
export function supportResponse(message: string, teachingSource: 'AI' | 'DETERMINISTIC'): AIStructuredResponse {
  return { message: message.trim(), emotion: 'encouraging', responseQuality: 'ADEQUATE',
    corrections: [], followUpQuestion: null, memoryUpdates: [], xpAwarded: 0,
    activityComplete: false, shouldRetry: true, hintLevel: 0, detectedSkills: [], remainingSkills: [], teachingSource }
}
