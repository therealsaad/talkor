import { randomUUID } from 'node:crypto'
import { Types } from 'mongoose'
import {
  DESCRIBING_PEOPLE_DATA,
  DESCRIBING_PEOPLE_LEVEL_ID,
} from '../curriculum/spoken-v2/describing-people'
import { CurriculumClass } from '../models/CurriculumClass'
import { Lesson } from '../models/Lesson'
import { Level } from '../models/Level'
import { School } from '../models/School'
import { Student } from '../models/Student'
import { Progress, type IProgress } from '../models/Progress'
import { ApiError } from '../utils/ApiError'
import { ProgressService } from './progress.service'
import { guidedTicket, verifyGuidedTicket } from './guided-classroom-access'

export const DESCRIBING_PEOPLE_RELEASE = `${DESCRIBING_PEOPLE_LEVEL_ID}-r1`
export const DESCRIBING_PEOPLE_TOTAL_SESSIONS = DESCRIBING_PEOPLE_DATA.sessions.length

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
  if (!student || !school || !grade) throw ApiError.forbidden('Class 5 curriculum is not enabled for this student')

  const level = await Level.findOne({
    classId: grade._id,
    number: 1,
    status: 'active',
    availability: 'PUBLISHED',
    requiredLevelId: null,
  })
    .select('_id title')
    .lean()
  if (!level) throw ApiError.forbidden('Class 5 Level 1 is not published yet')

  const releases = await Lesson.find({
    levelId: level._id,
    status: 'active',
    'settings.studentPlayable': true,
    'settings.experienceId': DESCRIBING_PEOPLE_LEVEL_ID,
    'settings.spokenV2Release': DESCRIBING_PEOPLE_RELEASE,
  })
    .select('_id xpReward')
    .limit(2)
    .lean()
  if (releases.length !== 1) throw ApiError.forbidden('Class 5 Level 1 lesson release is unavailable')

  return {
    filter: {
      studentId: actor.id,
      classId: grade._id,
      levels: { $elemMatch: { levelId: level._id, status: { $in: ['unlocked', 'in-progress', 'completed'] } } },
    },
    lessonId: releases[0]._id,
    levelId: level._id,
    classId: grade._id.toString(),
    xpReward: releases[0].xpReward,
  }
}

export function hasCompletedDescribingPeople(
  progress: Pick<IProgress, 'levels' | 'describingPeoplePractice'>,
  release: { lessonId: Types.ObjectId; levelId: Types.ObjectId },
) {
  const saved = progress.describingPeoplePractice
  return (
    !!saved?.lessonId?.equals(release.lessonId) &&
    saved.cursor >= DESCRIBING_PEOPLE_TOTAL_SESSIONS &&
    progress.levels.some(item => item.levelId.equals(release.levelId) && item.status === 'completed')
  )
}

export async function publishedDescribingPeopleForStudent(studentId: string, schoolId: string) {
  try {
    return await scope({ id: studentId, schoolId, role: 'STUDENT' })
  } catch (error) {
    if (error instanceof ApiError && error.code === 'FORBIDDEN') return null
    throw error
  }
}

