import { LearningEvent } from '../models/LearningEvent'
import { measuredTimeByStudent, noMeasuredTime, sumMeasuredTime } from './learning-time.service'
import { Student } from '../models/Student'
import { Teacher } from '../models/Teacher'
import { Progress } from '../models/Progress'
import { ActivityAttempt } from '../models/ActivityAttempt'
import { MistakeRecord } from '../models/MistakeRecord'
import { activeLevelCountsByGrade } from './curriculum-level-counts'
import { HomePractice } from '../models/HomePractice'
import { teacherStudentFilter } from './teacher-student-access.service'
import type { ClassDivision } from '../constants/class-division'

/** Bounded aggregations: never load every raw attempt for 10,000 learners into Node memory. */
async function dataFor(schoolId: string, teacherId?: string, grade?: number, division?: ClassDivision) {
  const scope = teacherId ? await teacherStudentFilter(schoolId, teacherId) : { schoolId }
  const conditions: Record<string, unknown>[] = [scope, { status: 'active' }]
  if (grade === 0) conditions.push({ grade: 0, className: 'KG-A' })
  else if (grade !== undefined) conditions.push({ grade })
  else conditions.push({ $or: [{ grade: { $ne: 0 } }, { grade: 0, className: 'KG-A' }] })
  if (division) conditions.push({ division })
  const students = await Student.find({ $and: conditions })
    .select('_id fullName grade className division').lean()
  const ids = students.map((student) => student._id)
  const today = new Date(); today.setHours(0, 0, 0, 0)
  const [progress, scores, time, recentEvents] = ids.length ? await Promise.all([
    Progress.aggregate([
      { $match: { studentId: { $in: ids } } },
      { $project: { studentId: 1, xp: 1, lastActivityAt: 1,
        completed: { $size: { $filter: { input: { $ifNull: ['$levels', []] }, as: 'level', cond: { $eq: ['$$level.status', 'completed'] } } } } } },
      { $group: { _id: '$studentId', xp: { $sum: '$xp' }, completedLevels: { $sum: '$completed' }, lastActivityAt: { $max: '$lastActivityAt' } } },
    ]).allowDiskUse(true),
    ActivityAttempt.aggregate([
      { $match: { studentId: { $in: ids } } },
      { $group: { _id: '$studentId', attempts: { $sum: 1 }, totalScore: { $sum: '$score' },
        totalTimeMs: { $sum: '$timeTakenMs' }, lastAttemptAt: { $max: '$createdAt' }, todayAttempts: { $sum: { $cond: [{ $gte: ['$createdAt', today] }, 1, 0] } } } },
    ]).allowDiskUse(true),
    measuredTimeByStudent(schoolId, ids),
    LearningEvent.aggregate([
      { $match: { studentId: { $in: ids }, createdAt: { $gte: new Date(Date.now() - 7 * 86400000) }, type: { $in: ['lesson_started', 'activity_started', 'activity_completed', 'answer_submitted', 'lesson_completed', 'level_completed', 'voice_session_started', 'voice_session_completed', 'speaking_attempt', 'pronunciation_attempt', 'spoken_step_acknowledged'] } } },
      { $group: { _id: '$studentId', lastEventAt: { $max: '$createdAt' } } },
    ]).allowDiskUse(true),
  ]) : [[], [], new Map<string, typeof noMeasuredTime>(), []] as const
  const progressMap = new Map(progress.map((row) => [String(row._id), row]))
  const scoreMap = new Map(scores.map((row) => [String(row._id), row]))
  const eventMap = new Map(recentEvents.map(row => [String(row._id), row.lastEventAt]))
  const rows = students.map((student) => {
    const progressRow = progressMap.get(student._id.toString())
    const scoreRow = scoreMap.get(student._id.toString())
    const attempts = Number(scoreRow?.attempts || 0)
    return { studentId: student._id.toString(), fullName: student.fullName, grade: student.grade,
      className: student.className, division: student.division, xp: Number(progressRow?.xp || 0),
      completedLevels: Number(progressRow?.completedLevels || 0),
      accuracy: attempts ? Math.round(Number(scoreRow.totalScore) / attempts) : 0,
      attempts, totalScore: Number(scoreRow?.totalScore || 0),
      todayAttempts: Number(scoreRow?.todayAttempts || 0),
      learningTimeMinutes: Math.round(Number(scoreRow?.totalTimeMs || 0) / 60000),
      totalTimeMs: Number(scoreRow?.totalTimeMs || 0),
      measuredLearningTime: time.get(String(student._id)) || noMeasuredTime,
      lastActivityAt: [progressRow?.lastActivityAt, scoreRow?.lastAttemptAt, eventMap.get(String(student._id)), time.get(String(student._id))?.lastMeasuredAt]
        .filter(Boolean).map(value => new Date(value)).sort((a,b) => +b - +a)[0],
    }
  })
  if (teacherId) await teacherStudentFilter(schoolId, teacherId)
  return { rows }
}

