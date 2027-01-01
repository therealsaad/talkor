import { Types } from 'mongoose'
import { Assignment } from '../models/Assignment'
import { Assessment } from '../models/Assessment'
import { Student } from '../models/Student'
import { Teacher } from '../models/Teacher'
import { ApiError } from '../utils/ApiError'
import { csvRow } from './report-csv.service'

type SchoolAuth = { schoolId: string; userId: string }

function oid(value: string) {
  if (!Types.ObjectId.isValid(value)) throw ApiError.badRequest('Invalid identifier')
  return new Types.ObjectId(value)
}

async function scopedStudents(schoolId: string, studentIds: string[]) {
  if (!Array.isArray(studentIds) || !studentIds.length || studentIds.some((id) => !Types.ObjectId.isValid(id))) {
    throw ApiError.badRequest('Select at least one valid active student')
  }
  if (new Set(studentIds).size !== studentIds.length) throw ApiError.badRequest('Selected students must be unique')
  const valid = await Student.find({ _id: { $in: studentIds.map(oid) }, schoolId: oid(schoolId), status: 'active' }).select('_id').lean()
  if (valid.length !== new Set(studentIds).size) throw ApiError.badRequest('One or more selected students are not active in this school')
  return valid.map((student) => student._id)
}

function dateFilter(query: Record<string, unknown>, field: string) {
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
  if (range.$gte && range.$lte && range.$gte > range.$lte) throw ApiError.badRequest('The from date must not be after the to date')
  return Object.keys(range).length ? { [field]: range } : {}
}

