import { randomUUID } from 'node:crypto'
import { Types } from 'mongoose'
import {
  HEALTH_DOCTOR_DATA,
  HEALTH_DOCTOR_LEVEL_ID,
} from '../curriculum/spoken-v2/health-and-doctor'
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
  hasCompletedDescribingPeople,
  publishedDescribingPeopleForStudent,
} from './describing-people-practice'

export const HEALTH_DOCTOR_RELEASE = `${HEALTH_DOCTOR_LEVEL_ID}-r1`
export const HEALTH_DOCTOR_TOTAL_SESSIONS = HEALTH_DOCTOR_DATA.sessions.length

type Actor = { id: string; schoolId?: string; role: string } | undefined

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

  // Backend-enforced progression: Level 1 MUST be completed before Level 2 unlocks or opens.
  const level1Release = await publishedDescribingPeopleForStudent(actor.id, actor.schoolId)
  if (!level1Release) {
    throw ApiError.forbidden('Class 5 Level 1 prerequisite is unavailable')
  }
  const existingProgress = await Progress.findOne({ studentId: actor.id, classId: grade._id })
    .select('levels describingPeoplePractice')
    .lean()
  if (!existingProgress || !hasCompletedDescribingPeople(existingProgress, level1Release)) {
    throw ApiError.forbidden('Complete Class 5 Level 1 — Describing People to unlock Level 2')
  }

  const level = await Level.findOne({
    classId: grade._id,
    number: 2,
    status: 'active',
    availability: 'PUBLISHED',
    $or: [{ requiredLevelId: level1Release.levelId }, { requiredLevelId: null }],
  })
    .select('_id title requiredLevelId')
    .lean()
  if (!level) {
    throw ApiError.forbidden('Class 5 Level 2 is not published yet')
  }

  const releases = await Lesson.find({
    levelId: level._id,
    status: 'active',
    'settings.studentPlayable': true,
    'settings.experienceId': HEALTH_DOCTOR_LEVEL_ID,
    'settings.spokenV2Release': HEALTH_DOCTOR_RELEASE,
  })
    .select('_id xpReward')
    .limit(2)
    .lean()
  if (releases.length !== 1) {
    throw ApiError.forbidden('Class 5 Level 2 lesson release is unavailable')
  }

  return {
    filter: {
      studentId: actor.id,
      classId: grade._id,
    },
    lessonId: releases[0]._id,
    levelId: level._id,
    level1Id: level1Release.levelId,
    classId: grade._id.toString(),
    xpReward: releases[0].xpReward,
  }
}

export function hasCompletedHealthDoctor(
  progress: Pick<IProgress, 'levels' | 'healthDoctorPractice'>,
  release: { lessonId: Types.ObjectId; levelId: Types.ObjectId },
) {
  const saved = progress.healthDoctorPractice
  return (
    !!saved?.lessonId?.equals(release.lessonId) &&
    saved.cursor >= HEALTH_DOCTOR_TOTAL_SESSIONS &&
    progress.levels.some(item => item.levelId.equals(release.levelId) && item.status === 'completed')
  )
}

export async function publishedHealthDoctorForStudent(studentId: string, schoolId: string) {
  try {
    return await scope({ id: studentId, schoolId, role: 'STUDENT' })
  } catch (error) {
    if (error instanceof ApiError && error.code === 'FORBIDDEN') return null
    throw error
  }
}

/** Check if Level 2 itself is published in DB (independent of whether a student finished Level 1). */
export async function isHealthDoctorPublishedInDb(classId: Types.ObjectId | string) {
  const level = await Level.findOne({
    classId,
    number: 2,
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
    'settings.experienceId': HEALTH_DOCTOR_LEVEL_ID,
    'settings.spokenV2Release': HEALTH_DOCTOR_RELEASE,
  })
    .select('_id')
    .lean()
  return release ? { levelId: level._id, lessonId: release._id } : null
}

