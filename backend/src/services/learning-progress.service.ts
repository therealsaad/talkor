import { Types } from 'mongoose'
import { measuredTimeByStudent, noMeasuredTime, sumMeasuredTime } from './learning-time.service'

import { Activity } from '../models/Activity'
import { Student } from '../models/Student'
import { Teacher } from '../models/Teacher'
import { Progress } from '../models/Progress'
import { ActivityAttempt } from '../models/ActivityAttempt'
import { Level } from '../models/Level'
import { CurriculumClass } from '../models/CurriculumClass'
import { KGAlphabetProgress } from '../models/KGAlphabetProgress'
import { KGAlphabetAttempt } from '../models/KGAlphabetAttempt'
import { KGLevel2Attempt } from '../models/KGLevel2Attempt'
import { KGContinuationAttempt } from '../models/KGContinuationAttempt'
import { KGClassAssignment } from '../models/KGClassAssignment'
import { KGLevel2Progress } from '../models/KGLevel2Progress'
import { KGContinuationProgress } from '../models/KGContinuationProgress'
import { ApiError } from '../utils/ApiError'
import { Lesson } from '../models/Lesson'
import { continuationLesson } from '../kg/student-continuation-catalog'
import { teacherStudentFilter } from './teacher-student-access.service'
import {
  LEARNING_PROGRESS_METRIC_DEFINITIONS,
  completionRatePercent,
  type LearningProgressState,
} from './learning-progress.metrics'
import { isClassDivision, type ClassDivision } from '../constants/class-division'

export type LearningProgressScope = {
  schoolId: string
  /** When set, restrict to students assigned to this teacher. */
  teacherId?: string
}

export type LearningProgressFilters = {
  grade?: number
  className?: string
  division?: ClassDivision
  from?: Date
  to?: Date
  search?: string
  state?: LearningProgressState
  page?: number
  limit?: number
}

type RosterStudent = {
  _id: Types.ObjectId
  fullName: string
  rollNumber: string
  grade: number
  className?: string
  division?: ClassDivision
  teacherId?: Types.ObjectId
}

function oid(id: string) {
  if (!Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid id')
  return new Types.ObjectId(id)
}

function parseDateBound(value: string | undefined, endOfDay: boolean): Date | undefined {
  if (!value) return undefined
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) throw ApiError.badRequest('Dates must be YYYY-MM-DD in UTC')
  const year = Number(match[1])
  const month = Number(match[2]) - 1
  const day = Number(match[3])
  if (endOfDay) return new Date(Date.UTC(year, month, day, 23, 59, 59, 999))
  return new Date(Date.UTC(year, month, day, 0, 0, 0, 0))
}

export function parseLearningProgressQuery(query: Record<string, unknown>): LearningProgressFilters {
  const filters: LearningProgressFilters = {}
  if (query.grade !== undefined && query.grade !== '') {
    const grade = Number(query.grade)
    if (!Number.isInteger(grade) || grade < 0 || grade > 10) throw ApiError.badRequest('grade must be 0–10')
    filters.grade = grade
  }
  if (typeof query.className === 'string' && query.className.trim()) {
    filters.className = query.className.trim()
  }
  if (query.division !== undefined && query.division !== '') {
    if (!isClassDivision(query.division)) throw ApiError.badRequest('division must be A, B, C, or D')
    if (filters.grade === undefined || filters.grade === 0) {
      throw ApiError.badRequest('A division filter requires a grade from 1 to 10')
    }
    filters.division = query.division
  }
  if (typeof query.search === 'string' && query.search.trim()) {
    filters.search = query.search.trim().slice(0, 80)
  }
  if (typeof query.state === 'string' && query.state) {
    if (!['completed', 'in_progress', 'not_started'].includes(query.state)) {
      throw ApiError.badRequest('state must be completed, in_progress, or not_started')
    }
    filters.state = query.state as LearningProgressState
  }
  filters.from = parseDateBound(typeof query.from === 'string' ? query.from : undefined, false)
  filters.to = parseDateBound(typeof query.to === 'string' ? query.to : undefined, true)
  if (filters.from && filters.to && filters.from > filters.to) {
    throw ApiError.badRequest('from must be on or before to')
  }
  const page = query.page === undefined || query.page === '' ? 1 : Number(query.page)
  const limit = query.limit === undefined || query.limit === '' ? 25 : Number(query.limit)
  if (!Number.isInteger(page) || page < 1) throw ApiError.badRequest('page must be a positive integer')
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw ApiError.badRequest('limit must be 1–100')
  filters.page = page
  filters.limit = limit
  return filters
}

