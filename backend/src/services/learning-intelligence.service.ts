import { Types } from 'mongoose'
import { ActivityAttempt } from '../models/ActivityAttempt'
import { KGAlphabetAttempt } from '../models/KGAlphabetAttempt'
import { Progress } from '../models/Progress'
import { MistakeRecord } from '../models/MistakeRecord'
import { Student } from '../models/Student'
import { Teacher } from '../models/Teacher'
import { AcademicIntervention } from '../models/AcademicIntervention'
import { ApiError } from '../utils/ApiError'
import { Activity } from '../models/Activity'
import { Assignment } from '../models/Assignment'
import { Assessment } from '../models/Assessment'
import { CurriculumClass } from '../models/CurriculumClass'
import { PersonalizedLearningPlan } from '../models/PersonalizedLearningPlan'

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

function dateRange(query: Record<string, unknown>) {
  const range: Record<string, Date> = {}
  if (query.from !== undefined) {
    const value = String(query.from)
    const from = new Date(value)
    if (!Number.isFinite(from.getTime())) throw ApiError.badRequest('Invalid from date')
    if (/^\d{4}-\d{2}-\d{2}$/.test(value) && from.toISOString().slice(0, 10) !== value) throw ApiError.badRequest('Invalid from date')
    range.$gte = from
  }
  if (query.to !== undefined) {
    const value = String(query.to)
    const to = new Date(value)
    if (!Number.isFinite(to.getTime())) throw ApiError.badRequest('Invalid to date')
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      if (to.toISOString().slice(0, 10) !== value) throw ApiError.badRequest('Invalid to date')
      to.setUTCHours(23, 59, 59, 999)
    }
    range.$lte = to
  }
  if (range.$gte && range.$lte && range.$gte > range.$lte) {
    throw ApiError.badRequest('The from date must not be after the to date')
  }
  return range
}

