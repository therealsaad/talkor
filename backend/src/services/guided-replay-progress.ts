import jwt from 'jsonwebtoken'
import { env } from '../config/env'
import { GuidedReplayProgress } from '../models/GuidedReplayProgress'
import { ApiError } from '../utils/ApiError'
import { guidedTicket, verifyGuidedTicket } from './guided-classroom-access'

export type ClassroomRunMode = 'learning' | 'resume' | 'replay'
export type TicketKind = 'prompt' | 'accepted' | 'taught'
export type TicketScope = { id: string; cursor: number; step?: { id: string } }
export type ReplayMeta = {
  canonicalId: string
  schoolId: string
  studentId: string
  lessonId: string
  revision: string
}

export function isReplayMode(value: unknown): value is 'replay' {
  return value === 'replay'
}

export function deriveRunMode(requestedMode: unknown, canonicalCursor: number, totalSteps: number): ClassroomRunMode {
  if (requestedMode === 'replay') return 'replay'
  if (canonicalCursor > 0 && canonicalCursor < totalSteps) return 'resume'
  return 'learning'
}

export function replayProgressKey(canonicalId: string): string {
  return 'replay:' + canonicalId
}

/**
 * Cryptographically isolate replay playback tickets from canonical progress tickets.
 * A replay ticket can NEVER advance permanent GuidedClassroomProgress, and a
 * canonical ticket can NEVER mutate a replay cursor.
 */
export function issueModeTicket(scope: TicketScope, kind: TicketKind, mode: ClassroomRunMode | 'replay' | 'normal'): string {
  if (mode !== 'replay') return guidedTicket(scope, kind)
  return jwt.sign(
    { scope: 'guided-replay', key: scope.id, step: scope.step?.id, cursor: scope.cursor, kind },
    env.jwtSecret,
    { expiresIn: '10m', algorithm: 'HS256' },
  )
}

export function verifyModeTicket(
  scope: TicketScope,
  value: unknown,
  kinds: TicketKind[],
  mode: ClassroomRunMode | 'replay' | 'normal',
): void {
  if (mode !== 'replay') {
    verifyGuidedTicket(scope, value, kinds)
    return
  }
  try {
    if (typeof value !== 'string' || value.length > 4096) throw Error()
    const data = jwt.verify(value, env.jwtSecret, { algorithms: ['HS256'] })
    if (
      typeof data === 'string' ||
      data.scope !== 'guided-replay' ||
      data.key !== scope.id ||
      data.step !== scope.step?.id ||
      data.cursor !== scope.cursor ||
      !kinds.includes(data.kind)
    ) {
      throw Error()
    }
  } catch {
    throw ApiError.conflict('Replay playback expired; restart replay from the journey map')
  }
}

export async function readGuidedReplay(canonicalId: string, totalSteps: number): Promise<{ cursor: number; replayCount: number }> {
  const doc = await GuidedReplayProgress.findById(replayProgressKey(canonicalId)).select('cursor replayCount').lean()
  if (!doc) return { cursor: 0, replayCount: 0 }
  const cursor = Number.isInteger(doc.cursor) ? Math.max(0, Math.min(totalSteps, doc.cursor)) : 0
  const replayCount = Number.isInteger(doc.replayCount) ? Math.max(0, doc.replayCount) : 0
  return { cursor, replayCount }
}

/**
 * Start or reset a replay practice run at step 0.
 * Atomically preserves replayCount and NEVER touches permanent progress, XP, stars, or unlocks.
 */
export async function startGuidedReplay(meta: ReplayMeta, totalSteps: number): Promise<{ cursor: number; replayCount: number }> {
  const _id = replayProgressKey(meta.canonicalId)
  const now = new Date()
  const doc = await GuidedReplayProgress.findOneAndUpdate(
    { _id },
    {
      $set: {
        canonicalId: meta.canonicalId,
        schoolId: meta.schoolId,
        studentId: meta.studentId,
        lessonId: meta.lessonId,
        revision: meta.revision,
        cursor: 0,
        startedAt: now,
        lastPlayedAt: now,
      },
      $setOnInsert: { replayCount: 0 },
    },
    { upsert: true, new: true, setDefaultsOnInsert: false },
  )
    .select('cursor replayCount')
    .lean()
  const cursor = Math.max(0, Math.min(totalSteps, doc?.cursor ?? 0))
  return { cursor, replayCount: Math.max(0, doc?.replayCount ?? 0) }
}

/**
 * Atomic compare-and-swap advancement of the isolated replay cursor.
 * Increments replayCount ONLY when the final step of a replay completes.
 * Never awards XP, stars, mastery, or changes canonical unlock state.
 */
export async function advanceGuidedReplayCursor(canonicalId: string, cursor: number, totalSteps: number): Promise<{ cursor: number; replayCount?: number }> {
  if (!Number.isSafeInteger(cursor) || cursor < 0 || cursor >= totalSteps) {
    throw ApiError.conflict('Invalid replay cursor')
  }
  const _id = replayProgressKey(canonicalId)
  const now = new Date()
  const finishing = cursor + 1 === totalSteps
  const result = await GuidedReplayProgress.updateOne(
    { _id, cursor },
    {
      $inc: finishing ? { cursor: 1, replayCount: 1 } : { cursor: 1 },
      $set: { lastPlayedAt: now },
    },
  )
  if (result.modifiedCount !== 1) {
    throw ApiError.conflict('Replay step changed; refresh the lesson')
  }
  return { cursor: cursor + 1 }
}

export function replayAckDisposition<TStep extends { id: string; listenAfter: boolean }>(
  steps: readonly TStep[],
  replayId: string,
  cursor: number,
  stepId: unknown,
  ticket: unknown,
): 'advance' | 'already-advanced' {
  const previous = cursor > 0 ? steps[cursor - 1] : undefined
  if (previous && previous.id === stepId) {
    verifyModeTicket(
      { id: replayId, cursor: cursor - 1, step: previous },
      ticket,
      [previous.listenAfter ? 'accepted' : 'taught'],
      'replay',
    )
    return 'already-advanced'
  }
  const step = steps[cursor]
  if (!step || step.id !== stepId) throw ApiError.conflict('Replay step changed; refresh the lesson')
  verifyModeTicket({ id: replayId, cursor, step }, ticket, [step.listenAfter ? 'accepted' : 'taught'], 'replay')
  return 'advance'
}

export async function acknowledgeGuidedReplay<TStep extends { id: string; listenAfter: boolean }, TState>(
  steps: readonly TStep[],
  canonicalId: string,
  stepId: unknown,
  ticket: unknown,
  toPublicState: (cursor: number) => TState,
): Promise<TState> {
  const current = await readGuidedReplay(canonicalId, steps.length)
  const disposition = replayAckDisposition(steps, canonicalId, current.cursor, stepId, ticket)
  if (disposition === 'already-advanced') return toPublicState(current.cursor)
  try {
    await advanceGuidedReplayCursor(canonicalId, current.cursor, steps.length)
    return toPublicState(current.cursor + 1)
  } catch (error) {
    if (!(error instanceof ApiError) || error.statusCode !== 409) throw error
    const latest = await readGuidedReplay(canonicalId, steps.length)
    if (replayAckDisposition(steps, canonicalId, latest.cursor, stepId, ticket) !== 'already-advanced') throw error
    return toPublicState(latest.cursor)
  }
}