export const AnalyticsService = {
  async studentDetail(schoolId: string, studentId: string, teacherId?: string) {
    const scope = teacherId ? await teacherStudentFilter(schoolId, teacherId) : { schoolId }
    const student = await Student.findOne({ $and: [{ _id: studentId }, scope] }).lean()
    if (!student) return null
    const homePracticeQuery = async () => {
      const assignedKey = student.grade === 1 ? 'CLASS1_L01_FIRST_DAY' : 'UNIT1_FAVOURITES'
      const assigned = await HomePractice.findOne({ studentId, unitKey: assignedKey })
        .select('unitKey reflection submittedAt audioSizeBytes').lean()
      if (assigned || assignedKey === 'UNIT1_FAVOURITES') return assigned
      return HomePractice.findOne({ studentId, unitKey: 'UNIT1_FAVOURITES' })
        .select('unitKey reflection submittedAt audioSizeBytes').lean()
    }
    const [progress, scoreGroups, recentAttempts, levelCounts, homePractice, measuredTime] = await Promise.all([
      Progress.find({ studentId }).lean(),
      ActivityAttempt.aggregate([
        { $match: { studentId: student._id } },
        { $group: { _id: null, attempts: { $sum: 1 }, totalScore: { $sum: '$score' }, totalTimeMs: { $sum: '$timeTakenMs' } } },
      ]),
      ActivityAttempt.find({ studentId }).sort('-createdAt').limit(20).lean(),
      activeLevelCountsByGrade([student.grade]),
      homePracticeQuery(),
      measuredTimeByStudent(schoolId, [student._id]),
    ])
    const scores = scoreGroups[0] || { attempts: 0, totalScore: 0, totalTimeMs: 0 }
    if (teacherId) await teacherStudentFilter(schoolId, teacherId)
    return {
      student: { ...student, id: student._id.toString() },
      progress: {
        accuracy: scores.attempts ? Math.round(scores.totalScore / scores.attempts) : 0,
        completedLevels: progress.reduce((sum, row) => sum + row.levels.filter((level) => level.status === 'completed').length, 0),
        totalLevels: levelCounts.get(student.grade) || 0,
        totalXp: progress.reduce((sum, row) => sum + row.xp, 0),
        learningTimeMinutes: Math.round(scores.totalTimeMs / 60000),
        measuredLearningTime: measuredTime.get(String(student._id)) || noMeasuredTime,
        streak: Math.max(0, ...progress.map((row) => row.streak)),
      },
      recentAttempts: recentAttempts.map((attempt) => ({ activityId: attempt.activityId.toString(), answer: attempt.answer, correct: attempt.correct, score: attempt.score, timeTakenSeconds: Math.round(attempt.timeTakenMs / 1000), createdAt: attempt.createdAt })),
      homePractice: homePractice ? { unitKey: homePractice.unitKey, reflection: homePractice.reflection, submittedAt: homePractice.submittedAt, hasAudio: Boolean(homePractice.audioSizeBytes) } : null,
    }
  },
  async schoolOverview(schoolId: string, teacherId?: string) {
    const { rows } = await dataFor(schoolId, teacherId)
    const levelCounts = await activeLevelCountsByGrade(rows.map((row) => row.grade))
    const cutoff = Date.now() - 7 * 86400000
    const scope = teacherId ? await teacherStudentFilter(schoolId, teacherId) : { schoolId }
    const newlyAddedStudentCount = await Student.countDocuments({
      $and: [scope, { createdAt: { $gte: new Date(cutoff) } }],
    })
    if (teacherId) await teacherStudentFilter(schoolId, teacherId)
    return {
      studentCount: rows.length,
      newlyAddedStudentCount,
      activeStudentCount: rows.filter((row) => row.lastActivityAt && +new Date(row.lastActivityAt) >= cutoff).length,
      teacherCount: teacherId ? 1 : await Teacher.countDocuments({ schoolId, status: 'active' }),
      averageProgress: rows.length ? Math.round(rows.reduce((sum, row) => {
        const totalLevels = levelCounts.get(row.grade) || 0
        return sum + (totalLevels ? Math.min(100, row.completedLevels / totalLevels * 100) : 0)
      }, 0) / rows.length) : 0,
      totalLearningMinutes: Math.round(rows.reduce((sum, row) => sum + row.totalTimeMs, 0) / 60000),
      measuredLearningTime: sumMeasuredTime(rows.map(row => row.measuredLearningTime)),
      totalXp: rows.reduce((sum, row) => sum + row.xp, 0),
    }
  },
  async analyticsOverview(schoolId: string, teacherId?: string, grade?: number, division?: ClassDivision) {
    const { rows } = await dataFor(schoolId, teacherId, grade, division)
    const totalAttempts = rows.reduce((sum, row) => sum + row.attempts, 0)
    const totalScore = rows.reduce((sum, row) => sum + row.totalScore, 0)
    const grades = [...new Set(rows.map((row) => row.grade))].sort((a, b) => a - b)
    const classes = new Map<string, typeof rows>()
    for (const row of rows) {
      const key = JSON.stringify([row.grade, row.className || '', row.division || ''])
      const group = classes.get(key) || []
      group.push(row)
      classes.set(key, group)
    }
    return {
      classBreakdown: [...classes.values()].map(group => ({
        grade: group[0].grade, className: group[0].className || null, division: group[0].division || null,
        studentCount: group.length, attempts: group.reduce((sum, row) => sum + row.attempts, 0),
        measuredLearningTime: sumMeasuredTime(group.map(row => row.measuredLearningTime)),
      })).sort((a,b) => a.grade - b.grade || (a.className || '').localeCompare(b.className || '') || (a.division || '').localeCompare(b.division || '')),
      totalAttempts,
      avgAccuracy: totalAttempts ? Math.round(totalScore / totalAttempts) : 0,
      totalLearningTimeMinutes: Math.round(rows.reduce((sum, row) => sum + row.totalTimeMs, 0) / 60000),
      measuredLearningTime: sumMeasuredTime(rows.map(row => row.measuredLearningTime)),
      activeTodayCount: rows.filter((row) => row.todayAttempts > 0).length,
      gradeBreakdown: grades.map((grade) => {
        const group = rows.filter((row) => row.grade === grade)
        const attempted = group.filter((row) => row.attempts > 0)
        return {
          grade,
          studentCount: group.length,
          attemptedStudentCount: attempted.length,
          avgAccuracy: attempted.length ? Math.round(attempted.reduce((sum, row) => sum + row.totalScore, 0) / attempted.reduce((sum, row) => sum + row.attempts, 0)) : 0,
          measuredLearningTime: sumMeasuredTime(group.map(row => row.measuredLearningTime)),
          avgLevelsCompleted: group.length ? Number((group.reduce((sum, row) => sum + row.completedLevels, 0) / group.length).toFixed(1)) : 0,
        }
      }),
      studentsNeedingAttention: rows.filter((row) => row.attempts >= 2 && row.accuracy < 70).sort((a, b) => a.accuracy - b.accuracy).slice(0, 6),
    }
  },
  async weakestSkillsForSchool(schoolId: string, limit = 5, teacherId?: string, grade?: number, division?: ClassDivision) {
    const scope = teacherId ? await teacherStudentFilter(schoolId, teacherId) : { schoolId }
    const conditions: Record<string, unknown>[] = [scope]
    if (grade === 0) conditions.push({ grade: 0, className: 'KG-A' })
    else if (grade !== undefined) conditions.push({ grade })
    else conditions.push({ $or: [{ grade: { $ne: 0 } }, { grade: 0, className: 'KG-A' }] })
    if (division) conditions.push({ division })
    const students = await Student.find({ $and: conditions }).select('_id').lean()
    const result = await MistakeRecord.aggregate([
      { $match: { studentId: { $in: students.map((student) => student._id) }, resolved: false } },
      { $group: { _id: '$skill', occurrences: { $sum: '$attemptCount' }, students: { $addToSet: '$studentId' } } },
      { $project: { skill: '$_id', occurrences: 1, studentCount: { $size: '$students' }, _id: 0 } },
      { $sort: { occurrences: -1 } },
      { $limit: limit },
    ])
    if (teacherId) await teacherStudentFilter(schoolId, teacherId)
    return result
  },
}