function toPublicState(
  state: IProgress['describingPeoplePractice'],
  complete: boolean,
  replayMode: boolean,
) {
  const cursor = Math.max(0, Math.min(DESCRIBING_PEOPLE_TOTAL_SESSIONS, state?.cursor ?? 0))
  const session = DESCRIBING_PEOPLE_DATA.sessions[cursor] ?? null
  return {
    levelId: DESCRIBING_PEOPLE_LEVEL_ID,
    release: DESCRIBING_PEOPLE_RELEASE,
    cursor,
    total: DESCRIBING_PEOPLE_TOTAL_SESSIONS,
    complete,
    replayMode,
    replayCount: state?.replayCount ?? 0,
    attempt: state?.attempt ?? null,
    sessionId: session?.id ?? null,
    completedSessionIds: state?.completedSessionIds ?? [],
    failedAttempts: state?.failedAttemptIds?.length ?? 0,
    adaptiveSignals: state?.adaptiveSignals ?? {
      struggledWords: [],
      comparativeIssues: 0,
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
    .select('describingPeoplePractice describingPeopleReview levels')
    .lean()
  if (!doc) throw ApiError.forbidden('Student progress record unavailable')

  const isCompleted = hasCompletedDescribingPeople(doc, { lessonId, levelId })

  // Completed level uses isolated replay cursor so permanent completion, XP, and history stay untouched!
  if (isCompleted || action === 'replay') {
    if (!isCompleted && action === 'replay') {
      throw ApiError.conflict('Complete Level 1 before starting replay mode')
    }
    if (action === 'replay') {
      const nextReplayCount = (doc.describingPeopleReview?.replayCount ?? 0) + 1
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
        { $set: { describingPeopleReview: reviewState } },
      )
      return toPublicState(reviewState, true, true)
    }
    if (doc.describingPeopleReview?.lessonId?.equals(lessonId) && action === 'read') {
      return toPublicState(doc.describingPeopleReview, true, true)
    }
    return toPublicState(doc.describingPeoplePractice, true, false)
  }

  // Canonical first-time learning path
  if (action === 'start' && !doc.describingPeoplePractice?.lessonId?.equals(lessonId)) {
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
      { $set: { describingPeoplePractice: fresh } },
    )
    return toPublicState(fresh, false, false)
  }

  return toPublicState(doc.describingPeoplePractice, false, false)
}

async function checkTurn(actor: Actor, sessionId: string, mode: 'learning' | 'replay' = 'learning') {
  const state = await readState(actor, 'read')
  if (mode === 'replay' && !state.complete) {
    throw ApiError.conflict('Replay is only available after completing Level 1')
  }
  const activeReplay = mode === 'replay' || state.replayMode
  const expected = DESCRIBING_PEOPLE_DATA.sessions[state.cursor]
  if (!expected || expected.id !== sessionId) {
    throw ApiError.conflict('Lesson step changed; refresh to continue from your saved session')
  }
  return {
    id: `${DESCRIBING_PEOPLE_LEVEL_ID}:${activeReplay ? 'replay' : 'learn'}:${state.attempt ?? 'none'}`,
    cursor: state.cursor,
    step: { id: expected.id },
    attempt: state.attempt ?? '',
    replay: activeReplay,
  }
}

export const describingPeoplePractice = {
  readState,
  checkTurn,
  async recordAdaptiveSignal(
    actor: Actor,
    mode: 'learning' | 'replay',
    signal: { struggledWords?: string[]; comparativeIssue?: boolean; hintUsed?: boolean },
  ) {
    if (!actor || mode === 'replay') return
    const { filter, lessonId } = await scope(actor)
    const update: Record<string, unknown> = {}
    if (signal.struggledWords?.length) {
      update.$addToSet = { 'describingPeoplePractice.adaptiveSignals.struggledWords': { $each: signal.struggledWords.slice(0, 6) } }
    }
    const inc: Record<string, number> = {}
    if (signal.comparativeIssue) inc['describingPeoplePractice.adaptiveSignals.comparativeIssues'] = 1
    if (signal.hintUsed) inc['describingPeoplePractice.adaptiveSignals.totalHintsUsed'] = 1
    if (Object.keys(inc).length) update.$inc = inc
    if (!Object.keys(update).length) return
    await Progress.updateOne(
      { studentId: filter.studentId, classId: filter.classId, 'describingPeoplePractice.lessonId': lessonId },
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
    const field = turn.replay ? 'describingPeopleReview' : 'describingPeoplePractice'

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
    if (!turn.replay && nextCursor >= DESCRIBING_PEOPLE_TOTAL_SESSIONS) {
      await ProgressService.completeSpeakingLevel(actor.id, classId, levelId.toString(), xpReward)
    }

    return readState(actor, 'read')
  },
}
