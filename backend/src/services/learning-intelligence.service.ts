import { Types } from 'mongoose'
import { ActivityAttempt } from '../models/ActivityAttempt'
import { KGAlphabetAttempt } from '../models/KGAlphabetAttempt'
import { Progress } from '../models/Progress'
import { MistakeRecord } from '../models/MistakeRecord'
import { Student } from '../models/Student'
import { AcademicIntervention } from '../models/AcademicIntervention'
import { ApiError } from '../utils/ApiError'
import { Activity } from '../models/Activity'

function oid(value: string) {
  if (!Types.ObjectId.isValid(value)) throw ApiError.badRequest('Invalid identifier')
  return new Types.ObjectId(value)
}

const skillMap: Record<string, 'reading' | 'writing' | 'speaking' | 'listening' | 'vocabulary' | 'grammar'> = {
  READING: 'reading',
  SPELLING: 'writing',
  LISTENING: 'listening',
  LISTEN_AND_REPEAT: 'speaking',
  PRONUNCIATION: 'speaking',
  SPEAKING: 'speaking',
  CONVERSATION: 'speaking',
  WORD_RECOGNITION: 'vocabulary',
  MCQ: 'vocabulary',
  SENTENCE_BUILDER: 'grammar',
  MATCHING: 'vocabulary',
  PICTURE_CHOICE: 'vocabulary',
}