function schoolFilter(auth: SchoolAuth, query: Record<string, unknown>, dateField?: string) {
  const filter: Record<string, unknown> = { schoolId: oid(auth.schoolId) }
  if (query.grade !== undefined) {
    const grade = Number(query.grade)
    if (!Number.isInteger(grade) || grade < 0 || grade > 10) throw ApiError.badRequest('Grade must be between 0 and 10')
    filter.grade = grade
  }
  for (const key of ['className', 'search', 'status']) {
    if (query[key] !== undefined && (typeof query[key] !== 'string' || query[key].length > (key === 'search' ? 200 : 100))) {
      throw ApiError.badRequest(`Invalid ${key} filter`)
    }
  }
  if (query.className) filter.className = query.className
  if (query.status) filter.status = query.status
  if (query.teacherId) filter.teacherId = oid(String(query.teacherId))
  if (query.search) {
    filter.title = { $regex: String(query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' }
  }
  return { ...filter, ...(dateField ? dateFilter(query, dateField) : {}) }
}

function pagination(query: Record<string, unknown>) {
  const page = query.page === undefined ? 1 : Number(query.page)
  const limit = query.limit === undefined ? 25 : Number(query.limit)
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw ApiError.badRequest('Page must be positive and limit must be between 1 and 100')
  }
  return { page, limit, skip: (page - 1) * limit }
}

function assignmentRecipientCounts(assignment: {
  eligibleStudentIds: Types.ObjectId[]
  submissions: Array<{ studentId: Types.ObjectId; status: string }>
  dueAt: Date
  status: string
}, now: Date) {
  const counts = { submitted: 0, pending: 0, overdue: 0, excused: 0 }
  for (const studentId of assignment.eligibleStudentIds) {
    const submission = assignment.submissions.find((item) => item.studentId.equals(studentId))
    if (submission?.status === 'submitted' || submission?.status === 'reviewed') counts.submitted += 1
    else if (submission?.status === 'excused') counts.excused += 1
    else if (submission?.status === 'overdue' || (assignment.status === 'published' && assignment.dueAt < now)) counts.overdue += 1
    else counts.pending += 1
  }
  return counts
}

function assertStatus(query: Record<string, unknown>, statuses: readonly string[]) {
  if (query.status !== undefined && (typeof query.status !== 'string' || !statuses.includes(query.status))) {
    throw ApiError.badRequest(`Status must be one of: ${statuses.join(', ')}`)
  }
}

export const EvaluationService = {
  async overview(auth: SchoolAuth, query: Record<string, unknown> = {}) {
    const schoolId = oid(auth.schoolId)
    const assignmentQuery = { ...query }
    const assessmentQuery = { ...query }
    if (query.status === 'completed') delete assignmentQuery.status
    if (query.status === 'closed') delete assessmentQuery.status
    const [assignments, assessments] = await Promise.all([
      Assignment.find(schoolFilter(auth, assignmentQuery, 'assignedAt')).select('teacherId grade className status dueAt eligibleStudentIds submissions').lean(),
      Assessment.find({
        ...schoolFilter(auth, assessmentQuery, 'scheduledAt'),
        ...(query.subject ? { topic: String(query.subject).slice(0, 100) } : {}),
      }).select('teacherId grade className status eligibleStudentIds results scheduledAt maximumMarks').lean(),
    ])
    let pending = 0
    let overdue = 0
    let submitted = 0
    let excused = 0
    let totalEligible = 0
    const now = new Date()
    for (const assignment of assignments) {
      const counts = assignmentRecipientCounts(assignment, now)
      totalEligible += assignment.eligibleStudentIds.length
      pending += counts.pending
      overdue += counts.overdue
      submitted += counts.submitted
      excused += counts.excused
    }
    const grades = assessments.flatMap((assessment) => assessment.results.flatMap((result) => {
      const score = result.score
      if (
        result.status !== 'graded' ||
        typeof score !== 'number' ||
        !Number.isFinite(score) ||
        assessment.maximumMarks <= 0 ||
        score < 0 ||
        score > assessment.maximumMarks
      ) return []
      return [score / assessment.maximumMarks * 100]
    }))
    const assessmentEligible = assessments.reduce((sum, item) => sum + item.eligibleStudentIds.length, 0)
    const assessmentAttempted = assessments.reduce((sum, item) =>
      sum + item.results.filter((result) => !['not_attempted', 'excused'].includes(result.status)).length, 0)
    const pendingGrading = assessments.reduce((sum, item) =>
      sum + item.results.filter((result) => result.status === 'submitted' || result.status === 'awaiting_review').length, 0)
    const teacherSummaries = new Map<string, { teacherId: string; assignments: number; submissions: number; eligible: number; assessments: number; pendingGrading: number }>()
    for (const item of assignments) {
      const teacherId = item.teacherId?.toString() || 'unassigned'
      const row = teacherSummaries.get(teacherId) || { teacherId, assignments: 0, submissions: 0, eligible: 0, assessments: 0, pendingGrading: 0 }
      row.assignments += 1
      row.eligible += item.eligibleStudentIds.length
      row.submissions += item.submissions.filter((entry) => entry.status === 'submitted' || entry.status === 'reviewed').length
      teacherSummaries.set(teacherId, row)
    }
    for (const item of assessments) {
      const teacherId = item.teacherId?.toString() || 'unassigned'
      const row = teacherSummaries.get(teacherId) || { teacherId, assignments: 0, submissions: 0, eligible: 0, assessments: 0, pendingGrading: 0 }
      row.assessments += 1
      row.pendingGrading += item.results.filter((entry) => entry.status === 'submitted' || entry.status === 'awaiting_review').length
      teacherSummaries.set(teacherId, row)
    }
    const teacherIds = [...teacherSummaries.keys()].filter((id) => id !== 'unassigned').map((id) => oid(id))
    const teachers = await Teacher.find({ _id: { $in: teacherIds }, schoolId }).select('name').lean()
    const teacherNames = new Map(teachers.map((teacher) => [teacher._id.toString(), teacher.name]))
    const assignmentStatuses = ['draft', 'scheduled', 'published', 'closed', 'archived'].map((status) => ({
      status,
      count: assignments.filter((item) => item.status === status).length,
    }))
    const assessmentStatuses = ['draft', 'scheduled', 'published', 'completed', 'archived'].map((status) => ({
      status,
      count: assessments.filter((item) => item.status === status).length,
    }))
    return {
      totalAssignments: assignments.length,
      publishedAssignments: assignments.filter((item) => item.status === 'published').length,
      activeAssignments: assignments.filter((item) => item.status === 'published').length,
      completedAssignments: assignments.filter((item) => item.status === 'closed').length,
      pendingSubmissions: pending,
      overdueSubmissions: overdue,
      submittedSubmissions: submitted,
      excusedSubmissions: excused,
      assignmentParticipationRate: totalEligible > excused ? Math.round(submitted / (totalEligible - excused) * 1000) / 10 : null,
      totalAssessments: assessments.length,
      upcomingAssessments: assessments.filter((item) => item.status === 'scheduled' || (item.status === 'published' && item.scheduledAt >= now)).length,
      completedAssessments: assessments.filter((item) => item.status === 'completed').length,
      pendingGrading,
      assessmentParticipationRate: assessmentEligible ? Math.round(assessmentAttempted / assessmentEligible * 1000) / 10 : null,
      averageAssessmentPerformance: grades.length ? Math.round(grades.reduce((sum, score) => sum + score, 0) / grades.length * 10) / 10 : null,
      gradedAssessmentCount: grades.length,
      assignmentStatuses,
      assessmentStatuses,
      teacherSummaries: [...teacherSummaries.values()].map((item) => ({ ...item, teacherName: teacherNames.get(item.teacherId) || 'Unassigned' })),
      definitions: {
        pendingSubmissions: 'Eligible recipients without a submission and not excused; overdue recipients are counted separately after a published deadline.',
        overdueSubmissions: 'Eligible recipients with a pending/overdue submission after the published assignment deadline.',
        assignmentParticipationRate: 'Submitted or reviewed recipients divided by eligible recipients, excluding excused recipients.',
        assessmentParticipationRate: 'Submitted, awaiting-review, or graded students divided by eligible assessment recipients; excused students are excluded.',
        averageAssessmentPerformance: 'Mean percentage of valid graded scores normalized by each assessment maximum; null when no valid scores exist.',
        averageAssessmentSampleSize: 'Number of valid graded assessment results used for the normalized average.',
        dateRange: 'Assignment counts use assignedAt; assessment counts use scheduledAt.',
      },
    }
  },

  async listAssignments(auth: SchoolAuth, query: Record<string, unknown>) {
    assertStatus(query, ['draft', 'scheduled', 'published', 'closed', 'archived'])
    const filter = schoolFilter(auth, query, 'assignedAt')
    if (query.subject) filter.assignmentType = String(query.subject).slice(0, 100)
    const { page, limit, skip } = pagination(query)
    const [rows, total] = await Promise.all([
      Assignment.find(filter).sort({ assignedAt: -1 }).skip(skip).limit(limit).lean(),
      Assignment.countDocuments(filter),
    ])
    const teacherIds = [...new Set(rows.map((row) => row.teacherId))]
    const teachers = await Teacher.find({ _id: { $in: teacherIds }, schoolId: oid(auth.schoolId) }).select('name').lean()
    const names = new Map(teachers.map((teacher) => [String(teacher._id), teacher.name]))
    return {
      rows: rows.map((row) => {
        const counts = assignmentRecipientCounts(row, new Date())
        return {
          id: row._id.toString(),
          title: row.title,
          grade: row.grade,
          className: row.className || null,
          teacherName: names.get(String(row.teacherId)) || null,
          assignedAt: row.assignedAt,
          dueAt: row.dueAt,
          eligibleCount: row.eligibleStudentIds.length,
          submittedCount: counts.submitted,
          pendingCount: counts.pending,
          excusedCount: counts.excused,
          overdueCount: counts.overdue,
          status: row.status,
        }
      }),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    }
  },

  async createAssignment(auth: SchoolAuth, body: Record<string, unknown>) {
    const schoolId = oid(auth.schoolId)
    const dueAt = new Date(String(body.dueAt))
    if (!Number.isFinite(dueAt.getTime()) || dueAt <= new Date()) throw ApiError.badRequest('Due date must be in the future')
    const eligibleStudentIds = await scopedStudents(auth.schoolId, body.eligibleStudentIds as string[])
    if (!eligibleStudentIds.length) throw ApiError.badRequest('No eligible active students were found')
    let teacherId: Types.ObjectId | undefined
    if (body.teacherId) {
      const teacher = await Teacher.findOne({ _id: oid(String(body.teacherId)), schoolId, status: 'active' }).select('_id').lean()
      if (!teacher) throw ApiError.badRequest('Responsible teacher is not active in this school')
      teacherId = teacher._id
    }
    const row = await Assignment.create({
      schoolId,
      teacherId,
      title: body.title,
      instructions: body.instructions,
      grade: body.grade,
      className: body.className,
      classroomId: body.classroomId ? oid(String(body.classroomId)) : undefined,
      levelId: body.levelId ? oid(String(body.levelId)) : undefined,
      lessonId: body.lessonId ? oid(String(body.lessonId)) : undefined,
      activityIds: (body.activityIds as string[]).map(oid),
      resourceIds: (body.resourceIds as string[]).map(oid),
      eligibleStudentIds,
      submissions: eligibleStudentIds.map((studentId) => ({ studentId, status: 'pending' })),
      dueAt,
      status: 'published',
    })
    return { id: row._id.toString(), status: row.status }
  },

  async listAssessments(auth: SchoolAuth, query: Record<string, unknown>) {
    assertStatus(query, ['draft', 'scheduled', 'published', 'completed', 'archived'])
    const filter = schoolFilter(auth, query, 'scheduledAt')
    if (query.subject) filter.topic = String(query.subject).slice(0, 100)
    const { page, limit, skip } = pagination(query)
    const [rows, total] = await Promise.all([
      Assessment.find(filter).sort({ scheduledAt: 1 }).skip(skip).limit(limit).lean(),
      Assessment.countDocuments(filter),
    ])
    const teacherIds = [...new Set(rows.map((row) => row.teacherId))]
    const teachers = await Teacher.find({ _id: { $in: teacherIds }, schoolId: oid(auth.schoolId) }).select('name').lean()
    const names = new Map(teachers.map((teacher) => [String(teacher._id), teacher.name]))
    return {
      rows: rows.map((row) => ({
        id: row._id.toString(),
        title: row.title,
        grade: row.grade,
        className: row.className || null,
        teacherName: names.get(String(row.teacherId)) || null,
        scheduledAt: row.scheduledAt,
        durationMinutes: row.durationMinutes,
        maximumMarks: row.maximumMarks,
        status: row.status,
        participatingCount: row.results.filter((result) => result.status !== 'not_attempted').length,
        eligibleCount: row.eligibleStudentIds.length,
        availableResults: row.results.filter((result) => result.status === 'graded').length,
        pendingGrading: row.results.filter((result) => result.status === 'submitted' || result.status === 'awaiting_review').length,
        averagePercentage: (() => {
          const valid = row.results.filter((result) => result.status === 'graded' && typeof result.score === 'number' && result.score >= 0 && result.score <= row.maximumMarks)
          return valid.length ? Math.round(valid.reduce((sum, result) => sum + (result.score! / row.maximumMarks * 100), 0) / valid.length * 10) / 10 : null
        })(),
      })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    }
  },

  async assignmentDetail(auth: SchoolAuth, id: string) {
    const row = await Assignment.findOne({ _id: oid(id), schoolId: oid(auth.schoolId) }).lean()
    if (!row) throw ApiError.notFound('Assignment not found')
    const students = await Student.find({ _id: { $in: row.eligibleStudentIds }, schoolId: oid(auth.schoolId), status: 'active' })
      .select('_id fullName grade className rollNumber').lean()
    const teacher = row.teacherId
      ? await Teacher.findOne({ _id: row.teacherId, schoolId: oid(auth.schoolId) }).select('name').lean()
      : null
    const now = new Date()
    const submissions = students.map((student) => {
      const record = row.submissions.find((item) => item.studentId.equals(student._id))
      const status = record?.status === 'overdue' || (!record || record.status === 'pending') && row.status === 'published' && row.dueAt < now
        ? 'overdue'
        : record?.status || 'pending'
      return {
        student: { id: student._id.toString(), name: student.fullName, grade: student.grade, className: student.className || null, rollNumber: student.rollNumber },
        status,
        submittedAt: record?.submittedAt || null,
        reviewedAt: record?.reviewedAt || null,
        score: record?.status === 'reviewed' ? record.score ?? null : null,
        revisionRequested: record?.revisionRequested || false,
      }
    })
    return {
      id: row._id.toString(), title: row.title, description: row.description || null,
      instructions: row.instructions, assignmentType: row.assignmentType || null, grade: row.grade,
      className: row.className || null, teacherName: teacher?.name || null,
      assignedAt: row.assignedAt, dueAt: row.dueAt, status: row.status,
      maximumMarks: row.maxMarks ?? null,
      summary: {
        eligible: students.length,
        submitted: submissions.filter((item) => item.status === 'submitted' || item.status === 'reviewed').length,
        pending: submissions.filter((item) => item.status === 'pending').length,
        overdue: submissions.filter((item) => item.status === 'overdue').length,
        excused: submissions.filter((item) => item.status === 'excused').length,
        reviewed: submissions.filter((item) => item.status === 'reviewed').length,
      },
      submissions,
    }
  },

  async assessmentDetail(auth: SchoolAuth, id: string) {
    const row = await Assessment.findOne({ _id: oid(id), schoolId: oid(auth.schoolId) }).lean()
    if (!row) throw ApiError.notFound('Assessment not found')
    const students = await Student.find({ _id: { $in: row.eligibleStudentIds }, schoolId: oid(auth.schoolId), status: 'active' })
      .select('_id fullName grade className rollNumber').lean()
    const teacher = row.teacherId
      ? await Teacher.findOne({ _id: row.teacherId, schoolId: oid(auth.schoolId) }).select('name').lean()
      : null
    const results = students.map((student) => {
      const result = row.results.find((item) => item.studentId.equals(student._id))
      const scoreIsValid = result?.status === 'graded' && typeof result.score === 'number' && result.score >= 0 && result.score <= row.maximumMarks
      return {
        student: { id: student._id.toString(), name: student.fullName, grade: student.grade, className: student.className || null, rollNumber: student.rollNumber },
        status: result?.status || 'not_attempted',
        submittedAt: result?.submittedAt || null,
        gradedAt: result?.gradedAt || null,
        score: scoreIsValid ? result.score : null,
        percentage: scoreIsValid ? Math.round(result.score! / row.maximumMarks * 1000) / 10 : null,
      }
    })
    const graded = results.filter((result) => result.percentage !== null)
    const scoreBands = [
      { band: '0–49%', count: graded.filter((item) => item.percentage! < 50).length },
      { band: '50–69%', count: graded.filter((item) => item.percentage! >= 50 && item.percentage! < 70).length },
      { band: '70–84%', count: graded.filter((item) => item.percentage! >= 70 && item.percentage! < 85).length },
      { band: '85–100%', count: graded.filter((item) => item.percentage! >= 85).length },
    ]
    return {
      id: row._id.toString(), title: row.title, description: row.description || null,
      instructions: row.instructions || null, topic: row.topic, assessmentType: row.assessmentType || null,
      grade: row.grade, className: row.className || null, teacherName: teacher?.name || null,
      scheduledAt: row.scheduledAt, durationMinutes: row.durationMinutes, maximumMarks: row.maximumMarks,
      status: row.status,
      questions: row.questions.map((question) => ({ id: question.id, type: question.type, prompt: question.prompt, options: question.options || [], marks: question.marks })),
      summary: {
        eligible: students.length,
        attempted: results.filter((item) => !['not_attempted', 'excused'].includes(item.status)).length,
        graded: graded.length,
        pendingGrading: results.filter((item) => item.status === 'submitted' || item.status === 'awaiting_review').length,
        excused: results.filter((item) => item.status === 'excused').length,
        averagePercentage: graded.length ? Math.round(graded.reduce((sum, item) => sum + item.percentage!, 0) / graded.length * 10) / 10 : null,
      },
      scoreBands,
      results,
    }
  },

  async exportCsv(auth: SchoolAuth, query: Record<string, unknown>) {
    const kind = query.kind
    if (kind !== 'assignments' && kind !== 'assessments') throw ApiError.badRequest('Export kind must be assignments or assessments')
    if (kind === 'assignments') {
      assertStatus(query, ['draft', 'scheduled', 'published', 'closed', 'archived'])
      const rows = await Assignment.find(schoolFilter(auth, query, 'assignedAt')).sort({ assignedAt: -1 }).limit(501).lean()
      if (rows.length > 500) throw ApiError.badRequest('Narrow the filters to export at most 500 records')
      return `\uFEFF${[
        ['Title', 'Grade', 'Classroom', 'Status', 'Assigned at', 'Due at', 'Eligible', 'Submitted/reviewed', 'Pending', 'Overdue', 'Excused'],
        ...rows.map((row) => {
          const counts = assignmentRecipientCounts(row, new Date())
          return [row.title, row.grade, row.className || '', row.status, row.assignedAt, row.dueAt, row.eligibleStudentIds.length, counts.submitted, counts.pending, counts.overdue, counts.excused]
        }),
      ].map(csvRow).join('')}`
    }
    assertStatus(query, ['draft', 'scheduled', 'published', 'completed', 'archived'])
    const rows = await Assessment.find({
      ...schoolFilter(auth, query, 'scheduledAt'),
      ...(query.subject ? { topic: String(query.subject).slice(0, 100) } : {}),
    }).sort({ scheduledAt: -1 }).limit(501).lean()
    if (rows.length > 500) throw ApiError.badRequest('Narrow the filters to export at most 500 records')
    return `\uFEFF${[
      ['Title', 'Grade', 'Classroom', 'Topic', 'Status', 'Scheduled at', 'Maximum marks', 'Eligible', 'Attempted', 'Graded', 'Pending grading', 'Average normalized percentage'],
      ...rows.map((row) => {
        const graded = row.results.filter((item) => item.status === 'graded' && typeof item.score === 'number' && item.score >= 0 && item.score <= row.maximumMarks)
        const average = graded.length ? Math.round(graded.reduce((sum, item) => sum + item.score! / row.maximumMarks * 100, 0) / graded.length * 10) / 10 : ''
        return [row.title, row.grade, row.className || '', row.topic, row.status, row.scheduledAt, row.maximumMarks, row.eligibleStudentIds.length, row.results.filter((item) => !['not_attempted', 'excused'].includes(item.status)).length, graded.length, row.results.filter((item) => item.status === 'submitted' || item.status === 'awaiting_review').length, average]
      }),
    ].map(csvRow).join('')}`
  },

  async createAssessment(auth: SchoolAuth, body: Record<string, unknown>) {
    const schoolId = oid(auth.schoolId)
    const scheduledAt = new Date(String(body.scheduledAt))
    if (!Number.isFinite(scheduledAt.getTime())) throw ApiError.badRequest('Scheduled date is invalid')
    const eligibleStudentIds = await scopedStudents(auth.schoolId, body.eligibleStudentIds as string[])
    if (!eligibleStudentIds.length) throw ApiError.badRequest('No eligible active students were found')
    let teacherId: Types.ObjectId | undefined
    if (body.teacherId) {
      const teacher = await Teacher.findOne({ _id: oid(String(body.teacherId)), schoolId, status: 'active' }).select('_id').lean()
      if (!teacher) throw ApiError.badRequest('Responsible teacher is not active in this school')
      teacherId = teacher._id
    }
    const row = await Assessment.create({
      schoolId,
      teacherId,
      title: body.title,
      topic: body.topic,
      grade: body.grade,
      className: body.className,
      classroomId: body.classroomId ? oid(String(body.classroomId)) : undefined,
      levelId: body.levelId ? oid(String(body.levelId)) : undefined,
      lessonId: body.lessonId ? oid(String(body.lessonId)) : undefined,
      eligibleStudentIds,
      results: eligibleStudentIds.map((studentId) => ({ studentId, status: 'not_attempted' })),
      scheduledAt,
      durationMinutes: body.durationMinutes,
      maximumMarks: body.maximumMarks,
      status: scheduledAt > new Date() ? 'scheduled' : 'published',
    })
    return { id: row._id.toString(), status: row.status }
  },
}

type Learner = { schoolId: string; id: string }

// Only return the signed-in recipient's work. Never serialize a classroom document.
async function recipient(auth: Learner, id?: string) {
  const schoolId = oid(auth.schoolId)
  const eligibleStudentIds = oid(auth.id)
  const student = await Student.findOne({ schoolId, _id: eligibleStudentIds, status: 'active' })
    .select('grade className').lean()
  if (!student) throw ApiError.forbidden()
  return {
    schoolId, eligibleStudentIds, grade: student.grade,
    className: { $in: [null, '', student.className || ''] },
    ...(id ? { _id: oid(id) } : {}),
  }
}

export const StudentEvaluationService = {
  async assignments(auth: Learner, id?: string) {
    const rows = await Assignment.find({
      ...await recipient(auth, id), status: { $in: ['published', 'closed'] }, assignedAt: { $lte: new Date() },
    }).select('title instructions dueAt status submissions').lean()
    const items = rows.map(row => {
      const work = row.submissions.find(item => item.studentId.equals(auth.id))
      return {
        id: row._id.toString(), title: row.title, instructions: row.instructions, dueAt: row.dueAt, status: row.status,
        submission: work && {
          status: work.status, responseText: work.responseText, revisionRequested: work.revisionRequested,
          score: work.status === 'reviewed' ? work.score : null, feedback: work.feedback,
        },
      }
    })
    if (id && !items.length) throw ApiError.notFound('Assignment not found')
    return id ? items[0] : items
  },

  async submitAssignment(auth: Learner, id: string, text: unknown) {
    if (typeof text !== 'string' || !text.trim() || text.length > 5000) throw ApiError.badRequest('Enter a response of up to 5000 characters')
    const scope = await recipient(auth, id)
    const submittedAt = new Date()
    const responseText = text.trim()
    const saved = await Assignment.updateOne({
      ...scope, status: 'published', assignedAt: { $lte: submittedAt }, dueAt: { $gt: submittedAt },
      submissions: { $elemMatch: { studentId: oid(auth.id), $or: [
        { status: 'pending' }, { status: { $in: ['submitted','reviewed'] }, revisionRequested: true },
      ] } },
    }, {
      $set: { 'submissions.$[mine].status': 'submitted', 'submissions.$[mine].responseText': responseText,
        'submissions.$[mine].revisionRequested': false, 'submissions.$[mine].submittedAt': submittedAt },
      $push: { 'submissions.$[mine].history': { responseText, submittedAt } },
    }, { arrayFilters: [{ 'mine.studentId': oid(auth.id) }] })
    if (!saved.modifiedCount) throw ApiError.conflict('This assignment is not accepting another response')
    return { status: 'submitted' }
  },

  async assessments(auth: Learner, id?: string) {
    const rows = await Assessment.find({
      ...await recipient(auth, id), status: { $in: ['published','completed'] }, scheduledAt: { $lte: new Date() },
    }).select('title status scheduledAt durationMinutes maximumMarks results').lean()
    const items = rows.map(row => {
      const result = row.results.find(item => item.studentId.equals(auth.id))
      const released = result?.status === 'graded' && !!result.releasedAt
      return {
        id: row._id.toString(), title: row.title, status: row.status, scheduledAt: row.scheduledAt,
        durationMinutes: row.durationMinutes, maximumMarks: row.maximumMarks, released,
        score: released ? result.score : null, feedback: released ? result.feedback : null,
      }
    })
    if (id && !items.length) throw ApiError.notFound('Assessment not found')
    return id ? items[0] : items
  },

  async start(auth: Learner, id: string) {
    const scope = await recipient(auth, id)
    const now = new Date()
    const active = { ...scope, status: 'published', scheduledAt: { $lte: now } }
    const attempt = { studentId: oid(auth.id), status: 'not_attempted' }
    await Assessment.updateOne({ ...active, results: { $elemMatch: { ...attempt, startedAt: null } } },
      { $set: { 'results.$[mine].startedAt': now } }, { arrayFilters: [{ 'mine.studentId': oid(auth.id) }] })
    const row = await Assessment.findOne({ ...active, results: { $elemMatch: attempt } }).lean()
    const startedAt = row?.results.find(item => item.studentId.equals(auth.id))?.startedAt
    if (!row || !startedAt) throw ApiError.conflict('Assessment is unavailable')
    if (Date.now() >= startedAt.getTime() + row.durationMinutes * 60000) throw ApiError.badRequest('Time has expired')
    return { startedAt, durationMinutes: row.durationMinutes, instructions: row.instructions,
      questions: row.questions.map(({ id, prompt, type, options, marks }) => ({ id, prompt, type, options, marks })) }
  },

  async submitAssessment(auth: Learner, id: string, input: unknown) {
    const active = { ...await recipient(auth, id), status: 'published', scheduledAt: { $lte: new Date() } }
    const row = await Assessment.findOne(active).select('+questions.correctAnswer').lean()
    const attempt = row?.results.find(item => item.studentId.equals(auth.id))
    if (!row || !attempt?.startedAt || attempt.status !== 'not_attempted') throw ApiError.conflict('No open attempt')
    if (Date.now() >= attempt.startedAt.getTime() + row.durationMinutes * 60000) throw ApiError.badRequest('Time has expired')
    if (!Array.isArray(input) || !input.length || input.length > row.questions.length) throw ApiError.badRequest('Invalid answers')
    const seen = new Set<string>()
    let objectiveScore = 0
    const answers = input.map(item => {
      const question = row.questions.find(q => q.id === item?.questionId)
      if (!question || seen.has(question.id) || typeof item.answer !== 'string' || item.answer.length > 5000) {
        throw ApiError.badRequest('Invalid answer')
      }
      seen.add(question.id)
      const answer = item.answer.trim()
      if (['true_false','mcq','fill_blank'].includes(question.type) && question.correctAnswer &&
          question.correctAnswer.trim().toLowerCase() === answer.toLowerCase()) objectiveScore += question.marks
      return { questionId: question.id, answer }
    })
    const saved = await Assessment.updateOne({
      ...active, results: { $elemMatch: { studentId: oid(auth.id), status: 'not_attempted', startedAt: attempt.startedAt } },
    }, { $set: { 'results.$[mine].answers': answers, 'results.$[mine].submittedAt': new Date(),
      'results.$[mine].status': 'submitted', 'results.$[mine].score': objectiveScore } }, { arrayFilters: [{ 'mine.studentId': oid(auth.id) }] })
    if (!saved.modifiedCount) throw ApiError.conflict('Attempt already submitted')
    return { objectiveScore }
  },
}
