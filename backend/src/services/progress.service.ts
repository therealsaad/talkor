// TALKORA_CLASS1_STUDENT_DEMO_ROUTE_V1
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import mongoose, {
  Types,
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
  IClass1VolumeProgress,
  IProgress,
  ILevelProgress,
} from '../models/Progress'
import { CurriculumClass } from '../models/CurriculumClass'
import { Student } from '../models/Student'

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
import {
  findClass1Volume,
  getPublishedClass1Volumes,
  toStudentActivity,
} from '../curriculum/class1/volumes/registry'
import type {
  Class1VolumeDefinition,
} from '../curriculum/class1/volumes/types'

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

function normalizeClass1VolumeAnswer(value: string): string {
  return normalize(value).replace(/[.,!?;:]/g, '').trim()
}

const CLASS1_VOLUME_CURRICULUM_VERSION = 'class1-volume-track-v1'

function class1VolumeSummary(
  definition: Class1VolumeDefinition,
  progress: IClass1VolumeProgress,
) {
  const attempts = progress.attempts || []
  const correctAttempts = attempts.filter((attempt) => attempt.correct).length
  const version = definition.contentVersion || null
  const versionProgress = version
    ? progress.completedActivityIdsByVersion?.find((entry) => entry.contentVersion === version)
    : null
  const versionCompletedIds = versionProgress?.completedActivityIds || progress.completedActivityIds
  const requiredActivityIds = definition.activities
    .filter((activity) => activity.required !== false)
    .map((activity) => activity.id)
  const completeForVersion = Boolean(progress.videoCompletedAt) &&
    requiredActivityIds.length > 0 &&
    requiredActivityIds.every((activityId) => versionCompletedIds.includes(activityId))
  const status = version && progress.status === 'completed' && !completeForVersion
    ? 'in-progress'
    : progress.status

  return {
    id: definition.id,
    order: definition.order,
    title: definition.title,
    description: definition.description,
    status,
    activityCount: definition.activities.filter((activity) => activity.required !== false).length,
    completedActivityCount: versionCompletedIds.length,
    completedActivityIds: [...versionCompletedIds],
    attemptCount: attempts.length,
    accuracy: attempts.length ? Math.round((correctAttempts / attempts.length) * 100) : 0,
    totalTimeMs: attempts.reduce((total, attempt) => total + attempt.timeTakenMs, 0),
    videoCompletedAt: progress.videoCompletedAt || null,
    unlockedAt: progress.unlockedAt || null,
    completedAt: progress.completedAt || null,
  }
}

function class1VolumeProgressFor(
  progress: IProgress,
  volumeId: string,
): IClass1VolumeProgress {
  const entry = progress.class1Volumes.find((volume) => volume.volumeId === volumeId)
  if (!entry) throw ApiError.internal('Class 1 volume progress could not be initialized.')
  return entry
}