export const LearningIntelligenceService = {
  async trends(schoolId: string, query: Record<string, unknown>) {
    const filter: Record<string, unknown> = { schoolId: oid(schoolId), status: 'active' }
    if (query.grade !== undefined) filter.grade = query.grade
    if (query.className) filter.className = query.className
    const students = await Student.find(filter).select('_id').lean()
    const ids = students.map((student) => student._id)
    if (!ids.length) {
      return { evidenceAvailable: false, period: 'weekly', data: [] as Array<{ period: string; attempts: number; averageAccuracy: number | null }> }
    }
    const dateMatch: Record<string, unknown> = {}
    if (query.from) dateMatch.$gte = new Date(String(query.from))
    if (query.to) dateMatch.$lte = new Date(String(query.to))
    const period = query.period === 'monthly' ? 'monthly' : 'weekly'
    const format = period === 'monthly' ? '%Y-%m' : '%Y-%V'
    const rows = await ActivityAttempt.aggregate([
      { $match: { studentId: { $in: ids }, ...(Object.keys(dateMatch).length ? { createdAt: dateMatch } : {}) } },
      { $group: {
        _id: { $dateToString: { format, date: '$createdAt' } },
        attempts: { $sum: 1 },
        averageScore: { $avg: '$score' },
      } },
      { $sort: { _id: 1 } },
    ])
    return {
      evidenceAvailable: rows.length > 0,
      period,
      data: rows.map((row) => ({
        period: String(row._id),
        attempts: row.attempts,
        averageAccuracy: typeof row.averageScore === 'number' ? Math.round(row.averageScore) : null,
      })),
    }
  },

  async overview(schoolId: string, query: Record<string, unknown>) {
    const filter: Record<string, unknown> = { schoolId: oid(schoolId), status: 'active' }
    if (query.grade !== undefined) filter.grade = query.grade
    if (query.className) filter.className = query.className
    const students = await Student.find(filter).select('_id').lean()
    const ids = students.map((student) => student._id)
    if (!ids.length) {
      return {
        activeLearners: 0,
        recordedActivities: 0,
        verifiedCompletions: 0,
        averageAccuracy: null,
        learningTimeMinutes: null,
        studentsRequiringPractice: 0,
        evidenceAvailable: false,
        definitions: {
          activeLearners: 'Active students in the filtered school/grade/class scope.',
          averageAccuracy: 'Mean backend-recorded ActivityAttempt scores; null with no attempts.',
          studentsRequiringPractice: 'Students with at least two attempts and mean score below 70.',
        },
      }
    }
    const dateMatch: Record<string, Date> = {}
    if (query.from) dateMatch.$gte = new Date(String(query.from))
    if (query.to) dateMatch.$lte = new Date(String(query.to))
    const [attempts, progress, mistakes] = await Promise.all([
      ActivityAttempt.aggregate([
        { $match: { studentId: { $in: ids }, ...(Object.keys(dateMatch).length ? { createdAt: dateMatch } : {}) } },
        { $group: { _id: '$studentId', attempts: { $sum: 1 }, score: { $avg: '$score' }, timeMs: { $sum: '$timeTakenMs' } } },
      ]),
      Progress.aggregate([
        { $match: { studentId: { $in: ids } } },
        { $project: { _id: 0, completed: { $size: { $filter: { input: '$levels', as: 'level', cond: { $eq: ['$$level.status', 'completed'] } } } } } },
        { $group: { _id: null, completions: { $sum: '$completed' } } },
      ]),
      MistakeRecord.countDocuments({ studentId: { $in: ids }, resolved: false }),
    ])
    const recordedActivities = attempts.reduce((sum, row) => sum + row.attempts, 0)
    const scoredAttempts = attempts.filter((row) => typeof row.score === 'number')
    const averageAccuracy = scoredAttempts.length
      ? Math.round(scoredAttempts.reduce((sum, row) => sum + row.score, 0) / scoredAttempts.length)
      : null
    const learningTimeMs = attempts.reduce((sum, row) => sum + (row.timeMs || 0), 0)
    const studentsRequiringPractice = attempts.filter((row) => row.attempts >= 2 && row.score < 70).length
    void KGAlphabetAttempt
    void mistakes
    return {
      activeLearners: ids.length,
      recordedActivities,
      verifiedCompletions: progress[0]?.completions || 0,
      averageAccuracy,
      learningTimeMinutes: learningTimeMs ? Math.round(learningTimeMs / 60000) : null,
      studentsRequiringPractice,
      evidenceAvailable: recordedActivities > 0,
      definitions: {
        activeLearners: 'Active students in the filtered school/grade/class scope.',
        recordedActivities: 'Count of generic ActivityAttempt records in the date range.',
        verifiedCompletions: 'Count of Progress level completion records; no attempt records are inferred as completions.',
        averageAccuracy: 'Mean backend-recorded ActivityAttempt scores; null with no attempts.',
        learningTimeMinutes: 'Sum of recorded attempt time, in minutes; null with no timed attempts.',
        studentsRequiringPractice: 'At least two attempts and mean score below 70 in the filtered scope.',
        unresolvedMistakeRecords: mistakes,
      },
    }
  },

  async skills(schoolId: string, query: Record<string, unknown>) {
    const filter: Record<string, unknown> = { schoolId: oid(schoolId), status: 'active' }
    if (query.grade !== undefined) filter.grade = query.grade
    if (query.className) filter.className = query.className
    const students = await Student.find(filter).select('_id').lean()
    const ids = students.map((student) => student._id)
    if (!ids.length) return { skills: [], evidenceAvailable: false }
    const attempts = await ActivityAttempt.find({
      studentId: { $in: ids },
      ...(query.from || query.to ? { createdAt: {
        ...(query.from ? { $gte: new Date(String(query.from)) } : {}),
        ...(query.to ? { $lte: new Date(String(query.to)) } : {}),
      } } : {}),
    }).select('activityId score correct').lean()
    const activityIds = [...new Set(attempts.map((attempt) => String(attempt.activityId)))]
    const activities = await Activity.find({ _id: { $in: activityIds.map(oid) } }).select('type').lean()
    const typeById = new Map(activities.map((activity) => [String(activity._id), activity.type]))
    const grouped: Record<string, { attempts: number; totalScore: number }> = {}
    for (const attempt of attempts) {
      const skill = skillMap[typeById.get(String(attempt.activityId)) || '']
      if (!skill) continue
      grouped[skill] ||= { attempts: 0, totalScore: 0 }
      grouped[skill].attempts += 1
      grouped[skill].totalScore += attempt.score
    }
    return {
      evidenceAvailable: attempts.length > 0,
      skills: Object.entries(grouped).map(([skill, value]) => ({
        skill,
        attempts: value.attempts,
        averageAccuracy: value.attempts ? Math.round(value.totalScore / value.attempts) : null,
      })),
    }
  },

  async difficulties(schoolId: string, query: Record<string, unknown>) {
    const filter: Record<string, unknown> = { schoolId: oid(schoolId), status: 'active' }
    if (query.grade !== undefined) filter.grade = query.grade
    if (query.className) filter.className = query.className
    const students = await Student.find(filter).select('_id').lean()
    const rows = await MistakeRecord.aggregate([
      { $match: { studentId: { $in: students.map((student) => student._id) }, resolved: false } },
      { $group: { _id: '$skill', occurrences: { $sum: '$attemptCount' }, students: { $addToSet: '$studentId' }, lastOccurredAt: { $max: '$lastOccurredAt' } } },
      { $sort: { occurrences: -1, lastOccurredAt: -1 } },
      { $limit: 25 },
    ])
    return rows.map((row) => ({
      skill: row._id,
      occurrences: row.occurrences,
      studentCount: row.students.length,
      lastOccurredAt: row.lastOccurredAt,
    }))
  },

  async interventions(schoolId: string, query: Record<string, unknown>) {
    const filter: Record<string, unknown> = { schoolId: oid(schoolId) }
    if (query.grade !== undefined) filter.grade = query.grade
    if (query.className) filter.className = query.className
    if (query.status) filter.status = query.status
    const page = Number(query.page || 1)
    const limit = Number(query.limit || 25)
    const [rows, total] = await Promise.all([
      AcademicIntervention.find(filter).sort({ reviewAt: 1 }).skip((page - 1) * limit).limit(limit).lean(),
      AcademicIntervention.countDocuments(filter),
    ])
    return { rows, pagination: { page, limit, total, pages: Math.ceil(total / limit) } }
  },

  async createIntervention(schoolId: string, userId: string, body: Record<string, unknown>) {
    const row = await AcademicIntervention.create({
      schoolId: oid(schoolId),
      createdBy: oid(userId),
      teacherId: body.teacherId ? oid(String(body.teacherId)) : undefined,
      grade: body.grade,
      className: body.className,
      studentId: body.studentId ? oid(String(body.studentId)) : undefined,
      concern: body.concern,
      recommendedPractice: body.recommendedPractice,
      reviewAt: new Date(String(body.reviewAt)),
      status: body.status,
      notes: body.notes,
    })
    return row
  },
}
