import { clinicRuntimeCertification } from '../scripts/class5-health-release-evidence'
import { randomUUID } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { env } from '../config/env'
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
import { hasCompletedDescribingPeople, publishedDescribingPeopleForStudent } from './describing-people-practice'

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

  const certification=clinicRuntimeCertification()
  if(!certification)throw ApiError.forbidden('Class 5 Level 2 classroom evidence is not approved')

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
    requiredLevelId: level1Release.levelId,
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
    'settings.healthDoctorCertification': 'approved-v2',
    'settings.clinicPackageDigest': certification.packageDigest,
    'settings.clinicEvidenceDigest': certification.evidenceDigest,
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
      levels: { $elemMatch: { levelId: level._id, status: { $in: ['unlocked', 'in-progress', 'completed'] } } },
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
  const certification=clinicRuntimeCertification()
  if(!certification)return null
  const level = await Level.findOne({
    classId,
    number: 2,
    status: 'active',
    availability: 'PUBLISHED',
  })
    .select('_id')
    .lean()
  if (!level) return null
  const releases = await Lesson.find({
    levelId: level._id,
    status: 'active',
    'settings.studentPlayable': true,
    'settings.experienceId': HEALTH_DOCTOR_LEVEL_ID,
    'settings.spokenV2Release': HEALTH_DOCTOR_RELEASE,
    'settings.healthDoctorCertification': 'approved-v2',
    'settings.clinicPackageDigest': certification.packageDigest,
    'settings.clinicEvidenceDigest': certification.evidenceDigest,
  })
    .select('_id')
    .limit(2)
    .lean()
  return releases.length===1 ? { levelId: level._id, lessonId: releases[0]._id } : null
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
  const { filter, lessonId, levelId, classId, xpReward: releasesXpReward } = await scope(actor)
  await ProgressService.getForStudent(filter.studentId, classId)

  const doc = await Progress.findOne({ studentId: filter.studentId, classId: filter.classId })
    .select('healthDoctorPractice healthDoctorReview levels')
    .lean()
  if (!doc) throw ApiError.forbidden('Student progress record unavailable')

  let isCompleted = hasCompletedHealthDoctor(doc, { lessonId, levelId })
  // Recover the final saved session after a transient failure in the existing
  // idempotent completion/XP transaction. No repeat answer or duplicate XP.
  if (!isCompleted && doc.healthDoctorPractice?.lessonId?.equals(lessonId) &&
      doc.healthDoctorPractice.cursor >= HEALTH_DOCTOR_TOTAL_SESSIONS) {
    await ProgressService.completeSpeakingLevel(filter.studentId, classId, levelId.toString(), releasesXpReward)
    isCompleted = true
  }

  // Completed level uses isolated replay cursor so permanent completion, XP, and history stay untouched!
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

  // Canonical first-time learning path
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
      { studentId: filter.studentId, classId: filter.classId, 'healthDoctorPractice.lessonId': { $ne: lessonId } },
      { $set: { healthDoctorPractice: fresh } },
    )
    return readState(actor, 'read')
  }

  return toPublicState(doc.healthDoctorPractice, false, false)
}

async function checkTurn(actor: Actor, sessionId: string, mode: 'learning' | 'replay' = 'learning') {
  const state = await readState(actor, 'read')
  if (mode === 'replay' && !state.complete) {
    throw ApiError.conflict('Replay is only available after completing Level 2')
  }
  const activeReplay = mode === 'replay'
  if (state.replayMode !== activeReplay || (state.complete && !activeReplay)) throw ApiError.conflict('Open the saved classroom or start replay from the journey map')
  const expected = HEALTH_DOCTOR_DATA.sessions[state.cursor]
  if (!expected || expected.id !== sessionId) {
    throw ApiError.conflict('Lesson step changed; refresh to continue from your saved session')
  }
  if (!state.attempt || !actor?.id) throw ApiError.conflict('Start the classroom before answering')
  return {
    id: `${HEALTH_DOCTOR_LEVEL_ID}:${actor.schoolId}:${actor.id}:${activeReplay ? 'replay' : 'learn'}:${state.attempt ?? 'none'}`,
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
  async receipt(actor: Actor, sessionId: string, mode: 'learning' | 'replay', rubric: {
    vocabulary: number
    grammar: number
    fluency: number | null
    decisionSource: string
  }) {
    const turn = await checkTurn(actor, sessionId, mode)
    return jwt.sign({
      scope: 'class5-health-feedback-v2', key: turn.id, cursor: turn.cursor, sessionId, rubric,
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
    const field = mode === 'replay' ? 'healthDoctorReview' : 'healthDoctorPractice'
    const doc = await Progress.findOne({ studentId: filter.studentId, classId: filter.classId })
      .select('healthDoctorPractice healthDoctorReview levels').lean()
    const saved = doc?.[field]
    if (!saved?.lessonId?.equals(lessonId) || !saved.attempt) throw ApiError.conflict('Resume the classroom first.')
    const key = `${HEALTH_DOCTOR_LEVEL_ID}:${actor.schoolId}:${actor.id}:${mode === 'replay' ? 'replay' : 'learn'}:${saved.attempt}`
    const requestedCursor = HEALTH_DOCTOR_DATA.sessions.findIndex(session => session.id === sessionId)
    let rubric: { vocabulary: number; grammar: number; fluency: number | null; decisionSource: string }
    try {
      if (typeof ticket !== 'string' || ticket.length > 4096) throw Error()
      const payload = jwt.verify(ticket, env.jwtSecret, { algorithms: ['HS256'] })
      if (typeof payload === 'string' || payload.scope !== 'class5-health-feedback-v2' ||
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
      if (mode === 'learning' && saved.cursor === HEALTH_DOCTOR_TOTAL_SESSIONS) {
        await ProgressService.completeSpeakingLevel(actor.id, classId, levelId.toString(), xpReward)
      }
      return toPublicState(saved, mode === 'replay' || saved.cursor === HEALTH_DOCTOR_TOTAL_SESSIONS, mode === 'replay')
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
      const current = await Progress.findOne({ studentId: filter.studentId, classId: filter.classId }).select(field).lean()
      const next = current?.[field]
      if (!next || next.attempt !== turn.attempt || next.cursor !== turn.cursor + 1) throw ApiError.conflict('Session changed; please refresh.')
      if (!turn.replay && next.cursor === HEALTH_DOCTOR_TOTAL_SESSIONS) {
        await ProgressService.completeSpeakingLevel(actor.id, classId, levelId.toString(), xpReward)
      }
      return toPublicState(next, turn.replay || next.cursor === HEALTH_DOCTOR_TOTAL_SESSIONS, turn.replay)
    }

    const nextCursor = turn.cursor + 1
    if (!turn.replay && nextCursor >= HEALTH_DOCTOR_TOTAL_SESSIONS) {
      await ProgressService.completeSpeakingLevel(actor.id, classId, levelId.toString(), xpReward)
    }

    const current = await Progress.findOne({ studentId: filter.studentId, classId: filter.classId }).select(field).lean()
    return toPublicState(current?.[field], turn.replay || nextCursor === HEALTH_DOCTOR_TOTAL_SESSIONS, turn.replay)
  },
}