async function ensureClass1VolumeProgress(
  studentId: string,
  schoolId: string,
): Promise<IProgress> {
  const student = await Student.findOne({
    _id: studentId,
    schoolId,
    status: 'active',
    grade: 1,
  }).select('_id').lean()
  if (!student) {
    throw ApiError.curriculumAccess('Published Class 1 volumes are available to active Class 1 students only.')
  }

  const curriculumClass = await CurriculumClass.findOne({ grade: 1 }).select('_id').lean()
  if (!curriculumClass) throw ApiError.businessRule('Class 1 progress is not configured for this school.')

  let progress = await Progress.findOneAndUpdate(
    { studentId, classId: curriculumClass._id },
    {
      $setOnInsert: {
        studentId,
        classId: curriculumClass._id,
        curriculumVersion: CLASS1_VOLUME_CURRICULUM_VERSION,
        levels: [],
        class1Volumes: [],
        xp: 0,
        stars: 0,
        streak: 0,
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  )
  if (!progress) throw ApiError.internal('Class 1 volume progress could not be loaded.')
  const progressId = progress._id

  const volumes = getPublishedClass1Volumes()
  for (const volume of volumes) {
    const initialStatus: IClass1VolumeProgress['status'] = volume.prerequisiteVolumeId ? 'locked' : 'unlocked'
    await Progress.updateOne(
      { _id: progressId, 'class1Volumes.volumeId': { $ne: volume.id } },
      {
        $push: {
          class1Volumes: {
            volumeId: volume.id,
            status: initialStatus,
            completedActivityIds: [],
            contentVersion: volume.contentVersion || null,
            completedActivityIdsByVersion: volume.contentVersion
              ? [{ contentVersion: volume.contentVersion, completedActivityIds: [] }]
              : [],
            attempts: [],
            ...(initialStatus === 'unlocked' ? { unlockedAt: new Date() } : {}),
          },
        },
      },
    )
  }

  let currentProgress = await Progress.findById(progressId)
  if (!currentProgress) throw ApiError.internal('Class 1 volume progress could not be reloaded.')

  for (const volume of volumes) {
    if (!volume.contentVersion) continue
    const volumeProgress = class1VolumeProgressFor(currentProgress, volume.id)
    const hasVersionProgress = volumeProgress.completedActivityIdsByVersion
      ?.some((entry) => entry.contentVersion === volume.contentVersion) || false
    const completedActivityIds = !hasVersionProgress && !volumeProgress.contentVersion
      ? [...volumeProgress.completedActivityIds]
      : []
    await Progress.updateOne(
      { _id: progressId, 'class1Volumes.volumeId': volume.id },
      hasVersionProgress
        ? { $set: { 'class1Volumes.$[volume].contentVersion': volume.contentVersion } }
        : {
          $set: { 'class1Volumes.$[volume].contentVersion': volume.contentVersion },
          $addToSet: {
            'class1Volumes.$[volume].completedActivityIdsByVersion': {
              contentVersion: volume.contentVersion,
              completedActivityIds,
            },
          },
        },
      { arrayFilters: [{ 'volume.volumeId': volume.id }] },
    )
  }

  currentProgress = await Progress.findById(progressId)
  if (!currentProgress) throw ApiError.internal('Class 1 volume progress could not be reloaded.')

  for (const volume of volumes) {
    const volumeProgress = class1VolumeProgressFor(currentProgress, volume.id)
    const requiredActivityIds = volume.activities
      .filter((activity) => activity.required !== false)
      .map((activity) => activity.id)
    const versionEntry = volume.contentVersion
      ? volumeProgress.completedActivityIdsByVersion?.find((entry) => entry.contentVersion === volume.contentVersion)
      : null
    const versionCompletedIds = versionEntry?.completedActivityIds || (volume.contentVersion ? [] : volumeProgress.completedActivityIds)
    const allRequiredActivitiesComplete = requiredActivityIds.length > 0 &&
      requiredActivityIds.every((activityId) => versionCompletedIds.includes(activityId))
    if (!allRequiredActivitiesComplete || !volumeProgress.videoCompletedAt) {
      if (volumeProgress.status === 'completed') {
        await Progress.updateOne(
          { _id: progressId, 'class1Volumes.volumeId': volume.id },
          {
            $set: { 'class1Volumes.$[volume].status': 'in-progress' },
            $unset: { 'class1Volumes.$[volume].completedAt': 1 },
          },
          { arrayFilters: [{ 'volume.volumeId': volume.id }] },
        )
      }
      continue
    }
    if (volumeProgress.status === 'completed') {
      continue
    }

    await Progress.updateOne(
      {
        _id: progressId,
        class1Volumes: {
          $elemMatch: {
            volumeId: volume.id,
            status: { $in: ['unlocked', 'in-progress'] },
            videoCompletedAt: { $exists: true },
            completedActivityIds: { $all: requiredActivityIds },
          },
        },
      },
      {
        $set: {
          'class1Volumes.$[volume].status': 'completed',
          'class1Volumes.$[volume].completedAt': new Date(),
        },
      },
      { arrayFilters: [{ 'volume.volumeId': volume.id, 'volume.status': { $ne: 'completed' } }] },
    )
  }

  for (const volume of volumes) {
    if (!volume.prerequisiteVolumeId) continue
    await Progress.updateOne(
      {
        _id: progressId,
        class1Volumes: {
          $elemMatch: {
            volumeId: volume.prerequisiteVolumeId,
            status: 'completed',
          },
        },
      },
      {
        $set: {
          'class1Volumes.$[volume].status': 'unlocked',
          'class1Volumes.$[volume].unlockedAt': new Date(),
        },
      },
      {
        arrayFilters: [
          { 'volume.volumeId': volume.id, 'volume.status': 'locked' },
        ],
      },
    )
  }

  const reloadedProgress = await Progress.findById(progressId)
  if (!reloadedProgress) throw ApiError.internal('Class 1 volume progress could not be reloaded.')
  return reloadedProgress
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
        )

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
    })
      .select('_id levelId settings')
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
      await progress.save()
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

  async getClass1Volumes(studentId: string, schoolId: string) {
    const progress = await ensureClass1VolumeProgress(studentId, schoolId)
    return getPublishedClass1Volumes().map((volume) =>
      class1VolumeSummary(volume, class1VolumeProgressFor(progress, volume.id)),
    )
  },

  async getClass1Volume(studentId: string, schoolId: string, volumeId: string) {
    const volume = findClass1Volume(volumeId)
    if (!volume) throw ApiError.notFound('Class 1 volume not found.')

    const progress = await ensureClass1VolumeProgress(studentId, schoolId)
    const volumeProgress = class1VolumeProgressFor(progress, volume.id)
    if (volumeProgress.status === 'locked') {
      throw ApiError.unitLocked('Finish the previous volume before starting this one.')
    }

    const playbackId = randomBytes(32).toString('hex')
    await Progress.updateOne(
      { _id: progress._id, 'class1Volumes.volumeId': volume.id },
      {
        $set: {
          'class1Volumes.$[volume].videoPlaybackTicketHash':
            createHash('sha256').update(playbackId).digest('hex'),
          'class1Volumes.$[volume].videoPlaybackStartedAt': new Date(),
        },
      },
      { arrayFilters: [{ 'volume.volumeId': volume.id }] },
    )

    return {
      ...class1VolumeSummary(volume, volumeProgress),
      contentVersion: volume.contentVersion || null,
      video: volume.video,
      playbackId,
      learningObjectives: [...volume.learningObjectives],
      activities: volume.activities.map((activity) => toStudentActivity(volume, activity)),
    }
  },

  async completeClass1VolumeVideo(
    studentId: string,
    schoolId: string,
    volumeId: string,
    input: { playbackId: string; watchedSeconds: number; durationSeconds: number; checkpoints?: number[] },
  ) {
    const volume = findClass1Volume(volumeId)
    if (!volume) throw ApiError.notFound('Class 1 volume not found.')

    const progress = await ensureClass1VolumeProgress(studentId, schoolId)
    const volumeProgress = class1VolumeProgressFor(progress, volume.id)
    if (volumeProgress.status === 'locked') {
      throw ApiError.unitLocked('Finish the previous volume before starting this one.')
    }
    if (volumeProgress.videoCompletedAt) return this.getClass1Volume(studentId, schoolId, volume.id)

    const ticketHash = volumeProgress.videoPlaybackTicketHash
    const startedAt = volumeProgress.videoPlaybackStartedAt
    const suppliedHash = createHash('sha256').update(input.playbackId).digest('hex')
    const validTicket = typeof ticketHash === 'string' &&
      ticketHash.length === 64 &&
      timingSafeEqual(Buffer.from(suppliedHash, 'hex'), Buffer.from(ticketHash, 'hex'))
    const approvedDuration = volume.video.durationSeconds
    const elapsedSeconds = startedAt ? (Date.now() - startedAt.getTime()) / 1000 : 0
    const threshold = approvedDuration ? Math.max(1, approvedDuration - 2) : 1
    const durationMatches = approvedDuration
      ? input.durationSeconds >= approvedDuration - 1 && input.durationSeconds <= approvedDuration + 1
      : true
    const naturalWatch = durationMatches &&
      input.watchedSeconds >= threshold &&
      elapsedSeconds >= threshold &&
      elapsedSeconds <= 15 * 60
    const checkpoints = input.checkpoints || []
    const monotonicCheckpoints = checkpoints.every((value, index) =>
      value >= 0 &&
      value <= input.watchedSeconds &&
      (index === 0 || value > checkpoints[index - 1]),
    )
    if (!validTicket || !startedAt || !naturalWatch || !monotonicCheckpoints) {
      throw ApiError.businessRule('Watch the lesson video naturally before starting the activities.')
    }

    await Progress.updateOne(
      { _id: progress._id, 'class1Volumes.volumeId': volume.id },
      {
        $set: { 'class1Volumes.$[volume].videoCompletedAt': new Date() },
        $unset: {
          'class1Volumes.$[volume].videoPlaybackTicketHash': 1,
          'class1Volumes.$[volume].videoPlaybackStartedAt': 1,
        },
      },
      { arrayFilters: [{ 'volume.volumeId': volume.id }] },
    )

    return this.getClass1Volume(studentId, schoolId, volume.id)
  },

  async submitClass1VolumeAttempt(input: {
    studentId: string
    schoolId: string
    volumeId: string
    activityId: string
    answer: string
    startedAt: Date
    hintsUsed: number
    idempotencyKey: string
  }) {
    const volume = findClass1Volume(input.volumeId)
    if (!volume) throw ApiError.notFound('Class 1 volume not found.')
    const activity = volume.activities.find((item) => item.id === input.activityId)
    if (!activity) throw ApiError.notFound('Class 1 volume activity not found.')

    const progress = await ensureClass1VolumeProgress(input.studentId, input.schoolId)
    const volumeProgress = class1VolumeProgressFor(progress, volume.id)
    if (volumeProgress.status === 'locked') {
      throw ApiError.unitLocked('Finish the previous volume before starting this one.')
    }
    if (!volumeProgress.videoCompletedAt) {
      throw ApiError.businessRule('Watch the lesson video before starting the activities.')
    }

    const existingAttempt = volumeProgress.attempts.find(
      (attempt) => attempt.idempotencyKey === input.idempotencyKey,
    )
    if (existingAttempt) {
      if (existingAttempt.activityId !== activity.id) {
        throw ApiError.conflict('This attempt key was already used for a different activity.')
      }
      return {
        attempt: existingAttempt,
        progress: class1VolumeSummary(volume, volumeProgress),
        alreadyProcessed: true,
        xpAwarded: 0,
        score: existingAttempt.score,
      }
    }

    const submittedAt = new Date()
    const timeTakenMs = Math.max(300, submittedAt.getTime() - input.startedAt.getTime())
    const normalizedAnswer = normalizeClass1VolumeAnswer(input.answer)
    let payload: Record<string, unknown> | null = null
    try {
      if (input.answer.trim().startsWith('{')) payload = JSON.parse(input.answer)
    } catch {
      payload = null
    }

    const correct = (() => {
      if (activity.type === 'MCQ') {
        return normalizedAnswer === normalizeClass1VolumeAnswer(activity.answer)
      }
      if (activity.type === 'SPEAK_PROMPT') {
        return activity.acceptedAnswers.some((answer) => normalizeClass1VolumeAnswer(answer) === normalizedAnswer)
      }
      if (activity.type === 'LISTENING_CHOICE' || activity.type === 'MISSING_LETTER' ||
          activity.type === 'SENTENCE_COMPLETION') {
        return payload?.optionId === ('answerOptionId' in activity ? activity.answerOptionId : undefined)
      }
      if (activity.type === 'LETTER_ORDER') {
        return typeof payload?.order === 'string' &&
          normalizeClass1VolumeAnswer(payload.order) === normalizeClass1VolumeAnswer(activity.answer)
      }
      if (activity.type === 'MULTIPLE_SELECT') {
        if (!Array.isArray(payload?.optionIds)) return false
        const suppliedIds = payload.optionIds.map((item) => String(item))
        const selected = new Set(suppliedIds)
        const expected = new Set(activity.answerOptionIds)
        return selected.size === suppliedIds.length &&
          selected.size === expected.size &&
          [...expected].every((item) => selected.has(item))
      }
      if (activity.type === 'MATCHING') {
        if (!Array.isArray(payload?.pairs)) return false
        const supplied = payload.pairs as Array<{ left?: unknown; right?: unknown }>
        if (supplied.length !== activity.pairs.length) return false
        const validPairs = supplied.filter((pair): pair is { left: string; right: string } =>
          typeof pair.left === 'string' && typeof pair.right === 'string',
        )
        if (validPairs.length !== supplied.length) return false
        const expected = new Map(activity.pairs.map((pair) => [pair.left, pair.right]))
        const selectedLefts = new Set(validPairs.map((pair) => pair.left))
        return selectedLefts.size === expected.size &&
          validPairs.every((pair) => expected.get(pair.left) === pair.right)
      }
      if (activity.type === 'SEQUENTIAL_SPEAK') {
        if (!Array.isArray(payload?.steps) || payload.steps.length !== activity.phrases.length) return false
        return payload.steps.every((step, index) => {
          const transcript = typeof step === 'string' ? step : ''
          const normalized = normalizeClass1VolumeAnswer(transcript)
          return activity.acceptedAnswers[index].some((answer) =>
            normalizeClass1VolumeAnswer(answer) === normalized,
          )
        })
      }
      return false
    })()
    const attemptNumber = volumeProgress.attempts.filter(
      (attempt) => attempt.activityId === activity.id,
    ).length + 1
    const score = computeScore({
      correct,
      attemptNumber,
      timeTakenMs,
      expectedSeconds: activity.expectedSeconds,
      hintsUsed: input.hintsUsed,
    })
    const attempt = {
      activityId: activity.id,
      idempotencyKey: input.idempotencyKey,
      answer: input.answer,
      normalizedAnswer,
      correct,
      score,
      attemptNumber,
      startedAt: input.startedAt,
      submittedAt,
      timeTakenMs,
      hintsUsed: input.hintsUsed,
      feedback: correct ? 'Great work! You got it.' : 'Not quite. Listen, then try again.',
    }

    const versionEntry = volume.contentVersion
      ? volumeProgress.completedActivityIdsByVersion?.find((entry) => entry.contentVersion === volume.contentVersion)
      : null
    const completedIds = new Set(versionEntry?.completedActivityIds || (volume.contentVersion ? [] : volumeProgress.completedActivityIds))
    if (correct) completedIds.add(activity.id)
    const requiredActivityIds = volume.activities
      .filter((item) => item.required !== false)
      .map((item) => item.id)
    const completesVolume = volumeProgress.videoCompletedAt !== undefined &&
      requiredActivityIds.length > 0 &&
      requiredActivityIds.every((id) => completedIds.has(id))
    const nextStatus: IClass1VolumeProgress['status'] = completesVolume ? 'completed' : 'in-progress'
    const update = {
      $push: {
        'class1Volumes.$[volume].attempts': attempt,
      },
      $set: {
        'class1Volumes.$[volume].status': nextStatus,
        ...(completesVolume && !volumeProgress.completedAt
          ? { 'class1Volumes.$[volume].completedAt': submittedAt }
          : {}),
      },
      ...(correct
        ? volume.contentVersion
          ? { $addToSet: { 'class1Volumes.$[volume].completedActivityIdsByVersion.$[version].completedActivityIds': activity.id } }
          : { $addToSet: { 'class1Volumes.$[volume].completedActivityIds': activity.id } }
        : {}),
    }
    const result = await Progress.updateOne(
      {
        _id: progress._id,
        class1Volumes: {
          $elemMatch: {
            volumeId: volume.id,
            status: { $in: ['unlocked', 'in-progress', 'completed'] },
            'attempts.idempotencyKey': { $ne: input.idempotencyKey },
          },
        },
      },
      update,
       { arrayFilters: [
         { 'volume.volumeId': volume.id },
         ...(correct && volume.contentVersion ? [{ 'version.contentVersion': volume.contentVersion }] : []),
       ] },
    )

    if (result.matchedCount === 0) {
      const currentProgress = await ensureClass1VolumeProgress(input.studentId, input.schoolId)
      const currentVolumeProgress = class1VolumeProgressFor(currentProgress, volume.id)
      const duplicate = currentVolumeProgress.attempts.find(
        (savedAttempt) => savedAttempt.idempotencyKey === input.idempotencyKey,
      )
      if (duplicate) {
        return {
          attempt: duplicate,
          progress: class1VolumeSummary(volume, currentVolumeProgress),
          alreadyProcessed: true,
          xpAwarded: 0,
          score: duplicate.score,
        }
      }
      throw ApiError.conflict('The activity attempt could not be recorded. Please try again.')
    }

    const updatedProgress = await ensureClass1VolumeProgress(input.studentId, input.schoolId)
    const updatedVolumeProgress = class1VolumeProgressFor(updatedProgress, volume.id)
    const savedAttempt = updatedVolumeProgress.attempts.find(
      (saved) => saved.idempotencyKey === input.idempotencyKey,
    )
    if (!savedAttempt) throw ApiError.internal('The saved activity attempt could not be loaded.')

    return {
      attempt: savedAttempt,
      progress: class1VolumeSummary(volume, updatedVolumeProgress),
      alreadyProcessed: false,
      xpAwarded: 0,
      score: savedAttempt.score,
    }
  },

  /* =======================================================
     ASSERT LEVEL ACCESS
     ======================================================= */

  async assertLevelAccessible(
    studentId: string,
    classId: string,
    levelId: string,
  ) {
    const { isKGPilot, isClass1Demo } = await CurriculumAccessService.context(studentId)
    /*
     * ensureProgress already guarantees grade/class access.
     */
    const progress =
      await this.ensureProgress(
        studentId,
        classId,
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
  async submitAttempt(input: {
    studentId: string

    activityId: string

    answer: string

    startedAt: Date

    hintsUsed: number

    idempotencyKey?: string

    evaluation?: {
      score: number

      feedback?: string
    }
  }) {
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
      )

    if (!lesson) {
      throw ApiError.notFound(
        'Lesson not found',
      )
    }

    const level =
      await Level.findById(
        lesson.levelId,
      )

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
        )

      if (existing) {
        const progress =
          await this.ensureProgress(
            input.studentId,

            level.classId.toString(),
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
        )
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

    let attempt

    try {
      attempt =
        await ActivityAttempt.create(
          {
            studentId:
              input.studentId,

            activityId:
              activity._id,

            lessonId:
              lesson._id,

            levelId:
              level._id,

            classId:
              level.classId,

            answer:
              input.answer,

            normalizedAnswer,

            correct,

            score,

            attemptNumber,

            startedAt:
              input.startedAt,

            submittedAt,

            timeTakenMs:
              safeTimeTakenMs,

            hintsUsed:
              input.hintsUsed,

            feedback:
              input.evaluation
                ?.feedback,

            idempotencyKey:
              input.idempotencyKey,
          },
        )
    } catch (
      error
    ) {
      if (
        typeof error ===
          'object' &&
        error !==
          null &&
        (
          error as {
            code?: number
          }
        ).code ===
          11000 &&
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
          )

        const progress =
          await this.ensureProgress(
            input.studentId,

            level.classId.toString(),
          )

        if (!existing) {
          throw error
        }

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

      throw error
    }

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
      )

    /* =====================================================
       EVENT
       ===================================================== */

    await LearningEvent.create(
      {
        studentId:
          input.studentId,

        type:
          'activity_completed',

        lessonId:
          lesson._id,

        levelId:
          level._id,

        activityId:
          activity._id,

        metadata: {
          correct,

          score,

          xpAwarded,
        },
      },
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
        { upsert: true, runValidators: true },
      )
    }

    /* =====================================================
       ACHIEVEMENTS
       ===================================================== */

    await AchievementService.evaluateForStudent(
      input.studentId,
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
  ) {
    const progress =
      await this.ensureProgress(
        input.studentId,
        input.classId,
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
        {
          studentId:
            input.studentId,

          type:
            'lesson_completed',

          lessonId:
            input.lessonId,

          levelId:
            input.levelId,
        },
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
        },
      )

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
          {
            studentId:
              input.studentId,

            type:
              'level_completed',

            levelId:
              input.levelId,
          },
        )

        await this._unlockNextLevel(
          progress,

          input.classId,

          input.levelId,
          isKGPilot,
          isClass1Demo,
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

    await progress.save()

    return progress
  },

  /* =======================================================
     UNLOCK NEXT PUBLISHED LEVEL
     ======================================================= */

  async _unlockNextLevel(
    progress:
      mongoose.Document &
      IProgress,

    classId: string,

    completedLevelId:
      string,

    isKGPilot = false,

    isClass1Demo = false,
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
