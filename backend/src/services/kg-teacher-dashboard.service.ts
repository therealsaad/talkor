import { Types, type PipelineStage } from 'mongoose'
import { ActivityAttempt } from '../models/ActivityAttempt'
import { KGAlphabetAttempt } from '../models/KGAlphabetAttempt'
import { KGAlphabetProgress } from '../models/KGAlphabetProgress'
import { KGContinuationAttempt } from '../models/KGContinuationAttempt'
import { KGContinuationProgress } from '../models/KGContinuationProgress'
import { KGLevel2Attempt } from '../models/KGLevel2Attempt'
import { KGLevel2Progress } from '../models/KGLevel2Progress'
import { Student } from '../models/Student'
import { continuationLesson } from '../kg/student-continuation-catalog'
import { isKGLevel6VideoAvailable } from './kg-level6-video.service'
import { requireKGATeacher } from './teacher-student-access.service'
import { ApiError } from '../utils/ApiError'

type AttemptRow = {
  level: number | 'curriculum'
  letter: string | null
  outcome: 'correct' | 'incorrect' | 'unclear' | 'supported'
  attemptedAt: Date
}

type AttemptOutcome = AttemptRow['outcome']
type AttemptFacet = {
  counts: Array<{
    _id: { studentId: Types.ObjectId; level: AttemptRow['level']; outcome: AttemptOutcome }
    total: number
  }>
  recent: Array<AttemptRow & { studentId: Types.ObjectId }>
}

async function attemptSummary(
  aggregate: (pipeline: PipelineStage[]) => Promise<AttemptFacet[]>,
  filter: Record<string, unknown>,
  level: string | number,
  letter: string | null,
  outcome: string,
) {
  const levelExpression = typeof level === 'number' ? { $literal: level } : level
  const outcomeExpression = outcome === 'correct'
    ? { $cond: ['$correct', 'correct', 'incorrect'] }
    : outcome
  const result = await aggregate([
    { $match: filter },
    { $facet: {
      counts: [{
        $group: {
          _id: {
            studentId: '$studentId',
            level: levelExpression,
            outcome: outcomeExpression,
          },
          total: { $sum: 1 },
        },
      }],
      recent: [
        { $sort: { createdAt: -1, _id: -1 } },
        {
          $setWindowFields: {
            partitionBy: '$studentId',
            sortBy: { createdAt: -1 },
            output: { rank: { $documentNumber: {} } },
          },
        },
        { $match: { rank: { $lte: 10 } } },
        {
          $project: {
            _id: 0,
            studentId: 1,
            level: levelExpression,
            letter: letter ? `$${letter}` : { $literal: null },
            outcome: outcomeExpression,
            attemptedAt: '$createdAt',
          },
        },
      ],
    } },
  ])
  return result[0] || { counts: [], recent: [] }
}

function levelStatus(hasRecord: boolean, currentIndex: number, total: number, completed: boolean) {
  if (!hasRecord) return 'no_record'
  if (completed) return 'completed'
  return currentIndex > 0 ? 'in_progress' : 'not_started'
}

