import { randomUUID } from 'node:crypto'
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
import { guidedTicket, verifyGuidedTicket } from './guided-classroom-access'
import {
  hasCompletedHealthDoctor,
  isHealthDoctorPublishedInDb,
} from './health-doctor-practice'

export const SHOPPING_BARGAINING_RELEASE = `${SHOPPING_BARGAINING_LEVEL_ID}-r1`
export const SHOPPING_BARGAINING_TOTAL_SESSIONS = SHOPPING_BARGAINING_DATA.sessions.length

type Actor = { id: string; schoolId?: string; role: string } | undefined

/** Check if Level 3 itself is published in DB (independent of a specific student's progress). */
export async function isShoppingBargainingPublishedInDb(classId: Types.ObjectId | string) {
  const level = await Level.findOne({
    classId,
    number: 3,
    status: 'active',
    availability: 'PUBLISHED',
  })
    .select('_id')
    .lean()
  if (!level) return null
  const release = await Lesson.findOne({
    levelId: level._id,
    status: 'active',
    'settings.studentPlayable': true,
    'settings.experienceId': SHOPPING_BARGAINING_LEVEL_ID,
    'settings.spokenV2Release': SHOPPING_BARGAINING_RELEASE,
  })
    .select('_id')
    .lean()
  return release ? { levelId: level._id, lessonId: release._id } : null
}

async function scope(actor: Actor) {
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
    status: 'active',
    availability: 'PUBLISHED',
    $or: [{ requiredLevelId: level2Published.levelId }, { requiredLevelId: null }],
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
  })
    .select('_id xpReward')
    .limit(2)
    .lean()
  if (releases.length !== 1) {
    throw ApiError.forbidden('Class 5 Level 3 lesson release is unavailable')
  }

  return {
    filter: {
      studentId: actor.id,
      classId: grade._id,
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
  const { filter, lessonId, levelId, classId } = await scope(actor)
  await ProgressService.getForStudent(filter.studentId, classId)

  const doc = await Progress.findOne({ studentId: filter.studentId, classId: filter.classId })
    .select('shoppingBargainingPractice shoppingBargainingReview levels')
    .lean()
  if (!doc) throw ApiError.forbidden('Student progress record unavailable')

  const isCompleted = hasCompletedShoppingBargaining(doc, { lessonId, levelId })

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
        { studentId: filter.studentId, classId: filter.classId },
        { $set: { shoppingBargainingReview: reviewState } },
      )
      return toPublicState(reviewState, true, true)
    }
    if (doc.shoppingBargainingReview?.lessonId?.equals(lessonId) && action === 'read') {
      return toPublicState(doc.shoppingBargainingReview, true, true)
    }
    return toPublicState(doc.shoppingBargainingPractice, true, false)
  }

  if (action === 'start' && !doc.shoppingBargainingPractice?.lessonId?.equals(lessonId)) {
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
    await Progress.updateOne(
      { studentId: filter.studentId, classId: filter.classId },
      { $set: { shoppingBargainingPractice: fresh } },
    )
    return toPublicState(fresh, false, false)
  }

  return toPublicState(doc.shoppingBargainingPractice, false, false)
}

async function checkTurn(actor: Actor, sessionId: string, mode: 'learning' | 'replay' = 'learning') {
  const state = await readState(actor, 'read')
  if (mode === 'replay' && !state.complete) {
    throw ApiError.conflict('Replay is only available after completing Level 3')
  }
  const activeReplay = mode === 'replay' || state.replayMode
  const expected = SHOPPING_BARGAINING_DATA.sessions[state.cursor]
  if (!expected || expected.id !== sessionId) {
    throw ApiError.conflict('Lesson step changed; refresh to continue from your saved session')
  }
  return {
    id: `${SHOPPING_BARGAINING_LEVEL_ID}:${activeReplay ? 'replay' : 'learn'}:${state.attempt ?? 'none'}`,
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
      { studentId: filter.studentId, classId: filter.classId, 'shoppingBargainingPractice.lessonId': lessonId },
      update,
    )
  },
  async receipt(actor: Actor, sessionId: string, mode: 'learning' | 'replay' = 'learning') {
    const turn = await checkTurn(actor, sessionId, mode)
    return guidedTicket(turn, 'accepted')
  },
  async acknowledge(
    actor: Actor,
    sessionId: string,
    ticket: unknown,
    mode: 'learning' | 'replay' = 'learning',
    rubric?: {
      vocabulary: number
      grammar: number
      fluency: number | null
      decisionSource: string
    },
  ) {
    if (!actor) throw ApiError.forbidden()
    const turn = await checkTurn(actor, sessionId, mode)
    verifyGuidedTicket(turn, ticket, ['accepted'])
    const { filter, lessonId, levelId, classId, xpReward } = await scope(actor)
    const field = turn.replay ? 'shoppingBargainingReview' : 'shoppingBargainingPractice'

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
        studentId: filter.studentId,
        classId: filter.classId,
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
      throw ApiError.conflict('Session already updated; please refresh.')
    }

    const nextCursor = turn.cursor + 1
    if (!turn.replay && nextCursor >= SHOPPING_BARGAINING_TOTAL_SESSIONS) {
      // Unlocks Level 4 ONLY if Level 4 itself is PUBLISHED in MongoDB.
      await ProgressService.completeSpeakingLevel(actor.id, classId, levelId.toString(), xpReward)
    }

    return readState(actor, 'read')
  },
}
