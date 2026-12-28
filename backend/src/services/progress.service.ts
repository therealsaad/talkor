// TALKORA_CLASS1_STUDENT_DEMO_ROUTE_V1
import mongoose, {
  Types,
  type ClientSession,
} from 'mongoose'

import {
  Activity,
} from '../models/Activity'

import {
  Lesson,
} from '../models/Lesson'

import {
  Level,
} from '../models/Level'

import {
  ActivityAttempt,
} from '../models/ActivityAttempt'

import {
  Progress,
  IProgress,
  ILevelProgress,
} from '../models/Progress'

import {
  LearningEvent,
} from '../models/LearningEvent'

import {
  MistakeRecord,
} from '../models/MistakeRecord'

import { StudentMemory } from '../models/StudentMemory'

import {
  ApiError,
} from '../utils/ApiError'

import {
  AchievementService,
} from './achievement.service'

import {
  CurriculumAccessService,
} from './curriculum-access.service'
import { KG_CURRICULUM_VERSION } from './kg-pilot-access'
import { isMissingKGPilotPicture } from './kg-pilot-presentation'
import {
  CLASS1_DEMO_ACTIVITY_FILTER,
  CLASS1_DEMO_LESSON_FILTER,
  CLASS1_DEMO_VERSION,
  preferClass1FirstDayLesson,
} from './class1-demo-access'

import {
  areRequiredActivitiesComplete,
} from './progress-completion'
/* =========================================================
   HELPERS
   ========================================================= */

function normalize(
  value: string,
): string {
  return value
    .trim()
    .toLowerCase()
    .replace(
      /\s+/g,
      ' ',
    )
}

/* =========================================================
   SCORE
   ========================================================= */

/**
 * Deterministic backend-owned score.
 *
 * Frontend never supplies correctness.
 */
function computeScore(input: {
  correct: boolean

  attemptNumber: number

  timeTakenMs: number

  expectedSeconds: number

  hintsUsed: number
}): number {
  if (!input.correct) {
    return 0
  }

  let score =
    100

  /* =======================================================
     ATTEMPTS

     Small penalty only.
     ======================================================= */

  score -=
    Math.min(
      30,
      (
        input.attemptNumber -
        1
      ) *
        10,
    )

  /* =======================================================
     TIME

     Slow students must not be heavily punished.
     ======================================================= */

  const expectedMs =
    Math.max(
      1,
      input.expectedSeconds,
    ) *
    1000

  const overTimeRatio =
    input.timeTakenMs /
    expectedMs

  if (
    overTimeRatio >
    1.5
  ) {
    score -=
      Math.min(
        15,
        Math.round(
          (
            overTimeRatio -
            1.5
          ) *
            10,
        ),
      )
  }

  /* =======================================================
     HINTS
     ======================================================= */

  score -=
    Math.min(
      15,
      input.hintsUsed *
        5,
    )

  /*
   * Correct answer always keeps meaningful credit.
   */
  return Math.max(
    40,
    Math.round(
      score,
    ),
  )
}

/* =========================================================
   XP
   ========================================================= */

function xpForScore(
  baseXp: number,
  score: number,
): number {
  return Math.max(
    0,
    Math.round(
      baseXp *
        (
          score /
          100
        ),
    ),
  )
}

function computeDailyStreak(
  previousStreak: number,
  previousLastActivityAt?: Date | null,
  now = new Date(),
): number {
  if (!previousLastActivityAt) {
    return 1
  }

  const previousDate = new Date(previousLastActivityAt)
  const previousDay = new Date(previousDate.getFullYear(), previousDate.getMonth(), previousDate.getDate())
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const diffDays = Math.round((today.getTime() - previousDay.getTime()) / (1000 * 60 * 60 * 24))

  if (diffDays <= 0) {
    return Math.max(1, previousStreak)
  }

  if (diffDays === 1) {
    return previousStreak + 1
  }

  return 1
}

/* =========================================================
   STUDENT CLASS SECURITY
   ========================================================= */

/**
 * Resolve the student's real curriculum class.
 *
 * IMPORTANT:
 *
 * We do NOT trust classId from the client.
 *
 * Student:
 *   JWT studentId
 *       ↓
 *   Student.grade
 *       ↓
 *   CurriculumClass.grade
 *
 * This is the authoritative curriculum class.
 */
async function resolveStudentCurriculumClass(
  studentId: string,
) {
  return CurriculumAccessService.context(studentId)
}

/* =========================================================
   ASSERT CLASS OWNERSHIP
   ========================================================= */

async function assertStudentClass(
  studentId: string,
  requestedClassId: string,
) {
  const context = await resolveStudentCurriculumClass(studentId)
  const { curriculumClass } = context

  if (
    curriculumClass._id.toString() !==
    requestedClassId
  ) {
    throw ApiError.businessRule(
      'You cannot access another class curriculum.',
    )
  }

  return context
}

/* =========================================================
   PROGRESS SERVICE
   ========================================================= */


type SubmitAttemptInput = {
  studentId: string
  activityId: string
  answer: string
  startedAt: Date
  hintsUsed: number
  idempotencyKey?: string
  evaluation?: { score: number; feedback?: string }
}

