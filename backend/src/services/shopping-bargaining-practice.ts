import { shoppingRuntimeCertification } from '../scripts/class5-shopping-release-evidence'
import { randomUUID } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { env } from '../config/env'
import { Types } from 'mongoose'
import {
  SHOPPING_BARGAINING_DATA,
  SHOPPING_BARGAINING_LEVEL_ID,
} from '../curriculum/spoken-v2/shopping-and-bargaining'
import { CurriculumClass } from '../models/CurriculumClass'
import { Lesson } from '../models/Lesson'
import { Level } from '../models/Level'
import { School } from '../models/School'
import { Student } from '../models/Student'
import { Progress, type IProgress } from '../models/Progress'
import { ApiError } from '../utils/ApiError'
import { ProgressService } from './progress.service'
import {
  hasCompletedHealthDoctor,
  isHealthDoctorPublishedInDb,
} from './health-doctor-practice'

export const SHOPPING_BARGAINING_RELEASE = `${SHOPPING_BARGAINING_LEVEL_ID}-r1`
export const SHOPPING_BARGAINING_TOTAL_SESSIONS = SHOPPING_BARGAINING_DATA.sessions.length
// No environment bypass. The exact reviewed classroom manifest drives certification.
export const SHOPPING_BARGAINING_RELEASE_REVIEWED: boolean = shoppingRuntimeCertification() !== null

type Actor = { id: string; schoolId?: string; role: string } | undefined

/** Check if Level 3 itself is published in DB (independent of a specific student's progress). */
export async function isShoppingBargainingPublishedInDb(classId: Types.ObjectId | string) {
  const certification = shoppingRuntimeCertification()
  if (!certification) return null
  const prerequisite = await isHealthDoctorPublishedInDb(classId)
  if (!prerequisite) return null
  const level = await Level.findOne({
    classId,
    number: 3,
    title: 'Shopping and Bargaining',
    status: 'active',
    availability: 'PUBLISHED',
    requiredLevelId: prerequisite.levelId,
  })
    .select('_id')
    .lean()
  if (!level) return null
  const releases = await Lesson.find({
    levelId: level._id,
    status: 'active',
    'settings.studentPlayable': true,
    'settings.experienceId': SHOPPING_BARGAINING_LEVEL_ID,
    'settings.spokenV2Release': SHOPPING_BARGAINING_RELEASE,
    'settings.shoppingCertification': 'approved-v1',
    'settings.shoppingPackageDigest': certification.packageDigest,
    'settings.shoppingEvidenceDigest': certification.evidenceDigest,
  })
    .select('_id').limit(2)
    .lean()
  return releases.length === 1 ? { levelId: level._id, lessonId: releases[0]._id } : null
}

async function scope(actor: Actor) {
  const certification = shoppingRuntimeCertification()
  if (!certification) throw ApiError.forbidden('Class 5 Level 3 is awaiting classroom release review')
  if (
    actor?.role !== 'STUDENT' ||
    !actor.schoolId ||
    !Types.ObjectId.isValid(actor.id) ||
    !Types.ObjectId.isValid(actor.schoolId)
  ) {
    throw ApiError.forbidden('Class 5 student access required')
  }

  const [student, school, grade] = await Promise.all([
    Student.exists({ _id: actor.id, schoolId: actor.schoolId, grade: 5, status: 'active' }),
    School.exists({ _id: actor.schoolId, status: 'active' }),
    CurriculumClass.findOne({ grade: 5, status: 'active' }).select('_id').lean(),
  ])
  if (!student || !school || !grade) {
    throw ApiError.forbidden('Class 5 curriculum is not enabled for this student')
  }

  // Backend-enforced sequential progression: Level 2 MUST be genuinely completed first.
  const level2Published = await isHealthDoctorPublishedInDb(grade._id)
  if (!level2Published) {
    throw ApiError.forbidden('Class 5 Level 2 prerequisite is not published yet')
  }
  const existingProgress = await Progress.findOne({ studentId: actor.id, classId: grade._id })
    .select('levels healthDoctorPractice')
    .lean()
  if (!existingProgress || !hasCompletedHealthDoctor(existingProgress, level2Published)) {
    throw ApiError.forbidden('Complete Class 5 Level 2 — Health and the Doctor to unlock Level 3')
  }

  const level = await Level.findOne({
    classId: grade._id,
    number: 3,
    title: 'Shopping and Bargaining',
    status: 'active',
    availability: 'PUBLISHED',
    requiredLevelId: level2Published.levelId,
  })
    .select('_id title requiredLevelId')
    .lean()
  if (!level) {
    throw ApiError.forbidden('Class 5 Level 3 is not published yet')
  }

  const releases = await Lesson.find({
    levelId: level._id,
    status: 'active',
    'settings.studentPlayable': true,
    'settings.experienceId': SHOPPING_BARGAINING_LEVEL_ID,
    'settings.spokenV2Release': SHOPPING_BARGAINING_RELEASE,
    'settings.shoppingCertification': 'approved-v1',
    'settings.shoppingPackageDigest': certification.packageDigest,
    'settings.shoppingEvidenceDigest': certification.evidenceDigest,
  })
    .select('_id xpReward')
    .limit(2)
    .lean()
  if (releases.length !== 1) {
    throw ApiError.forbidden('Class 5 Level 3 lesson release is unavailable')
  }

  if (!existingProgress.levels.some(item => item.levelId.equals(level._id) && ['unlocked','in-progress','completed'].includes(item.status))) {
    throw ApiError.forbidden('Class 5 Level 3 is not unlocked for this student')
  }

  return {
    filter: {
      studentId: actor.id,
      classId: grade._id,
      levels: { $elemMatch: { levelId: level._id, status: { $in: ['unlocked', 'in-progress', 'completed'] } } },
    },
    lessonId: releases[0]._id,
    levelId: level._id,
    level2Id: level2Published.levelId,
    classId: grade._id.toString(),
    xpReward: releases[0].xpReward,
  }
}

