import { createReadStream, promises as fs } from 'node:fs'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { resolve } from 'node:path'
import type { ReadStream } from 'node:fs'
import { env } from '../config/env'
import { ApiError } from '../utils/ApiError'
import { logger } from '../utils/logger'

const MAX_VIDEO_BYTES = 512 * 1024 * 1024
const MP4_SIGNATURE = Buffer.from('ftyp')
const LOCAL_VIDEO_PATH = resolve(__dirname, '../../private-media/kg/level-06/vowels-introduction.mp4')
const PAYLOAD_PATTERN = /^[A-Za-z0-9_-]{20,500}$/
let measuredDurationMs: number | null = null

type VideoHeaders = Record<string, string>
type VideoStreamResponse = {
  statusCode: 200 | 206
  headers: VideoHeaders
  stream: ReadStream
}
type InvalidRangeResponse = {
  statusCode: 416
  headers: VideoHeaders
  stream: null
}

function configuredLocalPath(): string | null {
  if (process.env.NODE_ENV === 'test' || process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'production') {
    return LOCAL_VIDEO_PATH
  }
  return LOCAL_VIDEO_PATH
}

export function isKGLevel6StudentAccessEnabled(): boolean {
  return process.env.NODE_ENV !== 'production' && process.env.KG_LEVEL6_STUDENT_ENABLED === 'true'
}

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

export function issueKGLevel6PreviewTicket(now = Date.now(), subjectId = 'staff-preview', schoolId = 'staff-preview'): string {
  return issueKGLevel6PlaybackTicket({ subjectId, schoolId, role: 'TEACHER', level: 6 }, now)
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

export function verifyKGLevel6StreamTicket(value: unknown, role: 'STUDENT' | 'TEACHER' | 'SCHOOL_ADMIN', now = Date.now()): boolean {
  if (typeof value !== 'string' || value.length > 900) return false
  const match = /^v1\.([A-Za-z0-9_-]+)\.([a-f0-9]{64})$/.exec(value)
  if (!match) return false
  const actual = Buffer.from(match[2], 'hex')
  const signature = Buffer.from(signPayload(match[1]), 'hex')
  if (actual.length !== signature.length || !timingSafeEqual(actual, signature)) return false
  try {
    const payload = JSON.parse(Buffer.from(match[1], 'base64url').toString('utf8')) as KGLevel6PlaybackPayload
    return payload.aud === 'kg-level6-introduction' &&
      payload.level === 6 &&
      payload.role === role &&
      typeof payload.subjectId === 'string' &&
      typeof payload.schoolId === 'string' &&
      payload.exp >= now && payload.iat <= now
  } catch {
    return false
  }
}

export function verifyKGLevel6PreviewTicket(value: unknown, now = Date.now()): boolean {
  if (typeof value !== 'string' || value.length > 900) return false
  const match = /^v1\.([A-Za-z0-9_-]+)\.([a-f0-9]{64})$/.exec(value)
  if (!match) return false
  const actual = Buffer.from(match[2], 'hex')
  const signature = Buffer.from(signPayload(match[1]), 'hex')
  if (actual.length !== signature.length || !timingSafeEqual(actual, signature)) return false
  try {
    const payload = JSON.parse(Buffer.from(match[1], 'base64url').toString('utf8')) as KGLevel6PlaybackPayload
    return payload.aud === 'kg-level6-introduction' &&
      payload.level === 6 &&
      (payload.role === 'TEACHER' || payload.role === 'SCHOOL_ADMIN') &&
      payload.exp >= now && payload.iat <= now
  } catch {
    return false
  }
}

async function inspectFile(filePath: string) {
  const handle = await fs.open(filePath, 'r')
  try {
    const stats = await handle.stat()
    const signature = Buffer.alloc(12)
    const { bytesRead } = await handle.read(signature, 0, signature.length, 0)
    if (!stats.isFile() || stats.size < 12 || stats.size > MAX_VIDEO_BYTES ||
        bytesRead < 12 || !signature.subarray(4, 8).equals(MP4_SIGNATURE)) {
      throw ApiError.serviceUnavailable('The local Level 6 introduction is not a supported MP4 video')
    }
    return stats
  } finally {
    await handle.close()
  }
}

export async function getKGLevel6VideoDurationMs(): Promise<number> {
  if (measuredDurationMs !== null) return measuredDurationMs
  const filePath = configuredLocalPath()
  if (!filePath) throw ApiError.serviceUnavailable('The Level 6 introduction video is unavailable')
  const handle = await fs.open(filePath, 'r')
  try {
    const stats = await handle.stat()
    const probe = Buffer.alloc(Math.min(64 * 1024, stats.size))
    const { bytesRead } = await handle.read(probe, 0, probe.length, 0)
    const mvhd = probe.subarray(0, bytesRead).indexOf(Buffer.from('mvhd'))
    if (mvhd < 0 || mvhd + 28 > bytesRead) {
      throw ApiError.serviceUnavailable('The Level 6 introduction video metadata is unavailable')
    }
    const version = probe[mvhd + 4]
    const timescaleOffset = version === 1 ? mvhd + 24 : mvhd + 16
    const durationOffset = version === 1 ? mvhd + 28 : mvhd + 20
    const timescale = probe.readUInt32BE(timescaleOffset)
    const duration = version === 1
      ? probe.readUInt32BE(durationOffset) * 0x100000000 + probe.readUInt32BE(durationOffset + 4)
      : probe.readUInt32BE(durationOffset)
    if (!Number.isSafeInteger(timescale) || timescale <= 0 || !Number.isSafeInteger(duration) || duration <= 0) {
      throw ApiError.serviceUnavailable('The Level 6 introduction video metadata is invalid')
    }
    measuredDurationMs = Math.round(duration / timescale * 1000)
    if (measuredDurationMs < 1000 || measuredDurationMs > 10 * 60_000) {
      throw ApiError.serviceUnavailable('The Level 6 introduction video duration is unsupported')
    }
    return measuredDurationMs
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw ApiError.serviceUnavailable('The Level 6 introduction video is unavailable')
  } finally {
    await handle.close()
  }
}

export async function isKGLevel6VideoAvailable(): Promise<boolean> {
  const filePath = configuredLocalPath()
  if (!filePath) return false
  try {
    await inspectFile(filePath)
    return true
  } catch (error) {
    logger.warn('Level 6 local introduction is not available', {
      reason: error instanceof ApiError ? error.message : 'configured file cannot be read',
    })
    return false
  }
}

function parseRange(value: string, size: number): { start: number; end: number } | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(value.trim())
  if (!match || (!match[1] && !match[2])) return null
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]))
  const end = match[2] && match[1] ? Math.min(Number(match[2]), size - 1) : size - 1
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || start >= size) return null
  return { start, end }
}