function isMongoDuplicateKeyError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const value = error as { code?: number; writeErrors?: Array<{ code?: number }> }
  return value.code === 11000 || Boolean(value.writeErrors?.some((item) => item.code === 11000))
}

function isMongoTransactionUnsupported(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const value = error as { code?: number; codeName?: string; message?: string }
  return value.code === 20 || value.codeName === 'IllegalOperation' ||
    /transactions are not supported|Transaction numbers are only allowed/i.test(value.message || '')
}

export const ProgressService = {
  /* =======================================================
     ENSURE PROGRESS
     ======================================================= */

  /**
   * Ensures one Progress document exists for:
   *
   * student + their REAL curriculum class.
   *
   * Also synchronizes newly published levels into an
   * existing progress document without destroying history.
   */
  async ensureProgress(
    studentId: string,
    classId: string,
    session?: ClientSession,
  ): Promise<
    mongoose.Document &
      IProgress
  > {
    /* =====================================================
       GRADE SECURITY
       ===================================================== */

    const access =
      await assertStudentClass(
        studentId,
        classId,
      )
    const { curriculumClass, isKGPilot, isClass1Demo } = access
    const isDraftPilot = isKGPilot || isClass1Demo
    const levelStatus = isDraftPilot ? 'draft' : 'active'

    /* =====================================================
       PUBLISHED LEVELS OR THE EXACT ALLOWLISTED KG PILOT
       ===================================================== */

    const levels =
      await Level.find({
        classId:
          curriculumClass._id,

        ...(isKGPilot
          ? {
              curriculumVersion: KG_CURRICULUM_VERSION,
              status: 'draft',
              availability: 'UPCOMING',
            }
          : isClass1Demo
            ? {
                curriculumVersion: CLASS1_DEMO_VERSION,
                number: 1,
                status: 'draft',
                availability: 'UPCOMING',
              }
            : {
                status: 'active',
                availability: 'PUBLISHED',
              }),
      })
        .sort({
          order: 1,
        })
        .session(session ?? null)
        .lean()

    if (
      levels.length ===
      0
    ) {
      throw ApiError.businessRule(
      isKGPilot
        ? 'No KG pilot curriculum is available for this account.'
        : isClass1Demo
          ? 'No approved Class 1 demo curriculum is available for this account.'
          : 'No published curriculum is available for this class.',
      )
    }

    /* =====================================================
       FIRST-TIME PROGRESS SHAPE
       ===================================================== */

    const initialLevels:
      ILevelProgress[] =
      levels.map(
        (
          level,
        ) => ({
          levelId:
            level._id,

          // Any level made available to the student's class is accessible without staff approval
          status:
            'unlocked',

          lessons:
            [],

          accuracy:
            0,

          totalTimeMs:
            0,

          unlockedAt:
            new Date(),
        }),
      )

    const curriculumVersion =
      levels[0]
        ?.curriculumVersion ||
      'legacy'

    let progress:
      | (
          mongoose.Document &
          IProgress
        )
      | null =
      null

    try {
      progress =
        await Progress.findOneAndUpdate(
          {
            studentId,

            classId:
              curriculumClass._id,
          },

          {
            $setOnInsert: {
              studentId,

              classId:
                curriculumClass._id,

              curriculumVersion,

              levels:
                initialLevels,

              xp:
                0,

              stars:
                0,

              streak:
                0,
            },
          },

          {
            upsert:
              true,

            new:
              true,

            runValidators:
              true,
            session: session ?? undefined,
          },
        ) as
          | (
              mongoose.Document &
              IProgress
            )
          | null
    } catch (
      error
    ) {
      /*
       * Concurrent ensureProgress requests may race.
       */
      if (
        session ||
        (
          error as {
            code?: number
          }
        ).code !==
        11000
      ) {
        throw error
      }

      progress =
        await Progress.findOne(
          {
            studentId,

            classId:
              curriculumClass._id,
          },
        ).session(session ?? null)

      if (
        !progress
      ) {
        throw error
      }
    }

    if (
      !progress
    ) {
      throw new Error(
        'Progress could not be initialized',
      )
    }

    /* =====================================================
       SYNCHRONIZE PUBLISHED CURRICULUM

       Preserve:
       - XP
       - attempts
       - completed lessons
       - completed units
       - unlock dates

       Add only newly published levels.
       ===================================================== */

    let changed =
      false

    for (
      let index = 0;
      index <
      levels.length;
      index += 1
    ) {
      const level =
        levels[index]

      if (!level) {
        continue
      }

      const exists =
        progress.levels.some(
          (
            item,
          ) =>
            item.levelId.toString() ===
            level._id.toString(),
        )

      if (exists) {
        continue
      }

      progress.levels.push(
        {
          levelId:
            level._id,

          status:
            'unlocked',

          lessons:
            [],

          accuracy:
            0,

          totalTimeMs:
            0,

          unlockedAt:
            new Date(),
        },
      )

      changed =
        true
    }

    const lessonCandidates = await Lesson.find({
      levelId: { $in: levels.map((level) => level._id) },
      ...(isClass1Demo ? CLASS1_DEMO_LESSON_FILTER : { status: levelStatus }),
      ...(curriculumClass.grade===1?{'settings.spokenV2Release':{$exists:false}}:{}),
    })
      .select('_id levelId settings')
      .session(session ?? null)
      .lean()
    // Keep archived/v2 learner records intact. A complete v3 lesson becomes
    // the only current teaching goal; historic IDs remain in their old lesson.
    const activeLessons = isClass1Demo
      ? preferClass1FirstDayLesson(lessonCandidates)
      : lessonCandidates
    const activeActivities = activeLessons.length
      ? await Activity.find({
          lessonId: { $in: activeLessons.map((lesson) => lesson._id) },
          ...(isClass1Demo ? CLASS1_DEMO_ACTIVITY_FILTER : { status: levelStatus }),
        })
          .select('_id lessonId required core type content')
          .session(session ?? null)
          .lean()
      : []
    const activeIdsByLesson = new Map<string, Set<string>>()
    const requiredIdsByLesson = new Map<string, string[]>()
    const lessonsByLevel = new Map<string, typeof activeLessons>()

    for (const lesson of activeLessons) {
      const levelId = lesson.levelId.toString()
      const levelLessons = lessonsByLevel.get(levelId) || []
      levelLessons.push(lesson)
      lessonsByLevel.set(levelId, levelLessons)
    }

    for (const activity of activeActivities) {
      const lessonId = activity.lessonId.toString()
      const activityId = activity._id.toString()
      const activeIds = activeIdsByLesson.get(lessonId) || new Set<string>()
      activeIds.add(activityId)
      activeIdsByLesson.set(lessonId, activeIds)

      if (activity.required !== false && activity.core !== false &&
        !(isKGPilot && isMissingKGPilotPicture(activity))) {
        const requiredIds = requiredIdsByLesson.get(lessonId) || []
        requiredIds.push(activityId)
        requiredIdsByLesson.set(lessonId, requiredIds)
      }
    }

    let previousLevelsComplete = true
    // A missing or unapproved level is a hard stop. Never skip from
    // published Level 1 directly to Level 3 merely because Level 2 is draft.
    let expectedLevelNumber = 1
    for (const level of levels) {
      if (!isDraftPilot && level.number !== expectedLevelNumber) previousLevelsComplete = false
      expectedLevelNumber = level.number + 1
      const levelProgress = progress.levels.find(
        (item) => item.levelId.toString() === level._id.toString(),
      )
      if (!levelProgress) continue

      const levelLessons = lessonsByLevel.get(level._id.toString()) || []
      let levelComplete = levelLessons.length > 0

      for (const lesson of levelLessons) {
        const lessonId = lesson._id.toString()
        const lessonProgress = levelProgress.lessons.find(
          (item) => item.lessonId.toString() === lessonId,
        )
        const activeIds = activeIdsByLesson.get(lessonId) || new Set<string>()
        const requiredIds = requiredIdsByLesson.get(lessonId) || []
        const oldCompletedIds = lessonProgress?.completedActivityIds || []
        const seenActivityIds = new Set<string>()
        const prunedCompletedIds = oldCompletedIds.filter((id) => {
          const activityId = id.toString()
          if (!activeIds.has(activityId) || seenActivityIds.has(activityId)) {
            return false
          }
          seenActivityIds.add(activityId)
          return true
        })
        const prunedSet = new Set(prunedCompletedIds.map((id) => id.toString()))

        if (lessonProgress && prunedCompletedIds.length !== oldCompletedIds.length) {
          lessonProgress.completedActivityIds = prunedCompletedIds
          changed = true
        }

        // An empty placeholder lesson is not mastered merely because [].every() is true.
        const lessonComplete = requiredIds.length > 0 && areRequiredActivitiesComplete(requiredIds, prunedSet)
        if (lessonProgress && lessonProgress.completed !== lessonComplete) {
          lessonProgress.completed = lessonComplete
          changed = true
        }
        if (lessonProgress && lessonComplete && !lessonProgress.completedAt) {
          lessonProgress.completedAt = new Date()
          changed = true
        } else if (lessonProgress && !lessonComplete && lessonProgress.completedAt) {
          lessonProgress.completedAt = undefined
          changed = true
        }
        if (!lessonProgress || !lessonComplete) levelComplete = false
      }

      if (levelComplete) {
        if (levelProgress.status !== 'completed') {
          levelProgress.status = 'completed'
          changed = true
        }
        if (!levelProgress.completedAt) {
          levelProgress.completedAt = new Date()
          changed = true
        }
      } else if (levelProgress.status === 'completed' && levelProgress.completedAt) {
        /*
          Verified completions are immutable for reporting.
          Curriculum sync may add new required activities, but must never
          demote status or clear completedAt — that would erase school/teacher history.
        */
      } else {
        const nextStatus: 'locked' | 'unlocked' | 'in-progress' =
          previousLevelsComplete
            ? levelProgress.status === 'in-progress'
              ? 'in-progress'
              : 'unlocked'
            : 'locked'
        if (levelProgress.status !== nextStatus) {
          levelProgress.status = nextStatus
          changed = true
        }
        if (levelProgress.completedAt) {
          levelProgress.completedAt = undefined
          changed = true
        }
        if (nextStatus === 'unlocked' && !levelProgress.unlockedAt) {
          levelProgress.unlockedAt = new Date()
          changed = true
        }
      }

      previousLevelsComplete =
        previousLevelsComplete &&
        (levelComplete || (levelProgress.status === 'completed' && !!levelProgress.completedAt))
    }

    /* =====================================================
       CURRICULUM VERSION
       ===================================================== */

    if (
      progress.curriculumVersion !==
      curriculumVersion
    ) {
      progress.curriculumVersion =
        curriculumVersion

      changed =
        true
    }

    if (changed) {
      await progress.save(session ? { session } : undefined)
    }

    return progress
  },

  /* =======================================================
     STUDENT PROGRESS
     ======================================================= */

  async getForStudent(
    studentId: string,
    classId: string,
  ) {
    return this.ensureProgress(
      studentId,
      classId,
    )
  },

  /* =======================================================
     ASSERT LEVEL ACCESS
     ======================================================= */

  async assertLevelAccessible(
    studentId: string,
    classId: string,
    levelId: string,
    session?: ClientSession,
  ) {
    const { isKGPilot, isClass1Demo } = await CurriculumAccessService.context(studentId)
    /*
     * ensureProgress already guarantees grade/class access.
     */
    const progress =
      await this.ensureProgress(
        studentId,
        classId,
        session,
      )

    /* =====================================================
       LEVEL MUST BELONG TO THE SAME CLASS AND BE PUBLISHED
       ===================================================== */

    const level =
      await Level.findOne({
        _id:
          levelId,

        classId,

        ...(isKGPilot
          ? {
              curriculumVersion: KG_CURRICULUM_VERSION,
              status: 'draft',
              availability: 'UPCOMING',
            }
          : isClass1Demo
            ? {
                curriculumVersion: CLASS1_DEMO_VERSION,
                number: 1,
                status: 'draft',
                availability: 'UPCOMING',
              }
            : {
                status: 'active',
                availability: 'PUBLISHED',
              }),
      })
        .select(
          '_id',
        )
        .session(session ?? null)
        .lean()

    if (!level) {
      throw ApiError.businessRule(
        'This unit is not available for your class.',
      )
    }

    // The student's previous verified level must already have been completed.
    // Never create/unlock progress from a direct lesson URL or API call.
    const levelProgress = progress.levels.find((entry) => entry.levelId.toString() === levelId)
    if (!levelProgress || levelProgress.status === 'locked') {
      throw ApiError.businessRule('Finish the previous published level before starting this lesson.')
    }

    return progress
  },

  /* =======================================================
     SUBMIT ATTEMPT
     ======================================================= */

  /**
   * Processes one activity attempt:
   *
   * access
   * → evaluate
   * → persist idempotently
   * → progress
   * → events
   * → mistakes
   * → achievements
   */
  async submitAttempt(input: SubmitAttemptInput) {
    // Attempt, progress, events, mistakes, memory and achievements commit as
    // one unit. Mongo retries write conflicts; the outer loop retries unique
    // attemptNumber collisions after another replica commits first.
    for (let collision = 0; collision < 6; collision += 1) {
      const session = await mongoose.startSession()
      try {
        let result: any
        try {
          await session.withTransaction(async () => {
            result = await this._submitAttemptInTransaction(input, session)
          }, {
            readConcern: { level: 'snapshot' },
            writeConcern: { w: 'majority' },
            readPreference: 'primary',
          })
          if (result === undefined) throw new Error('Progress transaction returned no result')
          return result
        } catch (error) {
          // Standalone MongoDB is retained for local/test compatibility only.
          // Production must use a replica-set/sharded deployment that supports
          // transactions so an attempt can never commit without its progress.
          if (isMongoTransactionUnsupported(error) && process.env.NODE_ENV !== 'production') {
            return this._submitAttemptInTransaction(input)
          }
          if (isMongoDuplicateKeyError(error)) {
            if (input.idempotencyKey) {
              const existing = await ActivityAttempt.findOne({
                studentId: input.studentId,
                idempotencyKey: input.idempotencyKey,
              }).lean()
              if (existing) {
                const progress = await Progress.findOne({
                  studentId: input.studentId,
                  classId: existing.classId,
                })
                if (!progress) throw new Error('Committed attempt is missing its progress document')
                return {
                  attempt: existing,
                  progress,
                  alreadyProcessed: true,
                  xpAwarded: 0,
                  score: existing.score,
                }
              }
            }
            if (collision < 5) continue
          }
          throw error
        }
      } finally {
        await session.endSession()
      }
    }
    throw ApiError.conflict('Progress is busy; retry this attempt with the same idempotency key.')
  },

  async _submitAttemptInTransaction(input: SubmitAttemptInput, session?: ClientSession) {
    /* =====================================================
       ACTIVITY GRADE SECURITY
       ===================================================== */

    const activityAccess = await CurriculumAccessService.assertActivity(
      input.studentId,
      input.activityId,
    )
    if (activityAccess.isClass2DraftAcceptance) throw ApiError.forbidden('Unreviewed Class 2 rehearsal cannot award progress, marks or XP')
    if (activityAccess.activity.activityKey?.startsWith('class2-l01-v1-') &&
        (!input.evaluation || !input.idempotencyKey?.startsWith('conversation:'))) {
      throw ApiError.forbidden('Class 2 learning is assessed through the authenticated voice and playback flow')
    }

    const activity =
      await Activity.findById(
        input.activityId,
      )
        .select(
          '+answer +answerConfig',
        )
        .session(session ?? null)

    if (
      !activity ||
      activity.status !==
        (activityAccess.isKGPilot || activityAccess.isClass1Demo ? 'draft' : 'active')
    ) {
      throw ApiError.notFound(
        'Activity not found',
      )
    }

    const lesson =
      await Lesson.findById(
        activity.lessonId,
      ).session(session ?? null)

    if (!lesson) {
      throw ApiError.notFound(
        'Lesson not found',
      )
    }

    const level =
      await Level.findById(
        lesson.levelId,
      ).session(session ?? null)

    if (!level) {
      throw ApiError.notFound(
        'Level not found',
      )
    }

    /* =====================================================
       LEVEL LOCKING
       ===================================================== */

    await this.assertLevelAccessible(
      input.studentId,

      level.classId.toString(),

      level._id.toString(),
      session,
    )

    /* =====================================================
       IDEMPOTENCY
       ===================================================== */

    if (
      input.idempotencyKey
    ) {
      const existing =
        await ActivityAttempt.findOne(
          {
            studentId:
              input.studentId,

            idempotencyKey:
              input.idempotencyKey,
          },
        ).session(session ?? null)

      if (existing) {
        const progress =
          await this.ensureProgress(
            input.studentId,

            level.classId.toString(),
            session,
          )

        return {
          attempt:
            existing,

          progress,

          alreadyProcessed:
            true,

          xpAwarded:
            0,

          score:
            existing.score,
        }
      }
    }

    /* =====================================================
       SAFE TIMING
       ===================================================== */

    const submittedAt =
      new Date()

    const timeTakenMs =
      Math.max(
        0,

        submittedAt.getTime() -
          input.startedAt.getTime(),
      )

    const MIN_PLAUSIBLE_MS =
      300

    const safeTimeTakenMs =
      Math.max(
        MIN_PLAUSIBLE_MS,

        timeTakenMs,
      )

    /* =====================================================
       ANSWER EVALUATION
       ===================================================== */

    const normalizedAnswer =
      normalize(
        input.answer,
      )

    const expectedAnswer =
      activity.answer
        ? normalize(
            activity.answer,
          )
        : undefined

    const hasExternalEvaluation =
      Boolean(
        input.evaluation,
      )

    /*
     * AI / pronunciation/open-ended activities should arrive
     * with an evaluation score.
     *
     * Fixed-answer activities use backend answer data.
     */
    const correct =
      input.evaluation
        ? input.evaluation
            .score >= 70
        : expectedAnswer !==
            undefined
          ? normalizedAnswer ===
            expectedAnswer
          : false

    /* =====================================================
       ATTEMPT NUMBER
       ===================================================== */

    const attemptNumber =
      (
        await ActivityAttempt.countDocuments(
          {
            studentId:
              input.studentId,

            activityId:
              activity._id,
          },
        ).session(session ?? null)
      ) +
      1

    /* =====================================================
       SCORE
       ===================================================== */

    const score =
      hasExternalEvaluation &&
      input.evaluation
        ? Math.max(
            0,

            Math.min(
              100,

              Math.round(
                input.evaluation
                  .score,
              ),
            ),
          )
        : computeScore(
            {
              correct,

              attemptNumber,

              timeTakenMs:
                safeTimeTakenMs,

              expectedSeconds:
                activity.estimatedSeconds,

              hintsUsed:
                input.hintsUsed,
            },
          )

    /* =====================================================
       PERSIST ATTEMPT
       ===================================================== */

    const insertedAttempts = await ActivityAttempt.create(
      [{
        studentId: input.studentId,
        activityId: activity._id,
        lessonId: lesson._id,
        levelId: level._id,
        classId: level.classId,
        answer: input.answer,
        normalizedAnswer,
        correct,
        score,
        attemptNumber,
        startedAt: input.startedAt,
        submittedAt,
        timeTakenMs: safeTimeTakenMs,
        hintsUsed: input.hintsUsed,
        feedback: input.evaluation?.feedback,
        idempotencyKey: input.idempotencyKey,
      }],
      session ? { session } : {},
    )
    const attempt = insertedAttempts[0]
    if (!attempt) throw new Error('Activity attempt insert returned no document')

    /* =====================================================
       XP
       ===================================================== */

    const xpAwarded =
      xpForScore(
        activity.xp,
        score,
      )

    /* =====================================================
       APPLY PROGRESS
       ===================================================== */

    const progress =
      await this._applyAttemptToProgress(
        {
          studentId:
            input.studentId,

          classId:
            level.classId.toString(),

          levelId:
            level._id.toString(),

          lessonId:
            lesson._id.toString(),

          activityId:
            activity._id.toString(),

          correct,

          score,

          timeTakenMs:
            safeTimeTakenMs,

          xpAwarded,
        },
        session,
      )

    /* =====================================================
       EVENT
       ===================================================== */

    await LearningEvent.create(
      [{
        studentId: input.studentId,
        type: 'activity_completed',
        lessonId: lesson._id,
        levelId: level._id,
        activityId: activity._id,
        metadata: { correct, score, xpAwarded },
      }],
      session ? { session } : {},
    )

    /* =====================================================
       MISTAKES
       ===================================================== */

    if (
      !correct &&
      (
        expectedAnswer ||
        activity.target
      )
    ) {
      await MistakeRecord.findOneAndUpdate(
        {
          studentId:
            input.studentId,

          activityId:
            activity._id,
        },

        {
          $inc: {
            attemptCount:
              1,
          },

          $set: {
            lastOccurredAt:
              new Date(),

            expected:
              activity.answer ||
              activity.target ||
              '',

            actual:
              input.answer,

            type:
              activity.type,

            skill:
              `${lesson.title.toLowerCase()}:${activity.type.toLowerCase()}`,

            lessonId:
              lesson._id,

            resolved:
              false,
          },
        },

        {
          upsert:
            true,

          new:
            true,
          session: session ?? undefined,
        },
      )
    } else if (
      correct
    ) {
      await MistakeRecord.updateMany(
        {
          studentId:
            input.studentId,

          activityId:
            activity._id,
        },

        {
          resolved:
            true,
        },
        { session: session ?? undefined },
      )
    }

    // Remember positively demonstrated vocabulary across sessions.
    // This happens only on correct, fixed-answer word/picture activities.
    // No client-supplied score or hidden answer key is trusted.
    if (correct && expectedAnswer && ['PICTURE_CHOICE', 'WORD_RECOGNITION'].includes(activity.type)) {
      const vocabulary = expectedAnswer.slice(0, 70)
      await StudentMemory.findOneAndUpdate(
        { studentId: input.studentId, key: `vocab:${vocabulary}` },
        {
          $set: {
            category: 'vocabulary',
            value: vocabulary,
            fact: `Recognised the word ${vocabulary} in ${lesson.title}.`,
            confidence: Math.max(0.6, score / 100),
            lastReinforcedAt: new Date(),
            source: 'system',
            sourceActivityId: activity._id,
          },
          $setOnInsert: { studentId: input.studentId, key: `vocab:${vocabulary}`, firstLearnedAt: new Date() },
          $inc: { timesObserved: 1 },
        },
        { upsert: true, runValidators: true, session: session ?? undefined },
      )
    }

    /* =====================================================
       ACHIEVEMENTS
       ===================================================== */

    await AchievementService.evaluateForStudent(
      input.studentId,
      session,
    )

    return {
      attempt,

      progress,

      alreadyProcessed:
        false,

      xpAwarded,

      score,
    }
  },

  /* =======================================================
     APPLY ATTEMPT
     ======================================================= */

  async _applyAttemptToProgress(
    input: {
      studentId: string

      classId: string

      levelId: string

      lessonId: string

      activityId: string

      correct: boolean

      score: number

      timeTakenMs: number

      xpAwarded: number
    },
    session?: ClientSession,
  ) {
    const progress =
      await this.ensureProgress(
        input.studentId,
        input.classId,
        session,
      )
    const { isKGPilot, isClass1Demo } = await CurriculumAccessService.context(input.studentId)
    const curriculumStatus = isKGPilot || isClass1Demo ? 'draft' : 'active'

    /* =====================================================
       LEVEL PROGRESS
       ===================================================== */

    let levelProgress =
      progress.levels.find(
        (
          item,
        ) =>
          item.levelId.toString() ===
          input.levelId,
      )

    if (
      !levelProgress
    ) {
      /*
       * This should normally not happen because
       * ensureProgress syncs published levels.
       */
      progress.levels.push(
        {
          levelId:
            new Types.ObjectId(
              input.levelId,
            ),

          status:
            'unlocked',

          lessons:
            [],

          accuracy:
            0,

          totalTimeMs:
            0,

          unlockedAt:
            new Date(),
        },
      )

      levelProgress =
        progress.levels[
          progress.levels.length -
            1
        ]
    }

    if (
      !levelProgress
    ) {
      throw new Error(
        'Level progress could not be created',
      )
    }

    if (
      levelProgress.status ===
      'unlocked'
    ) {
      levelProgress.status =
        'in-progress'
    }

    /* =====================================================
       LESSON PROGRESS
       ===================================================== */

    let lessonProgress =
      levelProgress.lessons.find(
        (
          item,
        ) =>
          item.lessonId.toString() ===
          input.lessonId,
      )

    if (
      !lessonProgress
    ) {
      levelProgress.lessons.push(
        {
          lessonId:
            new Types.ObjectId(
              input.lessonId,
            ),

          completedActivityIds:
            [],

          completed:
            false,

          accuracy:
            0,

          totalTimeMs:
            0,
        },
      )

      lessonProgress =
        levelProgress.lessons[
          levelProgress.lessons.length -
            1
        ]
    }

    if (
      !lessonProgress
    ) {
      throw new Error(
        'Lesson progress could not be created',
      )
    }

    /* =====================================================
       COMPLETED ACTIVITY

       Only correct attempts count toward completion.
       ===================================================== */

    const activityObjectId =
      new Types.ObjectId(
        input.activityId,
      )

    const alreadyCompleted =
      lessonProgress.completedActivityIds.some(
        (
          id,
        ) =>
          id.equals(
            activityObjectId,
          ),
      )

    if (
      input.correct &&
      !alreadyCompleted
    ) {
      lessonProgress.completedActivityIds.push(
        activityObjectId,
      )
    }

    lessonProgress.totalTimeMs +=
      input.timeTakenMs

    /* =====================================================
       REQUIRED ACTIVITY COUNT

       Optional/home/enrichment activities must not block
       syllabus progression.
       ===================================================== */

    const requiredActivities =
      await Activity.find(
        {
          lessonId:
            input.lessonId,

          status:
            curriculumStatus,

          ...(isKGPilot ? { $nor: [{ type: 'PICTURE_CHOICE', 'content.pictureAsset.status': 'MISSING' }] } : {}),

          required: {
            $ne:
              false,
          },

          core: {
            $ne:
              false,
          },
        },
      )
        .select('_id')
        .session(session ?? null)
        .lean()
    const requiredActivityIds = requiredActivities.map((item) =>
      item._id.toString(),
    )
    const completedActivityIds = new Set(
      lessonProgress.completedActivityIds.map((id) => id.toString()),
    )

    const wasLessonComplete =
      lessonProgress.completed

    lessonProgress.completed = requiredActivityIds.length > 0 && areRequiredActivitiesComplete(
      requiredActivityIds,
      completedActivityIds,
    )

    if (
      lessonProgress.completed &&
      !wasLessonComplete
    ) {
      lessonProgress.completedAt =
        new Date()

      await LearningEvent.create(
        [{
          studentId: input.studentId,
          type: 'lesson_completed',
          lessonId: input.lessonId,
          levelId: input.levelId,
        }],
        session ? { session } : {},
      )
    }

    /* =====================================================
       LESSON ACCURACY
       ===================================================== */

    const attempts =
      await ActivityAttempt.find(
        {
          studentId:
            input.studentId,

          lessonId:
            input.lessonId,
        },
      )
        .select(
          'correct',
        )
        .session(session ?? null)
        .lean()

    if (
      attempts.length >
      0
    ) {
      const correctAttempts =
        attempts.filter(
          (
            attempt,
          ) =>
            attempt.correct,
        ).length

      lessonProgress.accuracy =
        Math.round(
          (
            correctAttempts /
            attempts.length
          ) *
            100,
        )
    }

    /* =====================================================
       LEVEL AGGREGATES
       ===================================================== */

    const totalLessonsInLevel =
      await Lesson.countDocuments(
        {
          levelId:
            input.levelId,

          status:
            curriculumStatus,
          'settings.spokenV2Release':{$exists:false},
        },
      ).session(session ?? null)

    const completedLessons =
      levelProgress.lessons.filter(
        (
          item,
        ) =>
          item.completed,
      ).length

    levelProgress.totalTimeMs =
      levelProgress.lessons.reduce(
        (
          total,
          item,
        ) =>
          total +
          item.totalTimeMs,
        0,
      )

    if (
      levelProgress.lessons.length >
      0
    ) {
      levelProgress.accuracy =
        Math.round(
          levelProgress.lessons.reduce(
            (
              total,
              item,
            ) =>
              total +
              item.accuracy,
            0,
          ) /
            levelProgress.lessons.length,
        )
    }

    /* =====================================================
       LEVEL COMPLETION (canonical verified completion)

       School/teacher Learning Progress reports read
       Progress.levels[].status === 'completed' + completedAt.
       Never accept a client "completed: true" flag — only this
       path (required+core activities across all lessons) may
       mark a level completed. Idempotent: re-entry after
       wasLevelComplete does not re-emit events or re-unlock.
       ===================================================== */

    const wasLevelComplete =
      levelProgress.status ===
      'completed'

    if (
      totalLessonsInLevel >
        0 &&
      completedLessons >=
        totalLessonsInLevel
    ) {
      levelProgress.status =
        'completed'

      if (
        !levelProgress.completedAt
      ) {
        levelProgress.completedAt =
          new Date()
      }

      if (
        !wasLevelComplete
      ) {
        await LearningEvent.create(
          [{
            studentId: input.studentId,
            type: 'level_completed',
            levelId: input.levelId,
          }],
          session ? { session } : {},
        )

        await this._unlockNextLevel(
          progress,

          input.classId,

          input.levelId,
          isKGPilot,
          isClass1Demo,
          session,
        )
      }
    }

    /* =====================================================
       XP IDEMPOTENCY

       If activity was already completed correctly before,
       don't award progression XP again.
       ===================================================== */

    if (
      !alreadyCompleted
    ) {
      progress.xp +=
        input.xpAwarded
    }

    /*
     * Keep existing stars policy for now so we don't change
     * the Progress model contract in the same step.
     */
    progress.stars =
      Math.floor(
        progress.xp /
        100,
      )

    const nextLastActivityAt = new Date()
    progress.streak = computeDailyStreak(
      progress.streak,
      progress.lastActivityAt,
      nextLastActivityAt,
    )
    progress.lastActivityAt = nextLastActivityAt

    await progress.save(session ? { session } : undefined)

    return progress
  },

  /* =======================================================
     UNLOCK NEXT PUBLISHED LEVEL
     ======================================================= */

  async completeSpeakingLevel(
    studentId: string,
    classId: string,
    levelId: string,
    xpReward: number,
  ) {
    for (let retry = 0; retry < 4; retry += 1) {
      const session = await mongoose.startSession()
      try {
        try {
          let result: any
          await session.withTransaction(async () => {
            result = await this._completeSpeakingLevelInTransaction(
              studentId, classId, levelId, xpReward, session,
            )
          }, {
            readConcern: { level: 'snapshot' },
            writeConcern: { w: 'majority' },
            readPreference: 'primary',
          })
          return result
        } catch (error) {
          if (isMongoTransactionUnsupported(error) && process.env.NODE_ENV !== 'production') {
            return this._completeSpeakingLevelInTransaction(studentId, classId, levelId, xpReward)
          }
          if (isMongoDuplicateKeyError(error) && retry < 3) continue
          throw error
        }
      } finally {
        await session.endSession()
      }
    }
    throw ApiError.conflict('Progress is busy; retry speaking-level completion.')
  },

  async _completeSpeakingLevelInTransaction(
    studentId: string,
    classId: string,
    levelId: string,
    xpReward: number,
    session?: ClientSession,
  ) {
    const progress = await this.ensureProgress(studentId, classId, session)
    const levelProgress = progress.levels.find(item => item.levelId.toString() === levelId)
    if (!levelProgress || levelProgress.status === 'locked') {
      throw ApiError.activityUnavailable('Finish your previous level before completing this lesson')
    }
    if (levelProgress.status === 'completed') return progress

    levelProgress.status = 'completed'
    levelProgress.completedAt ||= new Date()
    await LearningEvent.create(
      [{ studentId, type: 'level_completed', levelId }],
      session ? { session } : {},
    )
    await this._unlockNextLevel(progress, classId, levelId, false, false, session)

    const reward = Number.isFinite(xpReward) ? Math.max(0, Math.round(xpReward)) : 0
    progress.xp += reward
    progress.stars = Math.floor(progress.xp / 100)
    const now = new Date()
    progress.streak = computeDailyStreak(progress.streak, progress.lastActivityAt, now)
    progress.lastActivityAt = now
    await progress.save(session ? { session } : undefined)
    return progress
  },

  async _unlockNextLevel(
    progress:
      mongoose.Document &
      IProgress,

    classId: string,

    completedLevelId:
      string,

    isKGPilot = false,

    isClass1Demo = false,

    session?: ClientSession,
  ) {
    // Completing the isolated draft demo must never unlock any other draft or
    // published Class 1 unit. Normal progression resumes only after publication.
    if (isClass1Demo) return
    /*
     * SECURITY:
     * never unlock UPCOMING curriculum.
     */
    const levels =
      await Level.find({
        classId,

        ...(isKGPilot
          ? {
              curriculumVersion: KG_CURRICULUM_VERSION,
              status: 'draft',
              availability: 'UPCOMING',
            }
          : {
                status: 'active',
                availability: 'PUBLISHED',
              }),
      })
        .sort({
          order: 1,
        })
        .session(session ?? null)
        .lean()

    const index =
      levels.findIndex(
        (
          level,
        ) =>
          level._id.toString() ===
          completedLevelId,
      )

    if (
      index === -1
    ) {
      return
    }

    const nextLevel =
      levels[
        index +
          1
      ]
    // Skip no unpublished gaps: only the immediately next sequential level.
    if (nextLevel && nextLevel.number !== levels[index].number + 1) return

    /*
     * No next published level.
     *
     * Example:
     * Unit 4 complete while Unit 5 is UPCOMING.
     *
     * Unit 5 must remain unavailable.
     */
    if (
      !nextLevel
    ) {
      return
    }

    let nextProgress =
      progress.levels.find(
        (
          item,
        ) =>
          item.levelId.toString() ===
          nextLevel._id.toString(),
      )

    if (
      !nextProgress
    ) {
      progress.levels.push(
        {
          levelId:
            nextLevel._id,

          status:
            'unlocked',

          lessons:
            [],

          accuracy:
            0,

          totalTimeMs:
            0,

          unlockedAt:
            new Date(),
        },
      )

      return
    }

    if (
      nextProgress.status ===
      'locked'
    ) {
      nextProgress.status =
        'unlocked'

      nextProgress.unlockedAt =
        new Date()
    }
  },
}