export function hasCompletedShoppingBargaining(
  progress: Pick<IProgress, 'levels' | 'shoppingBargainingPractice'>,
  release: { lessonId: Types.ObjectId; levelId: Types.ObjectId },
) {
  const saved = progress.shoppingBargainingPractice
  return (
    !!saved?.lessonId?.equals(release.lessonId) &&
    saved.cursor >= SHOPPING_BARGAINING_TOTAL_SESSIONS &&
    progress.levels.some(item => item.levelId.equals(release.levelId) && item.status === 'completed')
  )
}

export async function publishedShoppingBargainingForStudent(studentId: string, schoolId: string) {
  try {
    return await scope({ id: studentId, schoolId, role: 'STUDENT' })
  } catch (error) {
    if (error instanceof ApiError && error.code === 'FORBIDDEN') return null
    throw error
  }
}

function toPublicState(
  state: IProgress['shoppingBargainingPractice'],
  complete: boolean,
  replayMode: boolean,
) {
  const cursor = Math.max(0, Math.min(SHOPPING_BARGAINING_TOTAL_SESSIONS, state?.cursor ?? 0))
  const session = SHOPPING_BARGAINING_DATA.sessions[cursor] ?? null
  return {
    levelId: SHOPPING_BARGAINING_LEVEL_ID,
    release: SHOPPING_BARGAINING_RELEASE,
    cursor,
    total: SHOPPING_BARGAINING_TOTAL_SESSIONS,
    complete,
    replayMode,
    replayCount: state?.replayCount ?? 0,
    attempt: state?.attempt ?? null,
    sessionId: session?.id ?? null,
    completedSessionIds: state?.completedSessionIds ?? [],
    completedInteractionIds: state?.completedInteractionIds ?? [],
    failedAttempts: state?.failedAttemptIds?.length ?? 0,
    adaptiveSignals: state?.adaptiveSignals ?? {
      struggledWords: [],
      grammarIssues: 0,
      totalHintsUsed: 0,
    },
    lastRubric: state?.lastRubric ?? null,
  }
}