export const LearningIntelligenceService = {
  async trends(schoolId: string, query: Record<string, unknown>) {
    const dateMatch = dateRange(query)
    const filter: Record<string, unknown> = { schoolId: oid(schoolId), status: 'active' }
    if (query.grade !== undefined) filter.grade = query.grade
    if (query.className) filter.className = query.className
    const students = await Student.find(filter).select('_id').lean()
    const ids = students.map((student) => student._id)
    if (!ids.length) {
      return { evidenceAvailable: false, period: 'weekly', data: [] as Array<{ period: string; attempts: number; averageAccuracy: number | null }> }
    }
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
    const dateMatch = dateRange(query)
    const filter: Record<string, unknown> = { schoolId: oid(schoolId), status: 'active' }
    if (query.grade !== undefined) filter.grade = query.grade
    if (query.className) filter.className = query.className
    const students = await Student.find(filter).select('_id grade className').lean()
    const ids = students.map((student) => student._id)
    if (!ids.length) {
      return {
        activeLearners: 0,
        studentsWithEvidence: 0,
        studentsWithoutSufficientEvidence: 0,
        recordedActivities: 0,
        kgAlphabetAttempts: 0,
        verifiedCompletions: 0,
        averageAccuracy: null,
        learningTimeMinutes: null,
        studentsRequiringPractice: 0,
        unresolvedMistakeRecords: 0,
        assessmentParticipationRate: null,
        gradedAssessmentAverage: null,
        pendingGrading: 0,
        assignmentParticipationRate: null,
        activeInterventions: 0,
        overdueInterventionReviews: 0,
        completedInterventions: 0,
        activeLearningPlans: 0,
        evidenceAvailable: false,
        definitions: {
          activeLearners: 'Active students in the filtered school/grade/class scope.',
          studentsWithoutSufficientEvidence: 'Students with fewer than two comparable generic attempts and no scored KG alphabet outcome.',
          averageAccuracy: 'Attempt-weighted mean of persisted ActivityAttempt scores; null with no attempts.',
          studentsRequiringPractice: 'Students with at least two generic attempts and mean score below 70%; a review signal, not a diagnosis.',
          assessmentParticipationRate: 'Submitted, awaiting-review, or graded recipients divided by eligible assessment recipients; excused students are excluded.',
          assignmentParticipationRate: 'Submitted or reviewed assignment recipients divided by eligible recipients.',
        },
      }
    }
    const activeClasses = await CurriculumClass.find({
      grade: { $in: [...new Set(students.map((student) => student.grade))] },
      status: 'active',
    }).select('_id').lean()
    const classIds = activeClasses.map((row) => row._id)
    const [attempts, progress, mistakes] = await Promise.all([
      ActivityAttempt.aggregate([
        { $match: { studentId: { $in: ids }, ...(Object.keys(dateMatch).length ? { createdAt: dateMatch } : {}) } },
        { $group: { _id: '$studentId', attempts: { $sum: 1 }, score: { $avg: '$score' }, totalScore: { $sum: '$score' }, timeMs: { $sum: '$timeTakenMs' } } },
      ]),
      Progress.aggregate([
        { $match: { studentId: { $in: ids }, ...(classIds.length ? { classId: { $in: classIds } } : { _id: { $exists: false } }) } },
        { $project: { _id: 0, completed: { $size: { $filter: { input: '$levels', as: 'level', cond: { $eq: ['$$level.status', 'completed'] } } } } } },
        { $group: { _id: null, completions: { $sum: '$completed' } } },
      ]),
      MistakeRecord.countDocuments({ studentId: { $in: ids }, resolved: false, ...(Object.keys(dateMatch).length ? { lastOccurredAt: dateMatch } : {}) }),
    ])
    const recordedActivities = attempts.reduce((sum, row) => sum + row.attempts, 0)
    const averageAccuracy = recordedActivities
      ? Math.round(attempts.reduce((sum, row) => sum + row.totalScore, 0) / recordedActivities * 10) / 10
      : null
    const learningTimeMs = attempts.reduce((sum, row) => sum + (row.timeMs || 0), 0)
    const studentsRequiringPractice = attempts.filter((row) => row.attempts >= 2 && row.score < 70).length
    const grade0Ids = students.filter((student) => student.grade === 0).map((student) => student._id)
    const [kgOutcomes, assignmentRows, assessmentRows, interventionRows, learningPlans] = await Promise.all([
      grade0Ids.length ? KGAlphabetAttempt.aggregate([
        { $match: { schoolId: oid(schoolId), studentId: { $in: grade0Ids }, ...(Object.keys(dateMatch).length ? { createdAt: dateMatch } : {}) } },
        { $group: { _id: '$outcome', count: { $sum: 1 }, students: { $addToSet: '$studentId' } } },
      ]) : Promise.resolve([]),
      Assignment.find({
        schoolId: oid(schoolId),
        status: { $in: ['published', 'closed'] },
        eligibleStudentIds: { $in: ids },
        ...(query.grade !== undefined ? { grade: query.grade } : {}),
        ...(query.className ? { className: query.className } : {}),
        ...(Object.keys(dateMatch).length ? { assignedAt: dateMatch } : {}),
      }).select('eligibleStudentIds submissions').lean(),
      Assessment.find({
        schoolId: oid(schoolId),
        status: { $in: ['published', 'completed'] },
        eligibleStudentIds: { $in: ids },
        ...(query.grade !== undefined ? { grade: query.grade } : {}),
        ...(query.className ? { className: query.className } : {}),
        ...(Object.keys(dateMatch).length ? { scheduledAt: dateMatch } : {}),
      }).select('eligibleStudentIds results maximumMarks').lean(),
      AcademicIntervention.find({
        schoolId: oid(schoolId),
        $or: [{ studentId: { $in: ids } }, { studentId: { $exists: false }, grade: { $in: [...new Set(students.map((student) => student.grade))] } }],
        ...(query.className ? { className: query.className } : {}),
      }).select('grade className studentId reviewAt status').lean(),
      PersonalizedLearningPlan.find({ schoolId: oid(schoolId), studentId: { $in: ids } }).select('status').lean(),
    ])
    const assessmentEligible = assessmentRows.reduce((sum, row) =>
      sum + row.eligibleStudentIds.filter((studentId) => ids.some((id) => id.equals(studentId))).length, 0)
    const assessmentAttempted = assessmentRows.reduce((sum, row) =>
      sum + row.results.filter((result) =>
        ids.some((id) => id.equals(result.studentId)) &&
        ['submitted', 'awaiting_review', 'graded'].includes(result.status)).length, 0)
    const pendingGrading = assessmentRows.reduce((sum, row) =>
      sum + row.results.filter((result) =>
        ids.some((id) => id.equals(result.studentId)) &&
        ['submitted', 'awaiting_review'].includes(result.status)).length, 0)
    const gradedScores = assessmentRows.flatMap((row) => row.results.flatMap((result) =>
      ids.some((id) => id.equals(result.studentId)) &&
      result.status === 'graded' &&
      typeof result.score === 'number' &&
      result.score >= 0 &&
      result.score <= row.maximumMarks &&
      row.maximumMarks > 0
        ? [result.score / row.maximumMarks * 100]
        : []))
    const assignmentEligible = assignmentRows.reduce((sum, row) =>
      sum + row.eligibleStudentIds.filter((studentId) => ids.some((id) => id.equals(studentId))).length, 0)
    const assignmentSubmitted = assignmentRows.reduce((sum, row) =>
      sum + row.submissions.filter((submission) =>
        ids.some((id) => id.equals(submission.studentId)) &&
        ['submitted', 'reviewed'].includes(submission.status)).length, 0)
    const scopedInterventions = interventionRows.filter((item) =>
      item.studentId
        ? ids.some((id) => id.equals(item.studentId))
        : students.some((student) => student.grade === item.grade && (!item.className || student.className === item.className)))
    const evidenceStudents = new Set(attempts.filter((row) => row.attempts >= 2).map((row) => String(row._id)))
    const scoredKgStudents = new Set(kgOutcomes
      .filter((row: { _id: string }) => row._id === 'correct' || row._id === 'incorrect')
      .flatMap((row: { students: Types.ObjectId[] }) => row.students.map((studentId) => String(studentId))))
    scoredKgStudents.forEach((studentId) => evidenceStudents.add(studentId))
    const kgAlphabetAttempts = kgOutcomes.reduce((sum: number, row: { count: number }) => sum + row.count, 0)
    const now = new Date()
    return {
      activeLearners: ids.length,
      studentsWithEvidence: evidenceStudents.size,
      studentsWithoutSufficientEvidence: Math.max(0, ids.length - evidenceStudents.size),
      recordedActivities,
      kgAlphabetAttempts,
      verifiedCompletions: progress[0]?.completions || 0,
      averageAccuracy,
      learningTimeMinutes: learningTimeMs ? Math.round(learningTimeMs / 60000) : null,
      studentsRequiringPractice,
      unresolvedMistakeRecords: mistakes,
      assessmentParticipationRate: assessmentEligible ? Math.round(assessmentAttempted / assessmentEligible * 1000) / 10 : null,
      gradedAssessmentAverage: gradedScores.length
        ? Math.round(gradedScores.reduce((sum, score) => sum + score, 0) / gradedScores.length * 10) / 10
        : null,
      pendingGrading,
      assignmentParticipationRate: assignmentEligible ? Math.round(assignmentSubmitted / assignmentEligible * 1000) / 10 : null,
      activeInterventions: scopedInterventions.filter((item) => item.status === 'open' || item.status === 'monitoring').length,
      overdueInterventionReviews: scopedInterventions.filter((item) => ['open', 'monitoring'].includes(item.status) && item.reviewAt < now).length,
      completedInterventions: scopedInterventions.filter((item) => item.status === 'completed').length,
      activeLearningPlans: learningPlans.filter((item) => item.status === 'active' || item.status === 'under_review').length,
      evidenceAvailable: recordedActivities > 0 || kgAlphabetAttempts > 0,
      definitions: {
        activeLearners: 'Active students in the filtered school/grade/class scope.',
        studentsWithEvidence: 'Distinct students with at least two generic attempts or at least one scored KG alphabet outcome.',
        studentsWithoutSufficientEvidence: 'Students below the comparable evidence threshold; not a low-performance classification.',
        recordedActivities: 'Count of generic ActivityAttempt records in the date range.',
        kgAlphabetAttempts: 'Count of KG alphabet attempts; unclear and supported outcomes are excluded from scored evidence.',
        verifiedCompletions: 'Count of Progress level completion records; no attempt records are inferred as completions.',
        averageAccuracy: 'Attempt-weighted mean of backend-recorded ActivityAttempt scores; null with no attempts.',
        learningTimeMinutes: 'Sum of recorded attempt time, in minutes; null with no timed attempts.',
        studentsRequiringPractice: 'At least two attempts and mean score below 70%; educator review signal, not a diagnosis.',
        unresolvedMistakeRecords: 'Unresolved MistakeRecord rows.',
        assessmentParticipationRate: 'Submitted, awaiting-review, or graded recipients divided by eligible assessment recipients; excused students are excluded.',
        gradedAssessmentAverage: 'Mean of valid graded scores normalized by each assessment maximum mark.',
        assignmentParticipationRate: 'Submitted or reviewed recipients divided by eligible assignment recipients.',
        interventionAndPlanCounts: 'Counts of existing school-owned intervention and learning plan records for the filtered student scope.',
        dateRange: 'Activity, mistake, assessment, and assignment records use recorded, scheduled, or assigned dates; progress and statuses are current snapshots.',
      },
    }
  },

  async skills(schoolId: string, query: Record<string, unknown>) {
    const dateMatch = dateRange(query)
    const filter: Record<string, unknown> = { schoolId: oid(schoolId), status: 'active' }
    if (query.grade !== undefined) filter.grade = query.grade
    if (query.className) filter.className = query.className
    const students = await Student.find(filter).select('_id').lean()
    const ids = students.map((student) => student._id)
    if (!ids.length) return { skills: [], evidenceAvailable: false }
    const attempts = await ActivityAttempt.find({
      studentId: { $in: ids },
      ...(Object.keys(dateMatch).length ? { createdAt: dateMatch } : {}),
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
    const dateMatch = dateRange(query)
    const filter: Record<string, unknown> = { schoolId: oid(schoolId), status: 'active' }
    if (query.grade !== undefined) filter.grade = query.grade
    if (query.className) filter.className = query.className
    const students = await Student.find(filter).select('_id').lean()
    const rows = await MistakeRecord.aggregate([
      { $match: { studentId: { $in: students.map((student) => student._id) }, resolved: false, ...(Object.keys(dateMatch).length ? { lastOccurredAt: dateMatch } : {}) } },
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
    let grade = body.grade as number | undefined
    let className = body.className as string | undefined
    let studentId: Types.ObjectId | undefined
    if (body.studentId) {
      studentId = oid(String(body.studentId))
      const student = await Student.findOne({ _id: studentId, schoolId: oid(schoolId), status: 'active' })
        .select('grade className').lean()
      if (!student) throw ApiError.badRequest('Selected student is not active in this school')
      if (grade !== undefined && grade !== student.grade) throw ApiError.badRequest('Selected student does not belong to the selected grade')
      if (className && className !== student.className) throw ApiError.badRequest('Selected student does not belong to the selected class')
      grade = student.grade
      className = student.className
    } else if (grade === undefined) {
      throw ApiError.badRequest('Select a student or grade for this intervention')
    }
    if (body.teacherId) {
      const teacherId = oid(String(body.teacherId))
      const teacher = await Teacher.findOne({ _id: teacherId, schoolId: oid(schoolId), status: 'active' })
        .select('assignedClasses assignedGrade assignedClassName').lean()
      if (!teacher) throw ApiError.badRequest('Selected teacher is not active in this school')
      if (grade !== undefined) {
        const assigned = teacher.assignedClasses.some((item) =>
          item.grade === grade && (!className || item.className === className)) ||
          (teacher.assignedGrade === grade && (!className || teacher.assignedClassName === className))
        if (!assigned) throw ApiError.badRequest('Selected teacher is not assigned to the intervention class')
      }
    }
    const reviewAt = new Date(String(body.reviewAt))
    if (!Number.isFinite(reviewAt.getTime())) throw ApiError.badRequest('Review date is invalid')
    const row = await AcademicIntervention.create({
      schoolId: oid(schoolId),
      createdBy: oid(userId),
      teacherId: body.teacherId ? oid(String(body.teacherId)) : undefined,
      grade,
      className,
      studentId,
      concern: body.concern,
      recommendedPractice: body.recommendedPractice,
      reviewAt,
      status: body.status,
      notes: body.notes,
    })
    return row
  },
}