function toPublicState(
  state: IProgress['healthDoctorPractice'],
  complete: boolean,
  replayMode: boolean,
) {
  const cursor = Math.max(0, Math.min(HEALTH_DOCTOR_TOTAL_SESSIONS, state?.cursor ?? 0))
  const session = HEALTH_DOCTOR_DATA.sessions[cursor] ?? null
  return {
    levelId: HEALTH_DOCTOR_LEVEL_ID,
    release: HEALTH_DOCTOR_RELEASE,
    cursor,
    total: HEALTH_DOCTOR_TOTAL_SESSIONS,
    complete,
    replayMode,
    replayCount: state?.replayCount ?? 0,
    attempt: state?.attempt ?? null,
    sessionId: session?.id ?? null,
    completedSessionIds: state?.completedSessionIds ?? [],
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
    .select('healthDoctorPractice healthDoctorReview levels')
    .lean()
  if (!doc) throw ApiError.forbidden('Student progress record unavailable')

  const isCompleted = hasCompletedHealthDoctor(doc, { lessonId, levelId })

  // Completed level uses isolated replay state so permanent completion & XP stay untouched.
  if (isCompleted || action === 'replay') {
    if (!isCompleted && action === 'replay') {
      throw ApiError.conflict('Complete Level 2 before starting replay mode')
    }
    if (action === 'replay') {
      const nextReplayCount = (doc.healthDoctorReview?.replayCount ?? 0) + 1
      const reviewState = {
        lessonId,
        started: new Date(),
        cursor: 0,
        attempt: randomUUID(),
        replayCount: nextReplayCount,
        failedAttemptIds: [],
        completedSessionIds: [],
      }
      await Progress.updateOne(
        { studentId: filter.studentId, classId: filter.classId },
        { $set: { healthDoctorReview: reviewState } },
      )
      return toPublicState(reviewState, true, true)
    }
    if (doc.healthDoctorReview?.lessonId?.equals(lessonId) && action === 'read') {
      return toPublicState(doc.healthDoctorReview, true, true)
    }
    return toPublicState(doc.healthDoctorPractice, true, false)
  }

  if (action === 'start' && !doc.healthDoctorPractice?.lessonId?.equals(lessonId)) {
    const fresh = {
      lessonId,
      started: new Date(),
      cursor: 0,
      attempt: randomUUID(),
      replayCount: 0,
      failedAttemptIds: [],
      completedSessionIds: [],
    }
    await Progress.updateOne(
      { studentId: filter.studentId, classId: filter.classId },
      { $set: { healthDoctorPractice: fresh } },
    )
    return toPublicState(fresh, false, false)
  }

  return toPublicState(doc.healthDoctorPractice, false, false)
}

async function checkTurn(actor: Actor, sessionId: string, mode: 'learning' | 'replay' = 'learning') {
  const state = await readState(actor, 'read')
  if (mode === 'replay' && !state.complete) {
    throw ApiError.conflict('Replay is only available after completing Level 2')
  }
  const activeReplay = mode === 'replay' || state.replayMode
  const expected = HEALTH_DOCTOR_DATA.sessions[state.cursor]
  if (!expected || expected.id !== sessionId) {
    throw ApiError.conflict('Lesson step changed; refresh to continue from your saved session')
  }
  return {
    id: `${HEALTH_DOCTOR_LEVEL_ID}:${activeReplay ? 'replay' : 'learn'}:${state.attempt ?? 'none'}`,
    cursor: state.cursor,
    step: { id: expected.id },
    attempt: state.attempt ?? '',
    replay: activeReplay,
  }
}

export const healthDoctorPractice = {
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
      update.$addToSet = { 'healthDoctorPractice.adaptiveSignals.struggledWords': { $each: signal.struggledWords.slice(0, 6) } }
    }
    const inc: Record<string, number> = {}
    if (signal.grammarIssue) inc['healthDoctorPractice.adaptiveSignals.grammarIssues'] = 1
    if (signal.hintUsed) inc['healthDoctorPractice.adaptiveSignals.totalHintsUsed'] = 1
    if (Object.keys(inc).length) update.$inc = inc
    if (!Object.keys(update).length) return
    await Progress.updateOne(
      { studentId: filter.studentId, classId: filter.classId, 'healthDoctorPractice.lessonId': lessonId },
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
    const field = turn.replay ? 'healthDoctorReview' : 'healthDoctorPractice'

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
    if (!turn.replay && nextCursor >= HEALTH_DOCTOR_TOTAL_SESSIONS) {
      // ProgressService.completeSpeakingLevel unlocks the next level ONLY if it is PUBLISHED.
      await ProgressService.completeSpeakingLevel(actor.id, classId, levelId.toString(), xpReward)
    }

    return readState(actor, 'read')
  },
}