async function readState(
  actor: Actor,
  action: 'read' | 'start' | 'replay' = 'read',
) {
  const { filter, lessonId, levelId, classId, xpReward } = await scope(actor)
  const doc = await Progress.findOne(filter)
    .select('shoppingBargainingPractice shoppingBargainingReview levels')
    .lean()
  if (!doc) throw ApiError.forbidden('Student progress record unavailable')

  let isCompleted = hasCompletedShoppingBargaining(doc, { lessonId, levelId })
  if (!isCompleted && doc.shoppingBargainingPractice?.lessonId?.equals(lessonId) && doc.shoppingBargainingPractice.cursor >= SHOPPING_BARGAINING_TOTAL_SESSIONS) {
    await ProgressService.completeSpeakingLevel(filter.studentId, classId, levelId.toString(), xpReward)
    isCompleted = true
  }

  if (isCompleted || action === 'replay') {
    if (!isCompleted && action === 'replay') {
      throw ApiError.conflict('Complete Level 3 before starting replay mode')
    }
    if (action === 'replay') {
      const nextReplayCount = (doc.shoppingBargainingReview?.replayCount ?? 0) + 1
      const reviewState = {
        lessonId,
        started: new Date(),
        cursor: 0,
        attempt: randomUUID(),
        replayCount: nextReplayCount,
        failedAttemptIds: [],
        completedSessionIds: [],
        completedInteractionIds: [],
      }
      await Progress.updateOne(
        filter,
        { $set: { shoppingBargainingReview: reviewState } },
      )
      return toPublicState(reviewState, true, true)
    }
    if (doc.shoppingBargainingReview?.lessonId?.equals(lessonId) && action === 'read') {
      return toPublicState(doc.shoppingBargainingReview, true, true)
    }
    return toPublicState(doc.shoppingBargainingPractice, true, false)
  }

  if (doc.shoppingBargainingPractice?.lessonId && !doc.shoppingBargainingPractice.lessonId.equals(lessonId)) throw ApiError.conflict('Existing Level 3 checkpoint requires reviewed reconciliation; no progress was reset.')
  if (action === 'start' && !doc.shoppingBargainingPractice?.lessonId) {
    const fresh = {
      lessonId,
      started: new Date(),
      cursor: 0,
      attempt: randomUUID(),
      replayCount: 0,
      failedAttemptIds: [],
      completedSessionIds: [],
      completedInteractionIds: [],
    }
    const created = await Progress.updateOne(
      { ...filter, 'shoppingBargainingPractice.lessonId': { $exists: false } },
      { $set: { shoppingBargainingPractice: fresh } },
    )
    if (!created.matchedCount) throw ApiError.conflict('Classroom checkpoint changed; resume the saved lesson.')
    return readState(actor, 'read')
  }

  return toPublicState(doc.shoppingBargainingPractice, false, false)
}

async function checkTurn(actor: Actor, sessionId: string, mode: 'learning' | 'replay' = 'learning') {
  const state = await readState(actor, 'read')
  if (mode === 'replay' && !state.complete) {
    throw ApiError.conflict('Replay is only available after completing Level 3')
  }
  const activeReplay = mode === 'replay'
  if (state.replayMode !== activeReplay || (state.complete && !activeReplay)) throw ApiError.conflict('Open the saved classroom or start replay from the journey map')
  if (!state.attempt || !actor?.id) throw ApiError.conflict('Start the classroom before answering')
  const expected = SHOPPING_BARGAINING_DATA.sessions[state.cursor]
  if (!expected || expected.id !== sessionId) {
    throw ApiError.conflict('Lesson step changed; refresh to continue from your saved session')
  }
  return {
    id: `${SHOPPING_BARGAINING_LEVEL_ID}:${actor.schoolId}:${actor.id}:${activeReplay ? 'replay' : 'learn'}:${state.attempt ?? 'none'}`,
    cursor: state.cursor,
    step: { id: expected.id },
    attempt: state.attempt ?? '',
    replay: activeReplay,
  }
}