async function loadRoster(scope: LearningProgressScope, filters: LearningProgressFilters = {}): Promise<RosterStudent[]> {
  const conditions: Record<string, unknown>[] = [
    scope.teacherId
      ? await teacherStudentFilter(scope.schoolId, scope.teacherId)
      : { schoolId: oid(scope.schoolId) },
    { status: 'active' },
  ]
  if (filters.grade === 0) conditions.push({ grade: 0, className: 'KG-A' })
  else if (filters.grade !== undefined) conditions.push({ grade: filters.grade })
  else conditions.push({ $or: [{ grade: { $ne: 0 } }, { grade: 0, className: 'KG-A' }] })
  if (filters.className) conditions.push({ className: filters.className })
  if (filters.division) conditions.push({ division: filters.division })
  if (filters.search) {
    conditions.push({ $or: [
      { fullName: { $regex: filters.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
      { rollNumber: { $regex: filters.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
    ] })
  }
  return Student.find({ $and: conditions }).select('_id fullName rollNumber grade className division teacherId').lean() as Promise<RosterStudent[]>
}

/** Flatten verified completions from Progress docs for a set of students. */
async function verifiedCompletions(studentIds: Types.ObjectId[], from?: Date, to?: Date) {
  if (!studentIds.length) return [] as Array<{
    studentId: Types.ObjectId
    levelId: Types.ObjectId
    completedAt?: Date
    totalTimeMs: number
    curriculumVersion: string
    classId: Types.ObjectId
  }>
  const pipeline: object[] = [
    { $match: { studentId: { $in: studentIds } } },
    { $unwind: '$levels' },
    { $match: { 'levels.status': 'completed' } },
  ]
  if (from || to) {
    const completedAt: Record<string, Date> = {}
    if (from) completedAt.$gte = from
    if (to) completedAt.$lte = to
    pipeline.push({ $match: { 'levels.completedAt': completedAt } })
  }
  pipeline.push({
    $project: {
      _id: 0,
      studentId: 1,
      levelId: '$levels.levelId',
      completedAt: '$levels.completedAt',
      totalTimeMs: '$levels.totalTimeMs',
      curriculumVersion: 1,
      classId: 1,
    },
  })
  // Deduplicate same student+level across Progress docs (e.g. grade changes).
  pipeline.push({
    $group: {
      _id: { studentId: '$studentId', levelId: '$levelId' },
      completedAt: { $min: '$completedAt' },
      totalTimeMs: { $max: '$totalTimeMs' },
      curriculumVersion: { $first: '$curriculumVersion' },
      classId: { $first: '$classId' },
    },
  })
  pipeline.push({
    $project: {
      _id: 0,
      studentId: '$_id.studentId',
      levelId: '$_id.levelId',
      completedAt: 1,
      totalTimeMs: 1,
      curriculumVersion: 1,
      classId: 1,
    },
  })
  return Progress.aggregate(pipeline as import('mongoose').PipelineStage[]).allowDiskUse(true)
}

async function levelActivityStudentIds(studentIds: Types.ObjectId[], levelId: Types.ObjectId) {
  if (!studentIds.length) return new Set<string>()
  const [fromProgress, fromAttempts] = await Promise.all([
    Progress.aggregate([
      { $match: { studentId: { $in: studentIds } } },
      { $unwind: '$levels' },
      {
        $match: {
          'levels.levelId': levelId,
          $or: [
            { 'levels.status': { $in: ['in-progress', 'completed'] } },
            { 'levels.lessons.0': { $exists: true } },
            { 'levels.totalTimeMs': { $gt: 0 } },
          ],
        },
      },
      { $group: { _id: '$studentId' } },
    ]).allowDiskUse(true),
    ActivityAttempt.distinct('studentId', { studentId: { $in: studentIds }, levelId }),
  ])
  const ids = new Set<string>()
  for (const row of fromProgress) ids.add(String(row._id))
  for (const id of fromAttempts) ids.add(String(id))
  return ids
}

export async function kgVerifiedCompletions(
  schoolId: string,
  studentIds: Types.ObjectId[],
  from?: Date,
  to?: Date,
) {
  type Completion = {
    studentId: Types.ObjectId
    completedAt: Date
    levelId: string
    levelNumber: number
    levelTitle: string
    source: 'kg_alphabet' | 'kg_level2' | 'kg_continuation'
  }
  if (!studentIds.length) return [] as Completion[]
  const completedAt: Record<string, unknown> = { $exists: true, $ne: null }
  if (from) completedAt.$gte = from
  if (to) completedAt.$lte = to
  const [level1Rows, level2Rows, continuationRows] = await Promise.all([
    KGAlphabetProgress.find({
      schoolId: oid(schoolId), studentId: { $in: studentIds }, currentIndex: 8, completedAt,
    }).select('studentId completedAt').lean(),
    KGLevel2Progress.find({
      schoolId: oid(schoolId), studentId: { $in: studentIds }, currentIndex: 6, completedAt,
    }).select('studentId completedAt').lean(),
    KGContinuationProgress.find({
      schoolId: oid(schoolId), studentId: { $in: studentIds }, completedAt,
    }).select('studentId level currentIndex completedAt').lean(),
  ])
  return [
    ...level1Rows.map((row) => ({
      studentId: row.studentId, completedAt: row.completedAt!, levelId: 'kg-alphabet-l1',
      levelNumber: 1, levelTitle: 'KG Alphabet Level 1', source: 'kg_alphabet' as const,
    })),
    ...level2Rows.map((row) => ({
      studentId: row.studentId, completedAt: row.completedAt!, levelId: 'kg-level2-l2',
      levelNumber: 2, levelTitle: 'KG Level 2', source: 'kg_level2' as const,
    })),
    ...continuationRows
      .filter((row) => row.currentIndex === continuationLesson(row.level as 3 | 4 | 5 | 6).letters.length)
      .map((row) => ({
        studentId: row.studentId, completedAt: row.completedAt!, levelId: `kg-continuation-l${row.level}`,
        levelNumber: row.level, levelTitle: `KG Level ${row.level}`, source: 'kg_continuation' as const,
      })),
  ]
}

async function teacherCountForGrade(schoolId: string, grade: number | undefined, division?: ClassDivision) {
  if (grade === undefined) return Teacher.countDocuments({ schoolId: oid(schoolId), status: 'active' })
  if (grade === 0) {
    const assignment = await KGClassAssignment.findOne({
      schoolId: oid(schoolId), grade: 0, className: 'KG-A',
    }).select('primaryTeacherId').lean()
    if (!assignment?.primaryTeacherId) return 0
    return Teacher.countDocuments({
      _id: assignment.primaryTeacherId,
      schoolId: oid(schoolId),
      status: 'active',
      teacherScope: 'KG_A',
    })
  }
  const teachers = await Teacher.find({ schoolId: oid(schoolId), status: 'active' })
    .select('assignedClasses assignedGrade teacherScope').lean()
  return teachers.filter((teacher) => {
    if (teacher.teacherScope === 'KG_A') return false
    const assignments: Array<{ grade: number; division?: ClassDivision }> = teacher.assignedClasses?.length
      ? teacher.assignedClasses
      : teacher.assignedGrade === undefined ? [] : [{ grade: teacher.assignedGrade, division: undefined }]
    return assignments.some((assignment) =>
      assignment.grade === grade && (!division || !assignment.division || assignment.division === division),
    )
  }).length
}

export const LearningProgressService = {
  metricDefinitions: LEARNING_PROGRESS_METRIC_DEFINITIONS,

  async overview(scope: LearningProgressScope, filters: LearningProgressFilters = {}) {
    const roster = await loadRoster(scope, filters)
    const studentIds = roster.map((s) => s._id)
    const teacherCount = scope.teacherId ? 1 : await teacherCountForGrade(scope.schoolId, filters.grade, filters.division)

    if (!studentIds.length) {
      return {
        scope: { schoolId: scope.schoolId, teacherId: scope.teacherId || null },
        filters: {
          grade: filters.grade ?? null,
          className: filters.className ?? null,
          division: filters.division ?? null,
          from: filters.from?.toISOString() ?? null,
          to: filters.to?.toISOString() ?? null,
        },
        definitions: LEARNING_PROGRESS_METRIC_DEFINITIONS,
        metrics: {
          enrolledStudents: 0,
          teacherCount,
          studentsWithLearningActivity: 0,
          uniqueVerifiedLevelCompletions: 0,
          studentsWhoCompletedAtLeastOneLevel: 0,
          studentsInProgress: 0,
          activeLearnersInPeriod: 0,
          timeSpentMinutes: null as number | null,
          measuredLearningTime: noMeasuredTime,
        },
        recentCompletions: [] as unknown[],
        gradeBreakdown: [] as unknown[],
      }
    }

    const dateMatch: Record<string, Date> = {}
    if (filters.from) dateMatch.$gte = filters.from
    if (filters.to) dateMatch.$lte = filters.to
    const hasDate = Object.keys(dateMatch).length > 0

    const [completions, kgCompletions, attemptStats, kgAttemptStats, kgLevel2AttemptStats, kgContinuationAttemptStats, inProgressRows, measuredTime] = await Promise.all([
      verifiedCompletions(studentIds, filters.from, filters.to),
      kgVerifiedCompletions(
        scope.schoolId,
        roster.filter((s) => s.grade === 0).map((s) => s._id),
        filters.from,
        filters.to,
      ),
      ActivityAttempt.aggregate([
        {
          $match: {
            studentId: { $in: studentIds },
            ...(hasDate ? { createdAt: dateMatch } : {}),
          },
        },
        {
          $group: {
            _id: null,
            students: { $addToSet: '$studentId' },
            totalTimeMs: { $sum: '$timeTakenMs' },
          },
        },
      ]).allowDiskUse(true),
      KGAlphabetAttempt.aggregate([
        {
          $match: {
            schoolId: oid(scope.schoolId),
            studentId: { $in: roster.filter((s) => s.grade === 0).map((s) => s._id) },
            ...(hasDate ? { createdAt: dateMatch } : {}),
          },
        },
        {
          $group: {
            _id: null,
            students: { $addToSet: '$studentId' },
            totalTimeMs: { $sum: '$timeSpentMs' },
          },
        },
      ]).allowDiskUse(true),
      KGLevel2Attempt.aggregate([
        { $match: { schoolId: oid(scope.schoolId), studentId: { $in: roster.filter((s) => s.grade === 0).map((s) => s._id) }, ...(hasDate ? { createdAt: dateMatch } : {}) } },
        { $group: { _id: null, students: { $addToSet: '$studentId' } } },
      ]).allowDiskUse(true),
      KGContinuationAttempt.aggregate([
        { $match: { schoolId: oid(scope.schoolId), studentId: { $in: roster.filter((s) => s.grade === 0).map((s) => s._id) }, ...(hasDate ? { createdAt: dateMatch } : {}) } },
        { $group: { _id: null, students: { $addToSet: '$studentId' } } },
      ]).allowDiskUse(true),
      Progress.aggregate([
        { $match: { studentId: { $in: studentIds } } },
        { $unwind: '$levels' },
        { $match: { 'levels.status': 'in-progress' } },
        { $group: { _id: '$studentId' } },
      ]).allowDiskUse(true),
      measuredTimeByStudent(scope.schoolId, studentIds, filters.from, filters.to),
    ])

    const completedStudentIds = new Set(completions.map((c) => String(c.studentId)))
    for (const row of kgCompletions) completedStudentIds.add(String(row.studentId))

    // Unique verified completions: curriculum pairs + KG L1 only when that student has no curriculum completion yet counted in period.
    const curriculumPairs = new Set(completions.map((c) => `${c.studentId}:${c.levelId}`))
    const kgCompletionPairs = new Set(kgCompletions.map((row) => `${row.studentId}:${row.levelId}`))
    const uniqueVerified = curriculumPairs.size + kgCompletionPairs.size

    const activityStudents = new Set<string>()
    for (const id of attemptStats[0]?.students || []) activityStudents.add(String(id))
    for (const id of kgAttemptStats[0]?.students || []) activityStudents.add(String(id))
    for (const id of kgLevel2AttemptStats[0]?.students || []) activityStudents.add(String(id))
    for (const id of kgContinuationAttemptStats[0]?.students || []) activityStudents.add(String(id))

    for (const studentId of measuredTime.keys()) activityStudents.add(studentId)

    // In progress = Progress status in-progress, OR activity without any verified completion yet.
    const studentsInProgressSet = new Set(inProgressRows.map((row) => String(row._id)))
    for (const id of activityStudents) {
      if (!completedStudentIds.has(id)) studentsInProgressSet.add(id)
    }
    const studentsInProgress = studentsInProgressSet.size

    const totalTimeMs =
      Number(attemptStats[0]?.totalTimeMs || 0) + Number(kgAttemptStats[0]?.totalTimeMs || 0)

    const levelIds = [...new Set(completions.map((c) => String(c.levelId)))]
    const levels = levelIds.length
      ? await Level.find({ _id: { $in: levelIds.map((id) => new Types.ObjectId(id)) } })
          .select('title number classId')
          .lean()
      : []
    const levelMap = new Map(levels.map((level) => [String(level._id), level]))
    const classIds = [...new Set(levels.map((level) => String(level.classId)))]
    const classes = classIds.length
      ? await CurriculumClass.find({ _id: { $in: classIds } }).select('grade name').lean()
      : []
    const classMap = new Map(classes.map((klass) => [String(klass._id), klass]))
    const rosterMap = new Map(roster.map((s) => [String(s._id), s]))

    const recentCompletions = [
      ...completions.map((c) => {
        const student = rosterMap.get(String(c.studentId))
        const level = levelMap.get(String(c.levelId))
        const klass = level ? classMap.get(String(level.classId)) : undefined
        return {
          studentId: String(c.studentId),
          fullName: student?.fullName || 'Unknown',
          rollNumber: student?.rollNumber || '',
          grade: student?.grade ?? klass?.grade ?? null,
          className: student?.className || null,
          levelId: String(c.levelId),
          levelNumber: level?.number ?? null,
          levelTitle: level?.title || 'Level',
          completedAt: c.completedAt ? new Date(c.completedAt).toISOString() : null,
          totalTimeMs: typeof c.totalTimeMs === 'number' && c.totalTimeMs > 0 ? c.totalTimeMs : null,
          source: 'progress' as const,
        }
      }),
      ...kgCompletions.map((c) => {
        const student = rosterMap.get(String(c.studentId))
        return {
          studentId: String(c.studentId),
          fullName: student?.fullName || 'Unknown',
          rollNumber: student?.rollNumber || '',
          grade: 0,
          className: student?.className || null,
          levelId: c.levelId,
          levelNumber: c.levelNumber,
          levelTitle: c.levelTitle,
          completedAt: c.completedAt ? new Date(c.completedAt).toISOString() : null,
          totalTimeMs: null as number | null,
          source: c.source,
        }
      }),
    ]
      .sort((a, b) => {
        const at = a.completedAt ? Date.parse(a.completedAt) : 0
        const bt = b.completedAt ? Date.parse(b.completedAt) : 0
        return bt - at
      })
      .slice(0, 20)

    const grades = [...new Set(roster.map((s) => s.grade))].sort((a, b) => a - b)
    const gradeBreakdown = grades.map((grade) => {
      const group = roster.filter((s) => s.grade === grade)
      const groupIds = new Set(group.map((s) => String(s._id)))
      const completedInGrade = completions.filter((c) => groupIds.has(String(c.studentId)))
      const kgInGrade = grade === 0 ? kgCompletions.filter((c) => groupIds.has(String(c.studentId))) : []
      const studentsCompleted = new Set([
        ...completedInGrade.map((c) => String(c.studentId)),
        ...kgInGrade.map((c) => String(c.studentId)),
      ])
      const withActivity = [...groupIds].filter((id) => activityStudents.has(id)).length
      const uniqueCompletions = new Set([
        ...completedInGrade.map((c) => `${c.studentId}:${c.levelId}`),
        ...kgInGrade.map((c) => `${c.studentId}:${c.levelId}`),
      ]).size
      // Same definition as overview: Progress in-progress ∪ activity without verified completion.
      const inProgressInGrade = [...groupIds].filter((id) => {
        if (studentsCompleted.has(id)) return false
        return studentsInProgressSet.has(id) || activityStudents.has(id)
      }).length
      return {
        grade,
        enrolledStudents: group.length,
        studentsWithLearningActivity: withActivity,
        uniqueVerifiedLevelCompletions: uniqueCompletions,
        studentsWhoCompletedAtLeastOneLevel: studentsCompleted.size,
        studentsInProgress: inProgressInGrade,
        studentsNotStarted: Math.max(0, group.length - withActivity),
        measuredLearningTime: sumMeasuredTime([...groupIds].map(id => measuredTime.get(id) || noMeasuredTime)),
      }
    })

    return {
      scope: { schoolId: scope.schoolId, teacherId: scope.teacherId || null },
      filters: {
        grade: filters.grade ?? null,
        className: filters.className ?? null,
        division: filters.division ?? null,
        from: filters.from?.toISOString() ?? null,
        to: filters.to?.toISOString() ?? null,
      },
      definitions: LEARNING_PROGRESS_METRIC_DEFINITIONS,
      metrics: {
        enrolledStudents: roster.length,
        teacherCount,
        studentsWithLearningActivity: activityStudents.size,
        uniqueVerifiedLevelCompletions: uniqueVerified,
        studentsWhoCompletedAtLeastOneLevel: completedStudentIds.size,
        studentsInProgress,
        // When no date filter is set, active learners = students with any recorded activity.
        activeLearnersInPeriod: activityStudents.size,
        measuredLearningTime: sumMeasuredTime(measuredTime.values()),
        timeSpentMinutes:
          totalTimeMs > 0
            ? Math.round(totalTimeMs / 60000)
            : activityStudents.size === 0
              ? null
              : 0,
      },
      recentCompletions,
      gradeBreakdown,
    }
  },

  async classActivities(scope: LearningProgressScope, grade?: number, division?: ClassDivision) {
    if (grade !== undefined && (!Number.isInteger(grade) || grade < 0 || grade > 10)) {
      throw ApiError.badRequest('grade must be 0–10')
    }
    if (division && (!isClassDivision(division) || grade === undefined || grade === 0)) {
      throw ApiError.badRequest('A division filter requires a grade from 1 to 10')
    }
    const conditions: Record<string, unknown>[] = [
      scope.teacherId
        ? await teacherStudentFilter(scope.schoolId, scope.teacherId)
        : { schoolId: oid(scope.schoolId) },
    ]
    if (grade !== undefined) {
      conditions.push(grade === 0 ? { grade: 0, className: 'KG-A' } : { grade })
    } else {
      conditions.push({ $or: [{ grade: { $ne: 0 } }, { grade: 0, className: 'KG-A' }] })
    }
    if (division) conditions.push({ division })
    const roster = await Student.find({ $and: conditions })
      .select('_id fullName grade className division').lean()
    const studentIds = roster.map((student) => student._id)
    if (!studentIds.length) return []

    const kgStudentIds = roster.filter((student) => student.grade === 0).map((student) => student._id)
    const [curriculumAttempts, alphabetAttempts, level2Attempts, continuationAttempts] = await Promise.all([
      ActivityAttempt.find({ studentId: { $in: studentIds } })
        .sort({ createdAt: -1, _id: -1 }).limit(40)
        .select('studentId activityId levelId correct createdAt').lean(),
      kgStudentIds.length ? KGAlphabetAttempt.find({
        schoolId: oid(scope.schoolId), studentId: { $in: kgStudentIds },
      }).sort({ createdAt: -1, _id: -1 }).limit(40).select('studentId level letter outcome createdAt').lean() : [],
      kgStudentIds.length ? KGLevel2Attempt.find({
        schoolId: oid(scope.schoolId), studentId: { $in: kgStudentIds },
      }).sort({ createdAt: -1, _id: -1 }).limit(40).select('studentId index letter outcome createdAt').lean() : [],
      kgStudentIds.length ? KGContinuationAttempt.find({
        schoolId: oid(scope.schoolId), studentId: { $in: kgStudentIds },
      }).sort({ createdAt: -1, _id: -1 }).limit(40).select('studentId level index letter outcome createdAt').lean() : [],
    ])

    const activityIds = [...new Set(curriculumAttempts.map((attempt) => String(attempt.activityId)))]
    const levelIds = [...new Set(curriculumAttempts.map((attempt) => String(attempt.levelId)))]
    const [activities, levels] = await Promise.all([
      activityIds.length ? Activity.find({ _id: { $in: activityIds } }).select('title').lean() : [],
      levelIds.length ? Level.find({ _id: { $in: levelIds } }).select('title number').lean() : [],
    ])
    const rosterById = new Map(roster.map((student) => [String(student._id), student]))
    const activityTitles = new Map(activities.map((activity) => [String(activity._id), activity.title]))
    const levelTitles = new Map(levels.map((level) => [String(level._id), level.title]))
    const rows = [
      ...curriculumAttempts.map((attempt) => {
        const student = rosterById.get(String(attempt.studentId))
        return {
          id: String(attempt._id), grade: student?.grade ?? null, className: student?.className ?? null, division: student?.division ?? null,
          studentId: String(attempt.studentId), studentName: student?.fullName ?? '',
          activityTitle: activityTitles.get(String(attempt.activityId)) || 'Learning activity',
          levelTitle: levelTitles.get(String(attempt.levelId)) || 'Level',
          outcome: attempt.correct ? 'correct' : 'incorrect',
          source: 'curriculum',
          createdAt: attempt.createdAt.toISOString(),
        }
      }),
      ...alphabetAttempts.map((attempt) => {
        const student = rosterById.get(String(attempt.studentId))
        return {
          id: String(attempt._id), grade: 0, className: student?.className ?? null, division: student?.division ?? null,
          studentId: String(attempt.studentId), studentName: student?.fullName ?? '',
          activityTitle: `Letter ${attempt.letter}`,
          levelTitle: `KG Level ${attempt.level}`,
          outcome: attempt.outcome,
          source: 'kg_alphabet',
          createdAt: attempt.createdAt.toISOString(),
        }
      }),
      ...level2Attempts.map((attempt) => {
        const student = rosterById.get(String(attempt.studentId))
        return {
          id: String(attempt._id), grade: 0, className: student?.className ?? null, division: student?.division ?? null,
          studentId: String(attempt.studentId), studentName: student?.fullName ?? '',
          activityTitle: `Letter ${attempt.letter}`,
          levelTitle: 'KG Level 2',
          outcome: attempt.outcome,
          source: 'kg_level2',
          createdAt: attempt.createdAt.toISOString(),
        }
      }),
      ...continuationAttempts.map((attempt) => {
        const student = rosterById.get(String(attempt.studentId))
        return {
          id: String(attempt._id), grade: 0, className: student?.className ?? null, division: student?.division ?? null,
          studentId: String(attempt.studentId), studentName: student?.fullName ?? '',
          activityTitle: `Letter ${attempt.letter}`,
          levelTitle: `KG Level ${attempt.level}`,
          outcome: attempt.outcome,
          source: 'kg_continuation',
          createdAt: attempt.createdAt.toISOString(),
        }
      }),
    ]
    rows.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    return rows.slice(0, 30)
  },

  async levelsForGrade(scope: LearningProgressScope, grade: number) {
    if (!Number.isInteger(grade) || grade < 0 || grade > 10) throw ApiError.badRequest('grade must be 0–10')
    // Ensure caller is scoped (school exists via auth); roster not required to list curriculum.
    void scope
    const klass = await CurriculumClass.findOne({ grade, status: 'active' }).select('_id name grade').lean()
    if (!klass) return { grade, classId: null, levels: [] as unknown[] }
    const levels = await Level.find({ classId: klass._id, status: 'active', availability: 'PUBLISHED' })
      .select('_id number title place order')
      .sort({ order: 1, number: 1 })
      .lean()
    return {
      grade,
      classId: String(klass._id),
      levels: levels.map((level) => ({
        id: String(level._id),
        number: level.number,
        title: level.title,
        place: level.place,
        order: level.order,
      })),
    }
  },

  async levelReport(scope: LearningProgressScope, levelId: string, filters: LearningProgressFilters = {}) {
    const levelObjectId = oid(levelId)
    const level = await Level.findById(levelObjectId)
      .select('_id number title place classId status availability curriculumVersion')
      .lean()
    if (!level) throw ApiError.notFound('Level not found')
    const klass = await CurriculumClass.findById(level.classId).select('grade name').lean()
    if (!klass) throw ApiError.notFound('Curriculum class for level not found')

    const rosterFilters: LearningProgressFilters = {
      ...filters,
      grade: filters.grade !== undefined ? filters.grade : klass.grade,
    }
    // Level reports are always scoped to the level's curriculum grade unless explicitly filtered further by className/search.
    if (rosterFilters.grade !== klass.grade) {
      // Empty eligible set when asking for a mismatched grade.
      return {
        level: {
          id: String(level._id),
          number: level.number,
          title: level.title,
          place: level.place,
          curriculumVersion: level.curriculumVersion,
          grade: klass.grade,
          availability: level.availability,
        },
        filters: {
          grade: rosterFilters.grade,
          className: filters.className ?? null,
          division: filters.division ?? null,
          state: filters.state ?? null,
          from: filters.from?.toISOString() ?? null,
          to: filters.to?.toISOString() ?? null,
        },
        definitions: LEARNING_PROGRESS_METRIC_DEFINITIONS,
        summary: {
          eligibleStudents: 0,
          completed: 0,
          inProgress: 0,
          notStarted: 0,
          completionRate: null as number | null,
        },
        students: [],
        pagination: { page: filters.page || 1, limit: filters.limit || 25, total: 0, pages: 0 },
      }
    }

    const roster = await loadRoster(scope, rosterFilters)
    const studentIds = roster.map((s) => s._id)

    const [progressRows, activityIds] = await Promise.all([
      studentIds.length
        ? Progress.aggregate([
            { $match: { studentId: { $in: studentIds } } },
            { $unwind: '$levels' },
            { $match: { 'levels.levelId': levelObjectId } },
            {
              $group: {
                _id: '$studentId',
                statuses: { $addToSet: '$levels.status' },
                completedAt: { $min: '$levels.completedAt' },
                totalTimeMs: { $max: '$levels.totalTimeMs' },
                hasLessons: { $max: { $cond: [{ $gt: [{ $size: { $ifNull: ['$levels.lessons', []] } }, 0] }, 1, 0] } },
              },
            },
          ]).allowDiskUse(true)
        : Promise.resolve([]),
      levelActivityStudentIds(studentIds, levelObjectId),
    ])

    const progressByStudent = new Map<
      string,
      { state: LearningProgressState; completedAt: string | null; totalTimeMs: number | null }
    >()

    for (const row of progressRows) {
      const statuses: string[] = row.statuses || []
      let state: LearningProgressState = 'not_started'
      if (statuses.includes('completed')) state = 'completed'
      else if (statuses.includes('in-progress') || row.hasLessons || activityIds.has(String(row._id))) {
        state = 'in_progress'
      } else if (activityIds.has(String(row._id))) {
        state = 'in_progress'
      }
      // Date filter on completed: if filtering by completion date and completed outside range, treat as not counting as completed in this view.
      let completedAt = row.completedAt ? new Date(row.completedAt).toISOString() : null
      if (state === 'completed' && (filters.from || filters.to)) {
        const ts = row.completedAt ? +new Date(row.completedAt) : null
        const inRange =
          ts !== null &&
          (!filters.from || ts >= +filters.from) &&
          (!filters.to || ts <= +filters.to)
        if (!inRange) {
          // Still completed historically, but excluded from "completed in period" — show as completed only when no date filter intent for roster state.
          // For level reports with date filters, completed means "completed within the selected period".
          state = activityIds.has(String(row._id)) || statuses.includes('in-progress') || row.hasLessons
            ? 'in_progress'
            : 'not_started'
          completedAt = null
        }
      }
      progressByStudent.set(String(row._id), {
        state,
        completedAt,
        totalTimeMs: typeof row.totalTimeMs === 'number' && row.totalTimeMs > 0 ? row.totalTimeMs : null,
      })
    }

    for (const id of activityIds) {
      if (!progressByStudent.has(id)) {
        progressByStudent.set(id, { state: 'in_progress', completedAt: null, totalTimeMs: null })
      } else {
        const existing = progressByStudent.get(id)!
        if (existing.state === 'not_started') {
          progressByStudent.set(id, { ...existing, state: 'in_progress' })
        }
      }
    }

    const classified = roster.map((student) => {
      const info = progressByStudent.get(String(student._id))
      const state: LearningProgressState = info?.state || 'not_started'
      return {
        studentId: String(student._id),
        fullName: student.fullName,
        rollNumber: student.rollNumber,
        grade: student.grade,
        className: student.className || null,
        state,
        completedAt: info?.completedAt || null,
        totalTimeMs: info?.totalTimeMs ?? null,
      }
    })

    const completed = classified.filter((row) => row.state === 'completed')
    const inProgress = classified.filter((row) => row.state === 'in_progress')
    const notStarted = classified.filter((row) => row.state === 'not_started')

    let rows = classified
    if (filters.state) rows = classified.filter((row) => row.state === filters.state)

    const page = filters.page || 1
    const limit = filters.limit || 25
    const total = rows.length
    const start = (page - 1) * limit
    const pageRows = rows.slice(start, start + limit)

    return {
      level: {
        id: String(level._id),
        number: level.number,
        title: level.title,
        place: level.place,
        curriculumVersion: level.curriculumVersion,
        grade: klass.grade,
        availability: level.availability,
      },
      filters: {
        grade: rosterFilters.grade,
        className: filters.className ?? null,
        division: filters.division ?? null,
        state: filters.state ?? null,
        from: filters.from?.toISOString() ?? null,
        to: filters.to?.toISOString() ?? null,
      },
      definitions: LEARNING_PROGRESS_METRIC_DEFINITIONS,
      summary: {
        eligibleStudents: roster.length,
        completed: completed.length,
        inProgress: inProgress.length,
        notStarted: notStarted.length,
        completionRate: completionRatePercent(completed.length, roster.length),
      },
      students: pageRows,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit) || 0,
      },
    }
  },

  async studentDetail(scope: LearningProgressScope, studentId: string) {
    const id = oid(studentId)
    const teacherFilter = scope.teacherId
      ? await teacherStudentFilter(scope.schoolId, scope.teacherId)
      : { schoolId: oid(scope.schoolId) }
    const student = await Student.findOne({
      $and: [{ _id: id }, teacherFilter],
    })
      .select('_id fullName rollNumber grade className status teacherId')
      .lean()
    if (!student) throw ApiError.notFound('Student not found within your school and role')

    const [progressDocs, attemptsByLevel, kgProgress] = await Promise.all([
      Progress.find({ studentId: id }).select('classId curriculumVersion levels xp lastActivityAt').lean(),
      ActivityAttempt.aggregate([
        { $match: { studentId: id } },
        {
          $group: {
            _id: '$levelId',
            attempts: { $sum: 1 },
            totalTimeMs: { $sum: '$timeTakenMs' },
            lastAttemptAt: { $max: '$createdAt' },
          },
        },
      ]).allowDiskUse(true),
      student.grade === 0
        ? KGAlphabetProgress.findOne({ studentId: id }).select('currentIndex completedAt xp').lean()
        : Promise.resolve(null),
    ])

    const levelIds = new Set<string>()
    for (const doc of progressDocs) {
      for (const level of doc.levels) levelIds.add(String(level.levelId))
    }
    for (const row of attemptsByLevel) {
      if (row._id) levelIds.add(String(row._id))
    }
    const levels = levelIds.size
      ? await Level.find({ _id: { $in: [...levelIds].map((x) => new Types.ObjectId(x)) } })
          .select('title number classId')
          .lean()
      : []
    const levelMap = new Map(levels.map((level) => [String(level._id), level]))
    const attemptMap = new Map(attemptsByLevel.map((row) => [String(row._id), row]))

    type LevelHistoryRow = {
      levelId: string
      levelNumber: number | null
      levelTitle: string
      state: LearningProgressState
      completedAt: string | null
      totalTimeMs: number | null
      attemptCount: number
      curriculumVersion: string
      source: 'progress' | 'kg_alphabet'
    }

    const levelHistory: LevelHistoryRow[] = progressDocs.flatMap((doc) =>
      doc.levels
        .filter((level) => level.status === 'completed' || level.status === 'in-progress' || (level.lessons?.length ?? 0) > 0)
        .map((level) => {
          const meta = levelMap.get(String(level.levelId))
          const attempts = attemptMap.get(String(level.levelId))
          return {
            levelId: String(level.levelId),
            levelNumber: meta?.number ?? null,
            levelTitle: meta?.title || 'Level',
            state: (level.status === 'completed'
              ? 'completed'
              : level.status === 'in-progress' || (level.lessons?.length ?? 0) > 0
                ? 'in_progress'
                : 'not_started') as LearningProgressState,
            completedAt: level.completedAt ? new Date(level.completedAt).toISOString() : null,
            totalTimeMs:
              typeof level.totalTimeMs === 'number' && level.totalTimeMs > 0
                ? level.totalTimeMs
                : attempts?.totalTimeMs
                  ? Number(attempts.totalTimeMs)
                  : null,
            attemptCount: Number(attempts?.attempts || 0),
            curriculumVersion: doc.curriculumVersion,
            source: 'progress' as const,
          }
        }),
    )

    // Include attempt-only levels not yet on Progress.
    for (const [levelId, attempts] of attemptMap) {
      if (levelHistory.some((row) => row.levelId === levelId)) continue
      const meta = levelMap.get(levelId)
      levelHistory.push({
        levelId,
        levelNumber: meta?.number ?? null,
        levelTitle: meta?.title || 'Level',
        state: 'in_progress',
        completedAt: null,
        totalTimeMs: Number(attempts.totalTimeMs) || null,
        attemptCount: Number(attempts.attempts || 0),
        curriculumVersion: progressDocs[0]?.curriculumVersion || 'legacy',
        source: 'progress',
      })
    }

    if (student.grade === 0 && kgProgress) {
      const kgComplete = Boolean(kgProgress.completedAt) && (kgProgress.currentIndex ?? 0) === 8
      levelHistory.unshift({
        levelId: 'kg-alphabet-l1',
        levelNumber: 1,
        levelTitle: 'KG Alphabet (A–D)',
        state: kgComplete ? 'completed' : (kgProgress.currentIndex ?? 0) > 0 ? 'in_progress' : 'not_started',
        completedAt: kgProgress.completedAt ? new Date(kgProgress.completedAt).toISOString() : null,
        totalTimeMs: null,
        attemptCount: 0,
        curriculumVersion: 'kg-alphabet-pilot',
        source: 'kg_alphabet' as const,
      })
    }

/*
 * CURRENT PUBLISHED STUDENT CURRICULUM
 * Only actual Progress and ActivityAttempt records.
 * No dummy percentage or generated completion.
 */

const currentClass = await CurriculumClass.findOne({
  grade: student.grade,
  status: 'active',
})
  .select('_id')
  .lean()

const publishedLevels = currentClass
  ? await Level.find({
      classId: currentClass._id,
      status: 'active',
      availability: 'PUBLISHED',
    })
      .select('_id number title order')
      .sort({ order: 1, number: 1 })
      .lean()
  : []

const publishedLessons = publishedLevels.length
  ? await Lesson.find({
      levelId: {
        $in: publishedLevels.map((level) => level._id),
      },
      status: 'active',
    })
      .select('_id levelId title order')
      .sort({ order: 1 })
      .lean()
  : []

const lessonAttempts = publishedLessons.length
  ? await ActivityAttempt.aggregate([
      {
        $match: {
          studentId: id,
          lessonId: {
            $in: publishedLessons.map((lesson) => lesson._id),
          },
        },
      },
      {
        $group: {
          _id: '$lessonId',
          attempts: { $sum: 1 },
        },
      },
    ]).allowDiskUse(true)
  : []

const lessonAttemptsMap = new Map(
  lessonAttempts.map((row) => [
    String(row._id),
    Number(row.attempts),
  ])
)

const savedLessons = new Map<
  string,
  {
    completed: boolean
    completedAt: string | null
    completedActivities: number
    hasActivity: boolean
  }
>()

for (const doc of progressDocs) {
  for (const level of doc.levels) {
    for (const lesson of level.lessons || []) {
      const key = String(lesson.lessonId)
      const previous = savedLessons.get(key)
      const completed = Boolean(lesson.completed)

      savedLessons.set(key, {
        completed:
          completed || Boolean(previous?.completed),

        completedAt:
          completed && lesson.completedAt
            ? new Date(lesson.completedAt).toISOString()
            : previous?.completedAt ?? null,

        completedActivities: Math.max(
          previous?.completedActivities ?? 0,
          lesson.completedActivityIds?.length ?? 0
        ),

        hasActivity:
          Boolean(previous?.hasActivity) ||
          (lesson.completedActivityIds?.length ?? 0) > 0 ||
          (lesson.totalTimeMs ?? 0) > 0,
      })
    }
  }
}

const curriculum = {
  grade: student.grade,

  levels: publishedLevels.map((level) => ({
    levelId: String(level._id),
    levelNumber: level.number,
    levelTitle: level.title,

    lessons: publishedLessons
      .filter(
        (lesson) =>
          String(lesson.levelId) === String(level._id)
      )
      .map((lesson) => {
        const key = String(lesson._id)
        const saved = savedLessons.get(key)
        const attempts =
          lessonAttemptsMap.get(key) ?? 0

        return {
          lessonId: key,
          title: lesson.title,
          order: lesson.order,

          state: saved?.completed
            ? ('completed' as const)
            : saved?.hasActivity || attempts > 0
              ? ('in_progress' as const)
              : ('not_started' as const),

          completedAt: saved?.completedAt ?? null,

          completedActivities:
            saved?.completedActivities ?? 0,

          attemptCount: attempts,
        }
      }),
  })),
}


/*
 * REAL STUDENT ACTIVITY HISTORY
 * Read-only records from MongoDB.
 * Show the latest 50 attempts.
 */

const recentAttemptDocs = await ActivityAttempt.find({
  studentId: id,
})
  .select(
    '_id activityId lessonId levelId correct score ' +
    'attemptNumber submittedAt timeTakenMs hintsUsed'
  )
  .sort({ submittedAt: -1, _id: -1 })
  .limit(50)
  .lean()

// Fetch original activity and lesson titles
const [activityDocs, lessonDocs] = await Promise.all([
  Activity.find({
    _id: {
      $in: recentAttemptDocs.map(
        (attempt) => attempt.activityId
      ),
    },
  })
    .select('_id title type')
    .lean(),

  Lesson.find({
    _id: {
      $in: recentAttemptDocs.map(
        (attempt) => attempt.lessonId
      ),
    },
  })
    .select('_id title')
    .lean(),
])

const activityMap = new Map(
  activityDocs.map((activity) => [
    String(activity._id),
    activity,
  ])
)

const lessonMap = new Map(
  lessonDocs.map((lesson) => [
    String(lesson._id),
    lesson,
  ])
)

const recentAttempts = {
  total: attemptsByLevel.reduce(
    (sum, row) => sum + Number(row.attempts || 0),
    0
  ),

  items: recentAttemptDocs.map((attempt) => {
    const activity = activityMap.get(
      String(attempt.activityId)
    )

    const lesson = lessonMap.get(
      String(attempt.lessonId)
    )

    const level = levelMap.get(
      String(attempt.levelId)
    )

    return {
      id: String(attempt._id),

      levelId: String(attempt.levelId),
      levelTitle: level?.title ?? null,

      lessonId: String(attempt.lessonId),
      lessonTitle: lesson?.title ?? null,

      activityId: String(attempt.activityId),
      activityTitle: activity?.title ?? null,
      activityType: activity?.type ?? null,

      correct: Boolean(attempt.correct),
      score: Number(attempt.score),

      attemptNumber: Number(attempt.attemptNumber),

      submittedAt: attempt.submittedAt
        ? new Date(attempt.submittedAt).toISOString()
        : null,

      timeTakenMs: Number(attempt.timeTakenMs || 0),
      hintsUsed: Number(attempt.hintsUsed || 0),
    }
  }),
}


/*
 * RECORDED LEARNING JOURNEY
 * Combines saved Progress lessons and ActivityAttempt records.
 * Read-only: never modifies student progress.
 */

type RecordedLessonRow = {
  levelId: string
  lessonId: string
  completed: boolean
  completedAt: string | null
  completedActivityIds: Set<string>
  hasActivity: boolean
  attemptCount: number
  lastAttemptAt: string | null
}

const recordedLessonMap = new Map<string, RecordedLessonRow>()

function getRecordedLesson(
  levelId: string,
  lessonId: string
): RecordedLessonRow {
  const key = `${levelId}:${lessonId}`
  const existing = recordedLessonMap.get(key)

  if (existing) return existing

  const created: RecordedLessonRow = {
    levelId,
    lessonId,
    completed: false,
    completedAt: null,
    completedActivityIds: new Set<string>(),
    hasActivity: false,
    attemptCount: 0,
    lastAttemptAt: null,
  }

  recordedLessonMap.set(key, created)
  return created
}

// 1. Get actual saved lesson progress
for (const doc of progressDocs) {
  for (const level of doc.levels ?? []) {
    for (const lesson of level.lessons ?? []) {
      const row = getRecordedLesson(
        String(level.levelId),
        String(lesson.lessonId)
      )

      if (lesson.completed) {
        row.completed = true

        if (lesson.completedAt) {
          const date = new Date(
            lesson.completedAt
          ).toISOString()

          if (!row.completedAt || date < row.completedAt) {
            row.completedAt = date
          }
        }
      }

      for (const activityId of lesson.completedActivityIds ?? []) {
        row.completedActivityIds.add(String(activityId))
      }

      row.hasActivity =
        row.hasActivity ||
        lesson.completed ||
        (lesson.completedActivityIds?.length ?? 0) > 0 ||
        (lesson.totalTimeMs ?? 0) > 0
    }
  }
}

// 2. Count actual attempts for every lesson
const recordedLessonAttemptRows =
  await ActivityAttempt.aggregate([
    {
      $match: {
        studentId: id,
      },
    },
    {
      $group: {
        _id: {
          levelId: '$levelId',
          lessonId: '$lessonId',
        },
        count: { $sum: 1 },
        lastAttemptAt: { $max: '$submittedAt' },
      },
    },
  ]).allowDiskUse(true)

for (const attempt of recordedLessonAttemptRows) {
  if (!attempt._id?.levelId || !attempt._id?.lessonId) {
    continue
  }

  const row = getRecordedLesson(
    String(attempt._id.levelId),
    String(attempt._id.lessonId)
  )

  row.attemptCount += Number(attempt.count ?? 0)

  row.hasActivity = true

  if (attempt.lastAttemptAt) {
    const date = new Date(
      attempt.lastAttemptAt
    ).toISOString()

    if (!row.lastAttemptAt || date > row.lastAttemptAt) {
      row.lastAttemptAt = date
    }
  }
}

// 3. Resolve lesson names from MongoDB
const recordedLessonIds = [
  ...new Set(
    [...recordedLessonMap.values()].map(
      (row) => row.lessonId
    )
  ),
]
  .filter((value) => Types.ObjectId.isValid(value))
  .map((value) => new Types.ObjectId(value))

const recordedLessonDocs = recordedLessonIds.length
  ? await Lesson.find({
      _id: { $in: recordedLessonIds },
    })
      .select('_id levelId title order')
      .lean()
  : []

const recordedLessonMeta = new Map(
  recordedLessonDocs.map((lesson) => [
    String(lesson._id),
    lesson,
  ])
)

// 4. Build real lesson-wise results
const recordedLessons = [...recordedLessonMap.values()]
  .map((row) => {
    const lesson = recordedLessonMeta.get(row.lessonId)
    const level = levelMap.get(row.levelId)

    const state: LearningProgressState = row.completed
      ? 'completed'
      : row.hasActivity
        ? 'in_progress'
        : 'not_started'

    return {
      levelId: row.levelId,
      levelNumber: level?.number ?? null,
      levelTitle:
        level?.title ?? 'Level record unavailable',

      lessonId: row.lessonId,
      lessonTitle:
        lesson?.title ?? 'Lesson record unavailable',
      lessonOrder: lesson?.order ?? null,

      state,
      completedAt: row.completedAt,
      completedActivities: row.completedActivityIds.size,
      attemptCount: row.attemptCount,
      lastAttemptAt: row.lastAttemptAt,
    }
  })
  .sort((a, b) => {
    return (
      (a.levelNumber ?? 999) -
        (b.levelNumber ?? 999) ||
      (a.lessonOrder ?? 999) -
        (b.lessonOrder ?? 999) ||
      a.lessonId.localeCompare(b.lessonId)
    )
  })

    
const verifiedCompletionsCount = levelHistory.filter((row) => row.state === 'completed').length

    return {
      student: {
        id: String(student._id),
        fullName: student.fullName,
        rollNumber: student.rollNumber,
        grade: student.grade,
        className: student.className || null,
        status: student.status,
      },
      definitions: LEARNING_PROGRESS_METRIC_DEFINITIONS,
      summary: {
        verifiedLevelCompletions: verifiedCompletionsCount,
        inProgressLevels: levelHistory.filter((row) => row.state === 'in_progress').length,
        totalXp: progressDocs.reduce((sum, doc) => sum + (doc.xp || 0), 0),
        lastActivityAt: progressDocs.reduce<string | null>((latest, doc) => {
          if (!doc.lastActivityAt) return latest
          const iso = new Date(doc.lastActivityAt).toISOString()
          return !latest || iso > latest ? iso : latest
        }, null),
      },

      curriculum,
      recentAttempts,
      levels: levelHistory.sort((a, b) => {
        if (a.state === 'completed' && b.state !== 'completed') return -1
        if (b.state === 'completed' && a.state !== 'completed') return 1
        return (b.completedAt || '').localeCompare(a.completedAt || '')
      }),
    }
  },

  async exportLevelCsv(scope: LearningProgressScope, levelId: string, filters: LearningProgressFilters = {}) {
    // Two calls max: probe total, then one full-page fetch capped at 5000 (avoids N page re-aggregations).
    const probe = await this.levelReport(scope, levelId, { ...filters, page: 1, limit: 1 })
    const exportLimit = Math.min(Math.max(probe.pagination.total, 1), 5000)
    const report =
      probe.pagination.total <= 1
        ? probe
        : await this.levelReport(scope, levelId, { ...filters, page: 1, limit: exportLimit })
    const students = report.students

    const header = [
      'student_id',
      'full_name',
      'roll_number',
      'grade',
      'class_name',
      'level_id',
      'level_number',
      'level_title',
      'progress_state',
      'completed_at_utc',
      'time_ms',
    ]
    const lines = [header.join(',')]
    for (const row of students) {
      lines.push(
        [
          csvEscape(row.studentId),
          csvEscape(row.fullName),
          csvEscape(row.rollNumber),
          String(row.grade),
          csvEscape(row.className || ''),
          csvEscape(report.level.id),
          String(report.level.number),
          csvEscape(report.level.title),
          csvEscape(row.state),
          csvEscape(row.completedAt || ''),
          row.totalTimeMs == null ? '' : String(row.totalTimeMs),
        ].join(','),
      )
    }
    return {
      csv: `${lines.join('\n')}\n`,
      records: students.length,
      level: report.level,
      summary: report.summary,
    }
  },
}

function csvEscape(value: string) {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`
  return value
}