async function buildStudentProgress(schoolId: string, studentIds: Types.ObjectId[]) {
  if (!studentIds.length) return new Map<string, Record<string, unknown>>()
  const includeLevel6 = await isKGLevel6VideoAvailable()
  const [level1Rows, level2Rows, continuationRows, level1Attempts, level2Attempts, continuationAttempts, curriculumAttempts] = await Promise.all([
    KGAlphabetProgress.find({ schoolId, studentId: { $in: studentIds } })
      .select('studentId currentIndex completedLevels completedAt xp stars kgRewards updatedAt').lean(),
    KGLevel2Progress.find({ schoolId, studentId: { $in: studentIds } })
      .select('studentId currentIndex completedAt updatedAt').lean(),
    KGContinuationProgress.find({ schoolId, studentId: { $in: studentIds } })
      .select('studentId level currentIndex completedAt updatedAt').lean(),
    attemptSummary((pipeline) => KGAlphabetAttempt.aggregate<AttemptFacet>(pipeline), { schoolId: new Types.ObjectId(schoolId), studentId: { $in: studentIds } }, 1, 'letter', 'outcome'),
    attemptSummary((pipeline) => KGLevel2Attempt.aggregate<AttemptFacet>(pipeline), { schoolId: new Types.ObjectId(schoolId), studentId: { $in: studentIds } }, 2, 'letter', 'outcome'),
    attemptSummary((pipeline) => KGContinuationAttempt.aggregate<AttemptFacet>(pipeline), { schoolId: new Types.ObjectId(schoolId), studentId: { $in: studentIds } }, '$level', 'letter', 'outcome'),
    attemptSummary((pipeline) => ActivityAttempt.aggregate<AttemptFacet>(pipeline), { studentId: { $in: studentIds } }, 'curriculum', null, 'correct'),
  ])
  const level1ByStudent = new Map(level1Rows.map((row) => [row.studentId.toString(), row]))
  const level2ByStudent = new Map(level2Rows.map((row) => [row.studentId.toString(), row]))
  const continuationByStudent = new Map<string, typeof continuationRows>()
  for (const row of continuationRows) {
    const key = row.studentId.toString()
    continuationByStudent.set(key, [...(continuationByStudent.get(key) || []), row])
  }
  const attemptsByStudent = new Map<string, AttemptRow[]>()
  const addAttempt = (studentId: Types.ObjectId, attempt: AttemptRow) => {
    const key = studentId.toString()
    attemptsByStudent.set(key, [...(attemptsByStudent.get(key) || []), attempt])
  }
  const attemptFacets = [level1Attempts, level2Attempts, continuationAttempts, curriculumAttempts]
  for (const facet of attemptFacets) {
    for (const row of facet.recent) addAttempt(row.studentId, {
      level: row.level, letter: row.letter, outcome: row.outcome, attemptedAt: row.attemptedAt,
    })
  }
  const countsByStudent = new Map<string, Map<number, Record<AttemptOutcome, number>>>()
  for (const facet of attemptFacets) {
    for (const count of facet.counts) {
      const studentKey = count._id.studentId.toString()
      const level = Number(count._id.level)
      if (!Number.isInteger(level) || level < 1 || level > (includeLevel6 ? 6 : 5)) continue
      const levels = countsByStudent.get(studentKey) || new Map<number, Record<AttemptOutcome, number>>()
      const outcomes = levels.get(level) || { correct: 0, incorrect: 0, unclear: 0, supported: 0 }
      outcomes[count._id.outcome] += count.total
      levels.set(level, outcomes)
      countsByStudent.set(studentKey, levels)
    }
  }

  const summaries = new Map<string, Record<string, unknown>>()
  for (const id of studentIds) {
    const key = id.toString()
    const level1 = level1ByStudent.get(key)
    const level2 = level2ByStudent.get(key)
    const continuation = continuationByStudent.get(key) || []
    const savedAttempts = (attemptsByStudent.get(key) || []).sort((a, b) => b.attemptedAt.getTime() - a.attemptedAt.getTime())
    const levels = [
      {
        level: 1, totalActivities: 8, currentIndex: level1?.currentIndex ?? null,
        status: levelStatus(Boolean(level1), level1?.currentIndex ?? 0, 8,
          Boolean(level1 && (level1.completedLevels.includes(1) || level1.currentIndex === 8 || level1.completedAt))),
        completedAt: level1?.completedAt ?? null,
      },
      {
        level: 2, totalActivities: 6, currentIndex: level2?.currentIndex ?? null,
        status: levelStatus(Boolean(level2), level2?.currentIndex ?? 0, 6, Boolean(level2 && level2.currentIndex === 6)),
        completedAt: level2?.completedAt ?? null,
      },
      ...[3, 4, 5, ...(includeLevel6 ? [6] : [])].map((level) => {
        const row = continuation.find((item) => item.level === level)
        const totalActivities = continuationLesson(level as 3 | 4 | 5 | 6).letters.length
        return {
          level, totalActivities, currentIndex: row?.currentIndex ?? null,
          status: levelStatus(Boolean(row), row?.currentIndex ?? 0, totalActivities,
            Boolean(row && row.completedAt && row.currentIndex === totalActivities)),
          completedAt: row?.completedAt ?? null,
        }
      }),
    ]
    const attemptCounts = [1, 2, 3, 4, 5, ...(includeLevel6 ? [6] : [])].map((level) => {
      const counts = countsByStudent.get(key)?.get(level) || { correct: 0, incorrect: 0, unclear: 0, supported: 0 }
      return {
        level, total: counts.correct + counts.incorrect + counts.unclear + counts.supported,
        ...counts,
      }
    })
    summaries.set(key, {
      levels,
      attemptCounts,
      attempts: savedAttempts.slice(0, 10).map((attempt) => ({
        level: attempt.level, letter: attempt.letter, outcome: attempt.outcome, attemptedAt: attempt.attemptedAt,
      })),
      lastLearningActivityAt: savedAttempts[0]?.attemptedAt ?? null,
      rewards: level1
        ? { stars: level1.stars, xp: level1.xp, awarded: level1.kgRewards.map((reward) => ({ level: reward.level, awardedAt: reward.awardedAt })) }
        : null,
    })
  }
  return summaries
}

