import { createHmac, timingSafeEqual } from 'node:crypto'

export const LEARNING_SLOT_MS = 30_000
const MAX_GAP_MS = 45_000

function signature(secret: string, subject: string, stamp: number) {
  return createHmac('sha256', secret).update(`talkora:learning-time:v1:${subject}:${stamp}`).digest('hex')
}

export function issueLearningReceipt(secret: string, subject: string, now: number) {
  return `${now}.${signature(secret, subject, now)}`
}

/** Server time only. A start, too-fast retry, paused/late heartbeat, forged
 * or cross-student receipt earns no time. Replays map to a bounded time slot. */
export function creditedLearningSlot(secret: string, subject: string, receipt: unknown, now: number): number | null {
  if (typeof receipt !== 'string' || !/^\d{13}\.[a-f0-9]{64}$/.test(receipt)) return null
  const [raw, mac] = receipt.split('.')
  const stamp = Number(raw)
  const elapsed = now - stamp
  if (!Number.isSafeInteger(stamp) || elapsed < LEARNING_SLOT_MS || elapsed > MAX_GAP_MS) return null
  if (!timingSafeEqual(Buffer.from(mac, 'hex'), Buffer.from(signature(secret, subject, stamp), 'hex'))) return null
  // Anchor to the signed START time, not the retry time. A receipt can never
  // mint another slot if the request is retried near a clock boundary.
  return Math.floor(stamp / LEARNING_SLOT_MS) * LEARNING_SLOT_MS
}
