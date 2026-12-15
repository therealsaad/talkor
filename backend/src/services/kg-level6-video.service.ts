import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { env } from '../config/env'

const PAYLOAD_PATTERN = /^[A-Za-z0-9_-]{20,500}$/

export type KGLevel6PlaybackActor = {
  subjectId: string
  schoolId: string
  role: 'TEACHER' | 'SCHOOL_ADMIN' | 'STUDENT'
  level: 6
}

type KGLevel6PlaybackPayload = KGLevel6PlaybackActor & {
  aud: 'kg-level6-introduction'
  iat: number
  exp: number
  nonce: string
}

function signPayload(encodedPayload: string): string {
  return createHmac('sha256', env.jwtSecret)
    .update(`talkora-kg-level6-video-v1:${encodedPayload}`)
    .digest('hex')
}

export function issueKGLevel6PlaybackTicket(actor: KGLevel6PlaybackActor, now = Date.now()): string {
  const payload: KGLevel6PlaybackPayload = {
    aud: 'kg-level6-introduction',
    subjectId: actor.subjectId,
    schoolId: actor.schoolId,
    role: actor.role,
    level: 6,
    iat: now,
    exp: now + 5 * 60_000,
    nonce: randomBytes(16).toString('hex'),
  }
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
  return `v1.${encoded}.${signPayload(encoded)}`
}

export function verifyKGLevel6PlaybackTicket(
  value: unknown,
  expected: Pick<KGLevel6PlaybackActor, 'subjectId' | 'schoolId' | 'role'>,
  now = Date.now(),
): boolean {
  if (typeof value !== 'string' || value.length > 900) return false
  const match = /^v1\.([A-Za-z0-9_-]+)\.([a-f0-9]{64})$/.exec(value)
  if (!match || !PAYLOAD_PATTERN.test(match[1])) return false
  const actual = Buffer.from(match[2], 'hex')
  const signature = Buffer.from(signPayload(match[1]), 'hex')
  if (actual.length !== signature.length || !timingSafeEqual(actual, signature)) return false
  try {
    const payload = JSON.parse(Buffer.from(match[1], 'base64url').toString('utf8')) as KGLevel6PlaybackPayload
    return payload.aud === 'kg-level6-introduction' &&
      payload.level === 6 &&
      payload.subjectId === expected.subjectId &&
      payload.schoolId === expected.schoolId &&
      payload.role === expected.role &&
      payload.iat <= now &&
      payload.exp >= now &&
      payload.exp - payload.iat <= 5 * 60_000
  } catch {
    return false
  }
}