export const KGTeacherDashboardService = {
  async dashboard(schoolId: string, teacherId: string) {
    const filter = await requireKGATeacher(schoolId, teacherId)
    const addedSince = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
    const [students, notifications] = await Promise.all([
      Student.find(filter).select('_id fullName rollNumber status createdAt').sort({ rollNumber: 1, _id: 1 }).lean(),
      Student.find({ ...filter, 'kgAAddedNotification.teacherId': teacherId })
        .select('_id fullName rollNumber kgAAddedNotification')
        .select('+kgAAddedNotification')
        .sort({ 'kgAAddedNotification.createdAt': -1 }).limit(50).lean(),
    ])
    const progress = await buildStudentProgress(schoolId, students.map((student) => student._id))
    await requireKGATeacher(schoolId, teacherId)
    return {
      class: { grade: 0, className: 'KG-A' },
      totalStudents: students.length,
      newlyAddedStudents: students.filter((student) => student.createdAt >= addedSince).length,
      activeStudents: students.filter((student) => student.status === 'active').length,
      unreadNotifications: notifications.filter((student) => !student.kgAAddedNotification?.readAt).length,
      students: students.map((student) => ({
        id: student._id.toString(), fullName: student.fullName, rollNumber: student.rollNumber,
        status: student.status, createdAt: student.createdAt,
        ...(progress.get(student._id.toString()) || {}),
      })),
      notifications: notifications.map((student) => ({
        studentId: student._id.toString(), studentName: student.fullName, rollNumber: student.rollNumber,
        createdAt: student.kgAAddedNotification!.createdAt,
        readAt: student.kgAAddedNotification!.readAt ?? null,
        href: `/school/students/${student._id.toString()}`,
      })),
    }
  },

  async studentProfile(schoolId: string, teacherId: string, studentId: string) {
    if (!Types.ObjectId.isValid(studentId)) throw ApiError.notFound('Student not found')
    const filter = await requireKGATeacher(schoolId, teacherId)
    const student = await Student.findOne({ $and: [{ _id: studentId }, filter] })
      .select('_id fullName rollNumber grade className status createdAt lastLoginAt').lean()
    if (!student) throw ApiError.notFound('Student not found')
    const progress = await buildStudentProgress(schoolId, [student._id])
    await requireKGATeacher(schoolId, teacherId)
    return {
      id: student._id.toString(), fullName: student.fullName, rollNumber: student.rollNumber,
      grade: student.grade, className: student.className, status: student.status,
      createdAt: student.createdAt, lastLoginAt: student.lastLoginAt ?? null,
      ...(progress.get(student._id.toString()) || {}),
    }
  },

  async markNotificationRead(schoolId: string, teacherId: string, studentId: string) {
    if (!Types.ObjectId.isValid(studentId)) throw ApiError.notFound('Notification not found')
    const filter = await requireKGATeacher(schoolId, teacherId)
    const student = await Student.findOneAndUpdate(
      {
        _id: studentId, ...filter,
        'kgAAddedNotification.teacherId': teacherId,
      },
      { $set: { 'kgAAddedNotification.readAt': new Date() } },
      { new: true },
    ).select('_id')
    if (!student) throw ApiError.notFound('Notification not found')
    await requireKGATeacher(schoolId, teacherId)
    return { read: true }
  },

  async notifications(schoolId: string, teacherId: string) {
    const filter = await requireKGATeacher(schoolId, teacherId)
    const students = await Student.find({ ...filter, 'kgAAddedNotification.teacherId': teacherId })
      .select('_id fullName rollNumber kgAAddedNotification')
      .select('+kgAAddedNotification')
      .sort({ 'kgAAddedNotification.createdAt': -1 }).limit(50).lean()
    await requireKGATeacher(schoolId, teacherId)
    return students.map((student) => ({
      studentId: student._id.toString(), studentName: student.fullName, rollNumber: student.rollNumber,
      createdAt: student.kgAAddedNotification!.createdAt,
      readAt: student.kgAAddedNotification!.readAt ?? null,
      href: `/school/students/${student._id.toString()}`,
    }))
  },
}