export async function openKGLevel6Video(rangeHeader?: string): Promise<VideoStreamResponse | InvalidRangeResponse> {
  const filePath = configuredLocalPath()
  if (!filePath) throw ApiError.serviceUnavailable('The Level 6 local introduction is not enabled')

  let stats
  try {
    stats = await inspectFile(filePath)
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw ApiError.serviceUnavailable('The Level 6 introduction video is unavailable')
  }

  const baseHeaders: VideoHeaders = {
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, no-store',
    'Content-Disposition': 'inline; filename="vowels-introduction.mp4"',
    'Content-Type': 'video/mp4',
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
  }
  if (!rangeHeader) {
    return {
      statusCode: 200,
      headers: { ...baseHeaders, 'Content-Length': String(stats.size) },
      stream: createReadStream(filePath),
    }
  }

  const range = parseRange(rangeHeader, stats.size)
  if (!range || rangeHeader.includes(',')) {
    return {
      statusCode: 416,
      headers: { ...baseHeaders, 'Content-Range': `bytes */${stats.size}` },
      stream: null,
    }
  }

  return {
    statusCode: 206,
    headers: {
      ...baseHeaders,
      'Content-Length': String(range.end - range.start + 1),
      'Content-Range': `bytes ${range.start}-${range.end}/${stats.size}`,
    },
    stream: createReadStream(filePath, range),
  }
}