export const shoppingBargainingPractice = {
  readState,
  checkTurn,
  async recordAdaptiveSignal(
    actor: Actor,
    mode: 'learning' | 'replay',
    signal: { struggledWords?: string[]; grammarIssue?: boolean; hintUsed?: boolean },
  ) {
    if (!actor || mode === 'replay') return
    const { filter, lessonId } = await scope(actor)
    const update: Record<string, unknown> = {}
    if (signal.struggledWords?.length) {
      update.$addToSet = { 'shoppingBargainingPractice.adaptiveSignals.struggledWords': { $each: signal.struggledWords.slice(0, 6) } }
    }
    const inc: Record<string, number> = {}
    if (signal.grammarIssue) inc['shoppingBargainingPractice.adaptiveSignals.grammarIssues'] = 1
    if (signal.hintUsed) inc['shoppingBargainingPractice.adaptiveSignals.totalHintsUsed'] = 1
    if (Object.keys(inc).length) update.$inc = inc
    if (!Object.keys(update).length) return
    await Progress.updateOne(
      { ...filter, 'shoppingBargainingPractice.lessonId': lessonId },
      update,
    )
  },
  async receipt(actor: Actor, sessionId: string, mode: 'learning' | 'replay', rubric: {
    vocabulary: number
    grammar: number
    fluency: number | null
    decisionSource: string
  }) {
    const turn = await checkTurn(actor, sessionId, mode)
    return jwt.sign({
      scope: 'class5-shopping-feedback-v1', key: turn.id, cursor: turn.cursor, sessionId, rubric,
    }, env.jwtSecret, { algorithm: 'HS256', expiresIn: '10m' })
  },
  async acknowledge(
    actor: Actor,
    sessionId: string,
    ticket: unknown,
    mode: 'learning' | 'replay' = 'learning',
  ) {
    if (!actor) throw ApiError.forbidden()
    const { filter, lessonId, levelId, classId, xpReward } = await scope(actor)
    const field = mode === 'replay' ? 'shoppingBargainingReview' : 'shoppingBargainingPractice'
    const doc = await Progress.findOne(filter)
      .select('shoppingBargainingPractice shoppingBargainingReview levels').lean()
    const saved = doc?.[field]
    if (!saved?.lessonId?.equals(lessonId) || !saved.attempt) throw ApiError.conflict('Resume the classroom first.')
    const key = `${SHOPPING_BARGAINING_LEVEL_ID}:${actor.schoolId}:${actor.id}:${mode === 'replay' ? 'replay' : 'learn'}:${saved.attempt}`
    const requestedCursor = SHOPPING_BARGAINING_DATA.sessions.findIndex(session => session.id === sessionId)
    let rubric: { vocabulary: number; grammar: number; fluency: number | null; decisionSource: string }
    try {
      if (typeof ticket !== 'string' || ticket.length > 4096) throw Error()
      const payload = jwt.verify(ticket, env.jwtSecret, { algorithms: ['HS256'] })
      if (typeof payload === 'string' || payload.scope !== 'class5-shopping-feedback-v1' ||
          payload.key !== key || payload.sessionId !== sessionId || payload.cursor !== requestedCursor ||
          requestedCursor < 0 || ![requestedCursor, requestedCursor + 1].includes(saved.cursor)) throw Error()
      rubric = payload.rubric
      if (!rubric || !Number.isInteger(rubric.vocabulary) || rubric.vocabulary < 1 || rubric.vocabulary > 4 ||
          !Number.isInteger(rubric.grammar) || rubric.grammar < 1 || rubric.grammar > 4 ||
          rubric.fluency !== null || typeof rubric.decisionSource !== 'string') throw Error()
    } catch {
      throw ApiError.conflict('Feedback expired or session changed. Resume the saved classroom.')
    }
    // The immediately previous signed receipt may be retried after a lost
    // response. Re-read server progress; no second increment.
    if (saved.cursor === requestedCursor + 1) {
      if (mode === 'learning' && saved.cursor === SHOPPING_BARGAINING_TOTAL_SESSIONS) {
        await ProgressService.completeSpeakingLevel(actor.id, classId, levelId.toString(), xpReward)
      }
      return toPublicState(saved, mode === 'replay' || saved.cursor === SHOPPING_BARGAINING_TOTAL_SESSIONS, mode === 'replay')
    }
    const turn = await checkTurn(actor, sessionId, mode)

    const updateSet: Record<string, unknown> = {
      [`${field}.failedAttemptIds`]: [],
    }
    if (rubric) {
      updateSet[`${field}.lastRubric`] = {
        vocabulary: rubric.vocabulary,
        grammar: rubric.grammar,
        fluency: rubric.fluency,
        pronunciation: null,
        pronunciationStatus: 'unverified',
        decisionSource: rubric.decisionSource,
        recordedAt: new Date(),
      }
    }

    const result = await Progress.updateOne(
      {
        ...filter,
        [`${field}.lessonId`]: lessonId,
        [`${field}.attempt`]: turn.attempt,
        [`${field}.cursor`]: turn.cursor,
      },
      {
        $inc: { [`${field}.cursor`]: 1 },
        $addToSet: { [`${field}.completedSessionIds`]: sessionId },
        $set: updateSet,
      },
    )
    if (!result.modifiedCount) {
      const current = await Progress.findOne(filter).select(field).lean()
      const next = current?.[field]
      if (!next || next.attempt !== turn.attempt || next.cursor !== turn.cursor + 1) throw ApiError.conflict('Session changed; please refresh.')
      if (!turn.replay && next.cursor === SHOPPING_BARGAINING_TOTAL_SESSIONS) {
        await ProgressService.completeSpeakingLevel(actor.id, classId, levelId.toString(), xpReward)
      }
      return toPublicState(next, turn.replay || next.cursor === SHOPPING_BARGAINING_TOTAL_SESSIONS, turn.replay)
    }

    const nextCursor = turn.cursor + 1
    if (!turn.replay && nextCursor >= SHOPPING_BARGAINING_TOTAL_SESSIONS) {
      await ProgressService.completeSpeakingLevel(actor.id, classId, levelId.toString(), xpReward)
    }

    const current = await Progress.findOne(filter).select(field).lean()
    return toPublicState(current?.[field], turn.replay || nextCursor === SHOPPING_BARGAINING_TOTAL_SESSIONS, turn.replay)
  },
}
