import { requireKGATeacher } from './teacher-student-access.service'
import { Types } from 'mongoose'
import { Assignment } from '../models/Assignment'
import { Assessment } from '../models/Assessment'
import { AcademicIntervention } from '../models/AcademicIntervention'
import { ActivityAttempt } from '../models/ActivityAttempt'
import { MistakeRecord } from '../models/MistakeRecord'
import { Progress } from '../models/Progress'
import { Student } from '../models/Student'
import { Teacher } from '../models/Teacher'
import { ApiError } from '../utils/ApiError'
import { csvRow } from './report-csv.service'

type Auth = { schoolId: string; id: string }

function oid(value: string) {
  if (!Types.ObjectId.isValid(value)) throw ApiError.badRequest('Invalid identifier')
  return new Types.ObjectId(value)
}

async function authorizedStudentFilter(auth: Auth) {
  const schoolId = oid(auth.schoolId)
  const teacher = await Teacher.findOne({ _id: oid(auth.id), schoolId, status: 'active' })
  if (!teacher) throw ApiError.forbidden('Teacher account is not active in this school')
  if (teacher.teacherScope === 'KG_A') {
    // Keep the mandatory roster constraints separate from user-selected filters.
    return { $and: [await requireKGATeacher(auth.schoolId, auth.id)] }
  }
  const assignments = teacher.assignedClasses?.length
    ? teacher.assignedClasses
    : teacher.assignedClassId && teacher.assignedGrade !== undefined
      ? [{ grade: teacher.assignedGrade, className: teacher.assignedClassName }]
      : []
  if (!assignments.length) throw ApiError.forbidden('No authorized classrooms are assigned to this teacher')
  const result: any = { schoolId, $and: [{ grade: { $gt: 0 } }] }
  result.$or = assignments.map((item: any) => ({
      grade: item.grade,
      ...(item.division ? { division: item.division } : {}),
      ...(item.sectionName ? { className: item.sectionName } :
        item.className && item.className !== 'Class ' + item.grade ? { className: item.className } : {}),
  }))
  return result
}

async function authorizedStudents(auth: Auth) {
  const filter = await authorizedStudentFilter(auth)
  return Student.find({ ...filter, status: 'active' }).select('_id fullName grade className rollNumber').lean()
}

function paginate(query: Record<string, unknown>, max = 100) {
  const page = query.page === undefined ? 1 : Number(query.page)
  const limit = query.limit === undefined ? 25 : Number(query.limit)
  if (!Number.isSafeInteger(page) || page < 1 || page * limit > 10000000) {
    throw ApiError.badRequest('Page must be a positive, safe integer')
  }
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > max) {
    throw ApiError.badRequest(`Limit must be between 1 and ${max}`)
  }
  return { page, limit, skip: (page - 1) * limit }
}

function dateRange(query: Record<string, unknown>) {
  const range: Record<string, Date> = {}
  if (query.from) {
    const value = new Date(String(query.from))
    if (!Number.isFinite(value.getTime())) throw ApiError.badRequest('Invalid from date')
    range.$gte = value
  }
  if (query.to) {
    const value = new Date(String(query.to))
    if (!Number.isFinite(value.getTime())) throw ApiError.badRequest('Invalid to date')
    range.$lte = value
  }
  if (range.$gte && range.$lte && range.$gte > range.$lte) throw ApiError.badRequest('The from date must not be after the to date')
  return range
}

function validateListFilters(query: Record<string, unknown>, statuses: readonly string[]) {
  if (query.status !== undefined && (typeof query.status !== 'string' || !statuses.includes(query.status))) {
    throw ApiError.badRequest('Invalid status filter')
  }
  if (query.grade !== undefined) {
    const grade = Number(query.grade)
    if (!Number.isInteger(grade) || grade < 0 || grade > 10) throw ApiError.badRequest('Grade must be an integer from 0 to 10')
  }
  for (const key of ['className', 'search']) {
    if (query[key] !== undefined && (typeof query[key] !== 'string' || query[key].length > (key === 'className' ? 100 : 200))) {
      throw ApiError.badRequest(`Invalid ${key} filter`)
    }
  }
}

function csvDocument(headers: readonly unknown[], rows: readonly (readonly unknown[])[]) {
  return `\uFEFF${[headers, ...rows].map(csvRow).join('')}`
}

function classroomKey(grade: number, className?: string | null) {
  return `${grade}:${className || 'Unassigned'}`
}

function trendBuckets(attempts: Array<{ createdAt: Date; score: number }>) {
  const weekly = new Map<string, number[]>()
  const monthly = new Map<string, number[]>()
  for (const attempt of attempts) {
    const date = new Date(attempt.createdAt)
    if (!Number.isFinite(date.getTime())) continue
    const weekStart = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
    const day = (weekStart.getUTCDay() + 6) % 7
    weekStart.setUTCDate(weekStart.getUTCDate() - day)
    const week = weekStart.toISOString().slice(0, 10)
    const month = week.slice(0, 7)
    weekly.set(week, [...(weekly.get(week) || []), attempt.score])
    monthly.set(month, [...(monthly.get(month) || []), attempt.score])
  }
  const summarize = (buckets: Map<string, number[]>) => [...buckets.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([period, scores]) => ({
    period,
    attempts: scores.length,
    averageScore: scores.length ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length * 10) / 10 : null,
  }))
  return { weekly: summarize(weekly), monthly: summarize(monthly) }
}

function normalizeAssessmentQuestions(raw: unknown) {
  if (!Array.isArray(raw) || !raw.length) throw ApiError.badRequest('Add at least one question')
  const questions = raw.map((entry) => {
    const question = entry as Record<string, any>
    const type = question.type
    const prompt = typeof question.prompt === 'string' ? question.prompt.trim() : ''
    const marks = Number(question.marks)
    if (!['mcq', 'true_false', 'short_text', 'written', 'fill_blank'].includes(type)) {
      throw ApiError.badRequest('Unsupported question type')
    }
    if (!prompt || prompt.length > 2000 || !Number.isFinite(marks) || marks <= 0 || marks > 1000) {
      throw ApiError.badRequest('Each question requires a prompt and positive marks')
    }
    const options = Array.isArray(question.options)
      ? question.options.map((option: unknown) => typeof option === 'string' ? option.trim() : '')
      : []
    const correctAnswer = typeof question.correctAnswer === 'string' ? question.correctAnswer.trim() : ''
    if (type === 'mcq' || type === 'true_false') {
      if (options.length < 2 || options.some((option: string) => !option) || new Set(options).size !== options.length) {
        throw ApiError.badRequest('Objective questions require at least two unique options')
      }
      if (!correctAnswer || !options.includes(correctAnswer)) throw ApiError.badRequest('Objective questions require a valid answer')
    }
    if (type === 'fill_blank' && !correctAnswer) throw ApiError.badRequest('Fill-in-the-blank questions require an expected answer')
    return {
      id: String(question.id || new Types.ObjectId()),
      type, prompt, options, correctAnswer: correctAnswer || undefined, marks,
    }
  })
  if (new Set(questions.map((question) => question.id)).size !== questions.length) {
    throw ApiError.badRequest('Question identifiers must be unique')
  }
  const maximumMarks = questions.reduce((sum, question) => sum + question.marks, 0)
  if (maximumMarks > 1000) throw ApiError.badRequest('Assessment maximum marks cannot exceed 1000')
  return { questions, maximumMarks }
}

function selectedRecipients(raw: unknown, allowed: Set<string>) {
  if (!Array.isArray(raw) || !raw.length || raw.some((id) => typeof id !== 'string' || !Types.ObjectId.isValid(id))) {
    throw ApiError.badRequest('Select at least one valid student')
  }
  const ids = raw as string[]
  if (new Set(ids).size !== ids.length) throw ApiError.badRequest('Student recipients must be unique')
  if (ids.some((id) => !allowed.has(id))) throw ApiError.forbidden('One or more selected students are outside your classrooms')
  return ids
}

export const TeacherEvaluationService = {
  async assignmentOptions(auth: Auth) {
    const students = await authorizedStudents(auth)
    const classrooms = [...new Map(students.filter((s) => s.className).map((s) => [s.className, s.className])).keys()]
    const grades = [...new Set(students.map((s) => s.grade))].sort((a, b) => a - b)
    return {
      grades: grades.map((grade) => ({ value: String(grade), label: grade === 0 ? 'KG' : `Grade ${grade}` })),
      classrooms: classrooms.map((name) => ({ value: name as string, label: name as string })),
      students: students.map((student) => ({ value: student._id.toString(), label: `${student.fullName} (${student.rollNumber})`, grade: student.grade, className: student.className || null })),
    }
  },

  async assignmentOverview(auth: Auth) {
    const students = await authorizedStudents(auth)
    const ids = students.map((student) => student._id)
    const schoolId = oid(auth.schoolId)
    const rows = await Assignment.find({ schoolId, teacherId: oid(auth.id), eligibleStudentIds: { $in: ids } })
      .select('status dueAt eligibleStudentIds submissions').lean()
    const now = new Date()
    let pending = 0
    let overdue = 0
    let awaitingReview = 0
    for (const row of rows) {
      for (const studentId of row.eligibleStudentIds) {
        if (!ids.some((id) => id.equals(studentId))) continue
        const submission = row.submissions.find((item) => item.studentId.equals(studentId))
        if (!submission || submission.status === 'pending') {
          pending++
          if (row.status === 'published' && row.dueAt < now) overdue++
        } else if (submission.status === 'submitted') awaitingReview++
      }
    }
    return {
      totalAssignments: rows.length,
      activeAssignments: rows.filter((row) => row.status === 'published').length,
      pendingSubmissions: pending,
      overdueSubmissions: overdue,
      awaitingReview,
      completedAssignments: rows.filter((row) => row.status === 'closed').length,
      definitions: {
        pendingSubmissions: 'Authorized eligible recipients with no submitted or reviewed submission.',
        overdueSubmissions: 'Pending recipients after a published assignment deadline.',
      },
    }
  },

  async listAssignments(auth: Auth, query: Record<string, unknown>) {
    validateListFilters(query, ['draft', 'scheduled', 'published', 'closed', 'archived'])
    const students = await authorizedStudents(auth)
    const ids = students.map((student) => student._id)
    const filter: Record<string, unknown> = { schoolId: oid(auth.schoolId), teacherId: oid(auth.id), eligibleStudentIds: { $in: ids } }
    if (query.status) filter.status = query.status
    if (query.grade !== undefined) filter.grade = query.grade
    if (query.className) filter.className = query.className
    if (query.search) filter.title = { $regex: String(query.search).slice(0, 200).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' }
    const range = dateRange(query)
    if (Object.keys(range).length) filter.assignedAt = range
    const { page, limit, skip } = paginate(query)
    const sort: Record<string, 1 | -1> = query.sort === 'due_soon' ? { dueAt: 1 } : query.sort === 'title' ? { title: 1 } : { assignedAt: -1 }
    if (query.sort !== undefined && !['due_soon', 'title', 'newest'].includes(String(query.sort))) throw ApiError.badRequest('Invalid assignment sort')
    const [rows, total] = await Promise.all([
      Assignment.find(filter).sort(sort).skip(skip).limit(limit).lean(),
      Assignment.countDocuments(filter),
    ])
    const now = new Date()
    return {
      rows: rows.map((row) => {
        const eligible = row.eligibleStudentIds.filter((id) => ids.some((allowed) => allowed.equals(id)))
        const submitted = row.submissions.filter((item) => eligible.some((id) => id.equals(item.studentId)) && ['submitted', 'reviewed'].includes(item.status)).length
        const reviewed = row.submissions.filter((item) => eligible.some((id) => id.equals(item.studentId)) && item.status === 'reviewed').length
        const overdue = row.status === 'published' && row.dueAt < now
          ? row.submissions.filter((item) => eligible.some((id) => id.equals(item.studentId)) && item.status === 'pending').length
          : 0
        return {
          id: row._id.toString(), title: row.title, grade: row.grade, className: row.className || null,
          assignedAt: row.assignedAt, dueAt: row.dueAt, eligibleCount: eligible.length,
          submittedCount: submitted, pendingCount: Math.max(0, eligible.length - submitted), reviewedCount: reviewed,
          overdueCount: overdue, status: row.status,
        }
      }),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    }
  },

  async assignmentDetail(auth: Auth, id: string) {
    if (!Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid identifier')
    const students = await authorizedStudents(auth)
    const allowedIds = new Set(students.map((student) => student._id.toString()))
    const row = await Assignment.findOne({ _id: id, schoolId: oid(auth.schoolId), teacherId: oid(auth.id) }).lean()
    if (!row) throw ApiError.notFound('Assignment not found')
    const eligible = row.eligibleStudentIds.filter((studentId) => allowedIds.has(studentId.toString()))
    const studentMap = new Map(students.map((student) => [student._id.toString(), student]))
    return {
      ...row,
      id: row._id.toString(),
      recipients: eligible.map((studentId) => {
        const student = studentMap.get(studentId.toString())
        const submission = row.submissions.find((item) => item.studentId.equals(studentId))
        return { studentId: studentId.toString(), name: student?.fullName || 'Student', rollNumber: student?.rollNumber || '', submission: submission || { status: 'pending' } }
      }),
    }
  },

  async createAssignment(auth: Auth, body: Record<string, any>) {
    const students = await authorizedStudents(auth)
    const allowed = new Set(students.map((student) => student._id.toString()))
    const recipientIds = selectedRecipients(body.eligibleStudentIds, allowed)
    const dueAt = new Date(body.dueAt)
    if (!Number.isFinite(dueAt.getTime()) || dueAt <= new Date()) throw ApiError.badRequest('Due date must be in the future')
    const status = body.status === 'draft' ? 'draft' : 'draft'
    const row = await Assignment.create({
      schoolId: oid(auth.schoolId), teacherId: oid(auth.id), title: body.title, description: body.description,
      instructions: body.instructions, assignmentType: body.assignmentType, maxMarks: body.maxMarks,
      submissionInstructions: body.submissionInstructions, grade: body.grade, className: body.className,
      classroomId: body.classroomId ? oid(body.classroomId) : undefined,
      levelId: body.levelId ? oid(body.levelId) : undefined, lessonId: body.lessonId ? oid(body.lessonId) : undefined,
      activityIds: (body.activityIds || []).map(oid), resourceIds: (body.resourceIds || []).map(oid),
      eligibleStudentIds: recipientIds.map(oid),
      submissions: recipientIds.map((id) => ({ studentId: oid(id), status: 'pending' })),
      dueAt, assignedAt: body.assignedAt ? new Date(body.assignedAt) : new Date(), status,
    })
    return { id: row._id.toString(), status: row.status }
  },

  async transitionAssignment(auth: Auth, id: string, action: string, body: Record<string, any> = {}) {
    if (!Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid identifier')
    const row = await Assignment.findOne({ _id: id, schoolId: oid(auth.schoolId), teacherId: oid(auth.id) })
    if (!row) throw ApiError.notFound('Assignment not found')
    if (action === 'schedule') {
      if (row.status !== 'draft') throw ApiError.badRequest('Only drafts can be scheduled')
      const publishedAt = new Date(body.publishAt)
      if (!Number.isFinite(publishedAt.getTime()) || publishedAt <= new Date()) throw ApiError.badRequest('Scheduled publication must be in the future')
      if (row.dueAt <= publishedAt) throw ApiError.badRequest('Due date must be after publication')
      row.status = 'scheduled'
      row.publishedAt = publishedAt
      row.assignedAt = publishedAt
    } else if (action === 'publish') {
      if (!['draft', 'scheduled'].includes(row.status)) throw ApiError.badRequest('Only drafts or scheduled assignments can be published')
      const publishedAt = new Date()
      if (row.dueAt <= publishedAt) throw ApiError.badRequest('Due date must be after publication')
      row.status = 'published'
      row.publishedAt = publishedAt
      row.assignedAt = publishedAt
    } else if (action === 'cancel') {
      if (row.status !== 'scheduled') throw ApiError.badRequest('Only scheduled assignments can be cancelled')
      row.status = 'draft'
      row.publishedAt = undefined
    } else if (action === 'close') {
      if (row.status !== 'published') throw ApiError.badRequest('Only published assignments can be closed')
      row.status = 'closed'; row.closedAt = new Date()
    } else if (action === 'archive') {
      row.status = 'archived'; row.archivedAt = new Date()
    } else if (action === 'reschedule') {
      if (!['published', 'closed'].includes(row.status)) throw ApiError.badRequest('Assignment cannot be rescheduled')
      const dueAt = new Date(body.dueAt)
      if (!Number.isFinite(dueAt.getTime()) || dueAt <= new Date()) throw ApiError.badRequest('Due date must be in the future')
      row.dueAt = dueAt
    } else throw ApiError.badRequest('Invalid assignment action')
    await row.save()
    return { id: row._id.toString(), status: row.status, dueAt: row.dueAt, publishedAt: row.publishedAt }
  },

  async deleteDraftAssignment(auth: Auth, id: string) {
    const row = await Assignment.findOne({ _id: id, schoolId: oid(auth.schoolId), teacherId: oid(auth.id) })
    if (!row) throw ApiError.notFound('Assignment not found')
    if (row.status !== 'draft') throw ApiError.badRequest('Only draft assignments can be deleted')
    await row.deleteOne(); return { deleted: true }
  },

  async updateDraftAssignment(auth: Auth, id: string, body: Record<string, any>) {
    if (!Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid identifier')
    const row = await Assignment.findOne({ _id: id, schoolId: oid(auth.schoolId), teacherId: oid(auth.id) })
    if (!row) throw ApiError.notFound('Assignment not found')
    if (row.status !== 'draft') throw ApiError.badRequest('Only drafts can be edited')
    if (body.title) row.title = body.title
    if (body.description !== undefined) row.description = body.description
    if (body.instructions) row.instructions = body.instructions
    if (body.assignmentType) row.assignmentType = body.assignmentType
    if (body.submissionInstructions !== undefined) row.submissionInstructions = body.submissionInstructions
    if (body.maxMarks !== undefined) row.maxMarks = body.maxMarks
    if (body.grade !== undefined) row.grade = body.grade
    if (body.className !== undefined) row.className = body.className
    if (body.eligibleStudentIds !== undefined) {
      if (!Array.isArray(body.eligibleStudentIds)) throw ApiError.badRequest('Eligible students must be a list')
      const students = await authorizedStudents(auth)
      const allowed = new Set(students.map((student) => student._id.toString()))
      const recipientIds = selectedRecipients(body.eligibleStudentIds, allowed)
      row.eligibleStudentIds = recipientIds.map(oid)
      row.submissions = recipientIds.map((studentId: string) => {
        const existing = row.submissions.find((submission) => submission.studentId.equals(studentId))
        return existing || { studentId: oid(studentId), status: 'pending' as const }
      }) as typeof row.submissions
    }
    if (body.dueAt) {
      const dueAt = new Date(body.dueAt)
      if (!Number.isFinite(dueAt.getTime()) || dueAt <= new Date()) throw ApiError.badRequest('Due date must be in the future')
      row.dueAt = dueAt
    }
    await row.save()
    return { id: row._id.toString(), status: row.status }
  },

  async reviewAssignment(auth: Auth, assignmentId: string, studentId: string, body: Record<string, any>) {
    if (!Types.ObjectId.isValid(assignmentId) || !Types.ObjectId.isValid(studentId)) throw ApiError.badRequest('Invalid identifier')
    const allowed = await authorizedStudents(auth)
    if (!allowed.some((student) => student._id.equals(studentId))) throw ApiError.forbidden('Student is outside your authorized classrooms')
    const row = await Assignment.findOne({ _id: assignmentId, schoolId: oid(auth.schoolId), teacherId: oid(auth.id) })
    if (!row) throw ApiError.notFound('Assignment not found')
    const submission = row.submissions.find((item) => item.studentId.equals(studentId))
    if (!submission) throw ApiError.notFound('Submission record not found')
    if (typeof body.score === 'number') {
      if (!Number.isFinite(body.score) || typeof row.maxMarks !== 'number' || body.score < 0 || body.score > row.maxMarks) throw ApiError.badRequest(`Score must be between 0 and ${row.maxMarks || 0}`)
      submission.score = body.score
    }
    if (body.feedback !== undefined && (typeof body.feedback !== 'string' || body.feedback.length > 5000)) throw ApiError.badRequest('Feedback must be 5000 characters or fewer')
    if (typeof body.feedback === 'string') submission.feedback = body.feedback
    if (!['submitted', 'reviewed'].includes(submission.status)) throw ApiError.badRequest('Only submitted work can be reviewed')
    if (body.action === 'review' && typeof row.maxMarks === 'number' && typeof body.score !== 'number') {
      throw ApiError.badRequest('A mark is required for this assignment')
    }
    submission.reviewHistory ||= []
    submission.reviewHistory.push({
      reviewedAt: new Date(),
      reviewerId: oid(auth.id),
      action: body.action,
      score: typeof body.score === 'number' ? body.score : undefined,
      feedback: typeof body.feedback === 'string' ? body.feedback : undefined,
    })
    if (body.action === 'revision') submission.revisionRequested = true
    else if (body.action === 'review') {
      submission.status = 'reviewed'
      submission.reviewedAt = new Date()
      submission.revisionRequested = false
    } else throw ApiError.badRequest('Invalid review action')
    await row.save()
    return { studentId, status: submission.status, score: submission.score ?? null, feedback: submission.feedback ?? null }
  },

  async assessmentOptions(auth: Auth) {
    return this.assignmentOptions(auth)
  },

  async assessmentOverview(auth: Auth) {
    const students = await authorizedStudents(auth)
    const ids = students.map((student) => student._id)
    const rows = await Assessment.find({ schoolId: oid(auth.schoolId), teacherId: oid(auth.id), eligibleStudentIds: { $in: ids } })
      .select('status scheduledAt eligibleStudentIds results maximumMarks').lean()
    const now = new Date()
    const normalized: number[] = []
    let pendingGrading = 0
    for (const row of rows) {
      for (const result of row.results) {
        if (!ids.some((id) => id.equals(result.studentId))) continue
        if (result.status === 'submitted' || result.status === 'awaiting_review') pendingGrading++
        if (result.status === 'graded' && typeof result.score === 'number' && row.maximumMarks > 0) {
          normalized.push(result.score / row.maximumMarks * 100)
        }
      }
    }
    return {
      totalAssessments: rows.length,
      upcomingAssessments: rows.filter((row) => row.status === 'scheduled' || (row.status === 'published' && row.scheduledAt >= now)).length,
      activeAssessments: rows.filter((row) => row.status === 'published' && row.scheduledAt <= now).length,
      completedAssessments: rows.filter((row) => row.status === 'completed').length,
      pendingGrading,
      averagePerformance: normalized.length ? Math.round(normalized.reduce((sum, value) => sum + value, 0) / normalized.length * 10) / 10 : null,
    }
  },

  async listAssessments(auth: Auth, query: Record<string, unknown>) {
    validateListFilters(query, ['draft', 'scheduled', 'published', 'completed', 'archived'])
    const students = await authorizedStudents(auth)
    const ids = students.map((student) => student._id)
    const filter: Record<string, unknown> = { schoolId: oid(auth.schoolId), teacherId: oid(auth.id), eligibleStudentIds: { $in: ids } }
    if (query.status) filter.status = query.status
    if (query.grade !== undefined) filter.grade = query.grade
    if (query.className) filter.className = query.className
    if (query.search) filter.title = { $regex: String(query.search).slice(0, 200).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' }
    const range = dateRange(query)
    if (Object.keys(range).length) filter.scheduledAt = range
    const { page, limit, skip } = paginate(query)
    const sort: Record<string, 1 | -1> = query.sort === 'newest' ? { scheduledAt: -1 } : query.sort === 'title' ? { title: 1 } : { scheduledAt: 1 }
    if (query.sort !== undefined && !['soonest', 'newest', 'title'].includes(String(query.sort))) throw ApiError.badRequest('Invalid assessment sort')
    const [rows, total] = await Promise.all([
      Assessment.find(filter).sort(sort).skip(skip).limit(limit).lean(),
      Assessment.countDocuments(filter),
    ])
    return {
      rows: rows.map((row) => {
        const eligible = row.eligibleStudentIds.filter((id) => ids.some((allowed) => allowed.equals(id)))
        return {
          id: row._id.toString(), title: row.title, grade: row.grade, className: row.className || null,
          topic: row.topic, assessmentType: row.assessmentType, scheduledAt: row.scheduledAt,
          durationMinutes: row.durationMinutes, maximumMarks: row.maximumMarks, eligibleCount: eligible.length,
          submittedCount: row.results.filter((result) => eligible.some((id) => id.equals(result.studentId)) && result.status !== 'not_attempted').length,
          pendingGrading: row.results.filter((result) => eligible.some((id) => id.equals(result.studentId)) && (result.status === 'submitted' || result.status === 'awaiting_review')).length,
          status: row.status,
        }
      }),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    }
  },

  async assessmentDetail(auth: Auth, id: string) {
    if (!Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid identifier')
    const students = await authorizedStudents(auth)
    const allowed = new Map(students.map((student) => [student._id.toString(), student]))
    const row = await Assessment.findOne({ _id: id, schoolId: oid(auth.schoolId), teacherId: oid(auth.id) })
      .select('+questions.correctAnswer').lean()
    if (!row) throw ApiError.notFound('Assessment not found')
    return {
      ...row,
      id: row._id.toString(),
      recipients: row.eligibleStudentIds.filter((id) => allowed.has(id.toString())).map((id) => {
        const student = allowed.get(id.toString())
        const result = row.results.find((item) => item.studentId.equals(id))
        return { studentId: id.toString(), name: student?.fullName || 'Student', rollNumber: student?.rollNumber || '', result: result || { status: 'not_attempted' } }
      }),
      questions: row.status === 'draft'
        ? row.questions
        : row.questions.map((question) => ({ id: question.id, type: question.type, prompt: question.prompt, options: question.options, marks: question.marks })),
    }
  },

  async createAssessment(auth: Auth, body: Record<string, any>) {
    const students = await authorizedStudents(auth)
    const allowed = new Set(students.map((student) => student._id.toString()))
    const recipientIds = selectedRecipients(body.eligibleStudentIds, allowed)
    const scheduledAt = new Date(body.scheduledAt)
    if (!Number.isFinite(scheduledAt.getTime())) throw ApiError.badRequest('Invalid scheduled date')
    const { questions, maximumMarks } = normalizeAssessmentQuestions(body.questions)
    if (maximumMarks !== Number(body.maximumMarks)) throw ApiError.badRequest('Maximum marks must equal the sum of question marks')
    const row = await Assessment.create({
      schoolId: oid(auth.schoolId), teacherId: oid(auth.id), title: body.title, description: body.description,
      instructions: body.instructions, assessmentType: body.assessmentType, topic: body.topic, grade: body.grade,
      className: body.className, classroomId: body.classroomId ? oid(body.classroomId) : undefined,
      levelId: body.levelId ? oid(body.levelId) : undefined, lessonId: body.lessonId ? oid(body.lessonId) : undefined,
      eligibleStudentIds: recipientIds.map(oid), results: recipientIds.map((id) => ({ studentId: oid(id), status: 'not_attempted' })),
      scheduledAt, durationMinutes: body.durationMinutes, maximumMarks, questions, status: 'draft',
    })
    return { id: row._id.toString(), status: row.status }
  },

  async transitionAssessment(auth: Auth, id: string, action: string, body: Record<string, any> = {}) {
    if (!Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid identifier')
    const row = await Assessment.findOne({ _id: id, schoolId: oid(auth.schoolId), teacherId: oid(auth.id) })
    if (!row) throw ApiError.notFound('Assessment not found')
    if (action === 'schedule') {
      if (row.status !== 'draft') throw ApiError.badRequest('Only drafts can be scheduled')
      if (!row.questions?.length) throw ApiError.badRequest('Add questions before scheduling')
      const scheduledAt = new Date(body.scheduledAt)
      if (!Number.isFinite(scheduledAt.getTime()) || scheduledAt <= new Date()) throw ApiError.badRequest('Scheduled date must be in the future')
      row.scheduledAt = scheduledAt
      row.status = 'scheduled'
    } else if (action === 'publish') {
      if (!['draft', 'scheduled'].includes(row.status)) throw ApiError.badRequest('Only drafts or scheduled assessments can be published')
      if (!row.questions?.length) throw ApiError.badRequest('Add questions before publishing')
      row.scheduledAt = new Date()
      row.status = 'published'
    } else if (action === 'close') {
      if (!['published', 'scheduled'].includes(row.status)) throw ApiError.badRequest('Only active assessments can be closed')
      row.status = 'completed'
    } else if (action === 'cancel') {
      if (row.status !== 'scheduled') throw ApiError.badRequest('Only scheduled assessments can be cancelled')
      row.status = 'draft'
    } else if (action === 'archive') {
      if (row.status === 'archived') throw ApiError.badRequest('Assessment is already archived')
      row.status = 'archived'
    } else throw ApiError.badRequest('Invalid assessment action')
    await row.save()
    return { id: row._id.toString(), status: row.status, scheduledAt: row.scheduledAt }
  },

  async deleteDraftAssessment(auth: Auth, id: string) {
    const row = await Assessment.findOne({ _id: id, schoolId: oid(auth.schoolId), teacherId: oid(auth.id) })
    if (!row) throw ApiError.notFound('Assessment not found')
    if (row.status !== 'draft') throw ApiError.badRequest('Only draft assessments can be deleted')
    await row.deleteOne(); return { deleted: true }
  },

  async updateDraftAssessment(auth: Auth, id: string, body: Record<string, any>) {
    if (!Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid identifier')
    const row = await Assessment.findOne({ _id: id, schoolId: oid(auth.schoolId), teacherId: oid(auth.id) })
    if (!row) throw ApiError.notFound('Assessment not found')
    if (row.status !== 'draft') throw ApiError.badRequest('Only drafts can be edited')
    if (body.title) row.title = body.title
    if (body.description !== undefined) row.description = body.description
    if (body.instructions !== undefined) row.instructions = body.instructions
    if (body.topic) row.topic = body.topic
    if (body.assessmentType) row.assessmentType = body.assessmentType
    if (body.scheduledAt !== undefined) {
      const scheduledAt = new Date(body.scheduledAt)
      if (!Number.isFinite(scheduledAt.getTime())) throw ApiError.badRequest('Invalid scheduled date')
      row.scheduledAt = scheduledAt
    }
    if (body.durationMinutes !== undefined) row.durationMinutes = body.durationMinutes
    if (body.questions !== undefined) {
      const { questions, maximumMarks } = normalizeAssessmentQuestions(body.questions)
      row.questions = questions as typeof row.questions
      row.maximumMarks = maximumMarks
    }
    if (body.eligibleStudentIds !== undefined) {
      if (!Array.isArray(body.eligibleStudentIds)) throw ApiError.badRequest('Eligible students must be a list')
      const students = await authorizedStudents(auth)
      const allowed = new Set(students.map((student) => student._id.toString()))
      const recipientIds = selectedRecipients(body.eligibleStudentIds, allowed)
      row.eligibleStudentIds = recipientIds.map(oid)
      row.results = recipientIds.map((studentId: string) => {
        const existing = row.results.find((result) => result.studentId.equals(studentId))
        return existing || { studentId: oid(studentId), status: 'not_attempted' as const }
      }) as typeof row.results
    }
    await row.save()
    return { id: row._id.toString(), status: row.status }
  },

  async gradeAssessment(auth: Auth, assessmentId: string, studentId: string, body: Record<string, any>) {
    if (!Types.ObjectId.isValid(assessmentId) || !Types.ObjectId.isValid(studentId)) throw ApiError.badRequest('Invalid identifier')
    const allowed = await authorizedStudents(auth)
    if (!allowed.some((student) => student._id.equals(studentId))) throw ApiError.forbidden('Student is outside your authorized classrooms')
    const row = await Assessment.findOne({ _id: assessmentId, schoolId: oid(auth.schoolId), teacherId: oid(auth.id) })
    if (!row) throw ApiError.notFound('Assessment not found')
    const result = row.results.find((item) => item.studentId.equals(studentId))
    if (!result) throw ApiError.notFound('Attempt not found')
    if (!['submitted', 'awaiting_review', 'graded'].includes(result.status)) {
      throw ApiError.badRequest('Only submitted assessment attempts can be graded')
    }
    const score = Number(body.score)
    if (!Number.isFinite(score) || score < 0 || score > row.maximumMarks) throw ApiError.badRequest(`Score must be between 0 and ${row.maximumMarks}`)
    if (body.release !== undefined && typeof body.release !== 'boolean') throw ApiError.badRequest('Release must be true or false')
    if (body.feedback !== undefined && (typeof body.feedback !== 'string' || body.feedback.length > 5000)) {
      throw ApiError.badRequest('Feedback must be 5000 characters or fewer')
    }
    result.score = score
    result.feedback = typeof body.feedback === 'string' ? body.feedback : result.feedback
    result.status = body.release === true ? 'graded' : 'awaiting_review'
    result.releasedAt = body.release === true ? new Date() : undefined
    result.gradedAt = new Date()
    await row.save()
    return { studentId, status: result.status, score, released: result.status === 'graded' }
  },

  async learningOverview(auth: Auth, query: Record<string, unknown>) {
    validateListFilters(query, [])
    const filter = await authorizedStudentFilter(auth)
    const date = dateRange(query)
    if (query.className) (filter as any).className = String(query.className)
    if (query.grade !== undefined) (filter as any).grade = Number(query.grade)
    const students = await Student.find({ ...filter, status: 'active' }).select('_id grade className fullName rollNumber').lean()
    const ids = students.map((student) => student._id)
    if (!ids.length) return {
      evidenceAvailable: false, students: [], trends: { weekly: [], monthly: [] }, classrooms: [],
      summary: { students: 0, recordedLearners: 0, recordedActivities: 0, completedLevels: 0, averageAccuracy: null, assessmentPerformance: null, learningTimeMinutes: null, requiringPractice: 0, assignmentSubmissionRate: null },
      evidenceDefinitions: {
        recordedActivities: 'Generic ActivityAttempt records only.',
        specializedAttempts: 'KGAlphabetAttempt, KGLevel2Attempt, and KGContinuationAttempt are excluded because they use non-comparable outcome schemas. No separate Class 1 attempt model was found; Class 1 activity uses generic ActivityAttempt records.',
        completedLevels: 'Generic curriculum Progress records; KG-specific completion progress is excluded.',
        trends: 'Weekly and monthly buckets use UTC dates and generic ActivityAttempt records only.',
      },
    }
    const attemptMatch: Record<string, unknown> = { studentId: { $in: ids } }
    if (Object.keys(date).length) attemptMatch.createdAt = date
    const [attempts, progress, assignments, assessments, mistakes] = await Promise.all([
      ActivityAttempt.find(attemptMatch).select('studentId score timeTakenMs createdAt').lean(),
      Progress.find({ studentId: { $in: ids } }).lean(),
      Assignment.find({ schoolId: oid(auth.schoolId), teacherId: oid(auth.id), eligibleStudentIds: { $in: ids }, ...(Object.keys(date).length ? { assignedAt: date } : {}) }).select('eligibleStudentIds submissions').lean(),
      Assessment.find({ schoolId: oid(auth.schoolId), teacherId: oid(auth.id), eligibleStudentIds: { $in: ids }, ...(Object.keys(date).length ? { scheduledAt: date } : {}) }).select('eligibleStudentIds results maximumMarks').lean(),
      MistakeRecord.find({ studentId: { $in: ids }, resolved: false }).select('studentId skill attemptCount').lean(),
    ])
    const learnerIds = new Set(attempts.map((attempt) => attempt.studentId.toString()))
    const scores = attempts.filter((attempt) => typeof attempt.score === 'number')
    const averageAccuracy = scores.length ? Math.round(scores.reduce((sum, attempt) => sum + attempt.score, 0) / scores.length * 10) / 10 : null
    const learningTimeMinutes = attempts.length ? Math.round(attempts.reduce((sum, attempt) => sum + (attempt.timeTakenMs || 0), 0) / 60000) : null
    let completedLevels = 0
    for (const row of progress) completedLevels += (row as any).levels?.filter((level: any) => level.status === 'completed').length || 0
    const normalized: number[] = []
    const assessmentScoresByClass = new Map<string, number[]>()
    const studentById = new Map(students.map((student) => [student._id.toString(), student]))
    for (const assessment of assessments) for (const result of assessment.results) {
      const student = studentById.get(result.studentId.toString())
      if (result.status === 'graded' && typeof result.score === 'number' && Number.isFinite(result.score) && result.score >= 0 && result.score <= assessment.maximumMarks && assessment.maximumMarks > 0) {
        const score = result.score / assessment.maximumMarks * 100
        normalized.push(score)
        if (student) {
          const key = classroomKey(student.grade, student.className)
          assessmentScoresByClass.set(key, [...(assessmentScoresByClass.get(key) || []), score])
        }
      }
    }
    const perStudentScores = new Map<string, number[]>()
    for (const attempt of scores) {
      const key = attempt.studentId.toString()
      perStudentScores.set(key, [...(perStudentScores.get(key) || []), attempt.score])
    }
    const requiringPractice = [...perStudentScores].filter(([, values]) => values.length >= 2 && values.reduce((a, b) => a + b, 0) / values.length < 70).length
    let submitted = 0
    let eligibleAssignments = 0
    const assignmentsByClass = new Map<string, { eligible: number; submitted: number }>()
    for (const assignment of assignments) for (const id of assignment.eligibleStudentIds) {
      const student = studentById.get(id.toString())
      if (student) {
        eligibleAssignments++
        const key = classroomKey(student.grade, student.className)
        const counts = assignmentsByClass.get(key) || { eligible: 0, submitted: 0 }
        counts.eligible++
        const submission = assignment.submissions.find((item) => item.studentId.equals(id))
        if (submission && ['submitted', 'reviewed'].includes(submission.status)) {
          submitted++
          counts.submitted++
        }
        assignmentsByClass.set(key, counts)
      }
    }
    const groupedClassrooms = new Map<string, { grade: number; className: string; studentCount: number; studentIds: Set<string>; attempts: number[]; completedLevels: number }>()
    for (const student of students) {
      const key = classroomKey(student.grade, student.className)
      const group = groupedClassrooms.get(key) || { grade: student.grade, className: student.className || 'Unassigned', studentCount: 0, studentIds: new Set<string>(), attempts: [], completedLevels: 0 }
      group.studentCount++
      group.studentIds.add(student._id.toString())
      groupedClassrooms.set(key, group)
    }
    for (const row of progress) {
      const student = studentById.get(row.studentId.toString())
      if (!student) continue
      const group = groupedClassrooms.get(classroomKey(student.grade, student.className))
      if (group) group.completedLevels += (row as any).levels?.filter((level: any) => level.status === 'completed').length || 0
    }
    for (const attempt of scores) {
      const student = studentById.get(attempt.studentId.toString())
      if (student) groupedClassrooms.get(classroomKey(student.grade, student.className))?.attempts.push(attempt.score)
    }
    const classroomComparisons = [...groupedClassrooms.entries()].map(([key, group]) => {
      const classScores = group.attempts
      const classAssessments = assessmentScoresByClass.get(key) || []
      const assignmentCounts = assignmentsByClass.get(key) || { eligible: 0, submitted: 0 }
      return {
        grade: group.grade, className: group.className, students: group.studentCount,
        recordedActivities: classScores.length,
        completedLevels: group.completedLevels,
        averageAccuracy: classScores.length ? Math.round(classScores.reduce((a, b) => a + b, 0) / classScores.length * 10) / 10 : null,
        assessmentPerformance: classAssessments.length ? Math.round(classAssessments.reduce((a, b) => a + b, 0) / classAssessments.length * 10) / 10 : null,
        assignmentSubmissionRate: assignmentCounts.eligible ? Math.round(assignmentCounts.submitted / assignmentCounts.eligible * 100) : null,
      }
    })
    const trends = trendBuckets(scores.filter((attempt) => typeof attempt.createdAt !== 'undefined') as Array<{ createdAt: Date; score: number }>)
    const difficultyGroups = new Map<string, { students: Set<string>; occurrences: number }>()
    for (const mistake of mistakes) {
      const group = difficultyGroups.get(mistake.skill) || { students: new Set<string>(), occurrences: 0 }
      group.students.add(mistake.studentId.toString())
      group.occurrences += mistake.attemptCount
      difficultyGroups.set(mistake.skill, group)
    }
    return {
      evidenceAvailable: Boolean(attempts.length || completedLevels || normalized.length || eligibleAssignments || mistakes.length),
      summary: {
        students: students.length, recordedLearners: learnerIds.size, recordedActivities: attempts.length,
        completedLevels, averageAccuracy,
        assessmentPerformance: normalized.length ? Math.round(normalized.reduce((a, b) => a + b, 0) / normalized.length * 10) / 10 : null,
        learningTimeMinutes, requiringPractice,
        assignmentSubmissionRate: eligibleAssignments ? Math.round(submitted / eligibleAssignments * 100) : null,
      },
      students: students.map((student) => ({
        id: student._id.toString(), name: student.fullName, grade: student.grade, className: student.className || null,
        recordedActivity: learnerIds.has(student._id.toString()),
      })),
      trends,
      classrooms: classroomComparisons,
      commonDifficulties: [...difficultyGroups.entries()]
        .map(([skill, value]) => ({ skill, students: value.students.size, occurrences: value.occurrences }))
        .sort((a, b) => b.occurrences - a.occurrences)
        .slice(0, 10),
      mistakes: mistakes.slice(0, 25).map((mistake) => ({ studentId: mistake.studentId.toString(), skill: mistake.skill, occurrences: mistake.attemptCount })),
      evidenceDefinitions: {
        recordedActivities: 'Generic ActivityAttempt records only.',
        specializedAttempts: 'KGAlphabetAttempt, KGLevel2Attempt, and KGContinuationAttempt are excluded because they use non-comparable outcome schemas. No separate Class 1 attempt model was found; Class 1 activity uses generic ActivityAttempt records.',
        completedLevels: 'Generic curriculum Progress records; KG-specific completion progress is excluded.',
        trends: 'Weekly and monthly buckets use UTC dates and generic ActivityAttempt records only.',
      },
    }
  },

  async studentInsight(auth: Auth, id: string, query: Record<string, unknown>) {
    if (!Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid identifier')
    const students = await authorizedStudents(auth)
    const student = students.find((item) => item._id.equals(id))
    if (!student) throw ApiError.forbidden('Student is outside your authorized classrooms')
    const date = dateRange(query)
    const [attempts, progress, assignments, assessments, mistakes, interventions] = await Promise.all([
      ActivityAttempt.find({ studentId: student._id, ...(Object.keys(date).length ? { createdAt: date } : {}) }).sort({ submittedAt: -1 }).limit(50).lean(),
      Progress.findOne({ studentId: student._id }).lean(),
      Assignment.find({ schoolId: oid(auth.schoolId), teacherId: oid(auth.id), eligibleStudentIds: student._id, ...(Object.keys(date).length ? { assignedAt: date } : {}) }).lean(),
      Assessment.find({ schoolId: oid(auth.schoolId), teacherId: oid(auth.id), eligibleStudentIds: student._id, ...(Object.keys(date).length ? { scheduledAt: date } : {}) }).lean(),
      MistakeRecord.find({ studentId: student._id, resolved: false }).lean(),
      AcademicIntervention.find({ schoolId: oid(auth.schoolId), studentId: student._id }).sort({ reviewAt: 1 }).lean(),
    ])
    const scores = attempts.map((attempt) => attempt.score)
    return {
      student: { id: student._id.toString(), name: student.fullName, grade: student.grade, className: student.className || null },
      curriculumProgress: progress || null,
      recordedActivities: attempts.length,
      averageAccuracy: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length * 10) / 10 : null,
      recentAttempts: attempts.slice(0, 20).map((attempt) => ({ id: attempt._id.toString(), score: attempt.score, correct: attempt.correct, submittedAt: attempt.submittedAt })),
      assignments: assignments.map((assignment) => {
        const submission = assignment.submissions.find((item) => item.studentId.equals(student._id))
        return { id: assignment._id.toString(), title: assignment.title, status: submission?.status || 'pending', score: submission?.score ?? null, dueAt: assignment.dueAt, feedback: submission?.feedback ?? null }
      }),
      assessments: assessments.map((assessment) => {
        const result = assessment.results.find((item) => item.studentId.equals(student._id))
        return { id: assessment._id.toString(), title: assessment.title, status: result?.status || 'not_attempted', score: result?.score ?? null, maximumMarks: assessment.maximumMarks, feedback: result?.feedback ?? null, releasedAt: result?.releasedAt ?? null }
      }),
      mistakes: mistakes.map((mistake) => ({ skill: mistake.skill, occurrences: mistake.attemptCount, lastOccurredAt: mistake.lastOccurredAt })),
      interventions,
      recommendations: mistakes.slice(0, 5).map((mistake) => `Review the recorded ${mistake.skill} skill with an approved curriculum revision activity.`),
      evidenceDefinitions: {
        recordedActivities: 'Generic ActivityAttempt records only. KGAlphabetAttempt, KGLevel2Attempt, and KGContinuationAttempt are excluded; no separate Class 1 attempt model was found.',
        averageAccuracy: 'Arithmetic mean of recorded attempt scores; unavailable when no attempts exist.',
      },
    }
  },

  async exportAssignments(auth: Auth, query: Record<string, unknown>) {
    validateListFilters(query, ['draft', 'scheduled', 'published', 'closed', 'archived'])
    const students = await authorizedStudents(auth)
    const ids = students.map((student) => student._id)
    const filter: Record<string, unknown> = {
      schoolId: oid(auth.schoolId), teacherId: oid(auth.id), eligibleStudentIds: { $in: ids },
    }
    if (query.status) filter.status = query.status
    if (query.grade !== undefined) filter.grade = Number(query.grade)
    if (query.className) filter.className = String(query.className)
    if (query.search) filter.title = { $regex: String(query.search).slice(0, 200).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' }
    const date = dateRange(query)
    if (Object.keys(date).length) filter.assignedAt = date
    const assignments = await Assignment.find(filter).sort({ assignedAt: -1 }).limit(501).lean()
    if (assignments.length > 500) throw ApiError.badRequest('Narrow the filters to export at most 500 assignments')
    const studentNames = new Map(students.map((student) => [student._id.toString(), student.fullName]))
    const rows: unknown[][] = []
    for (const assignment of assignments) {
      for (const studentId of assignment.eligibleStudentIds) {
        const name = studentNames.get(studentId.toString())
        if (!name) continue
        const submission = assignment.submissions.find((item) => item.studentId.equals(studentId))
        rows.push([
          assignment.title, assignment.grade, assignment.className || '', name,
          submission?.status || 'pending', submission?.submittedAt || '',
          submission?.status === 'reviewed' ? submission.score ?? '' : '', assignment.maxMarks ?? '',
        ])
      }
    }
    if (rows.length > 5000) throw ApiError.badRequest('Narrow the filters to export at most 5000 recipient records')
    return csvDocument(
      ['Assignment', 'Grade', 'Classroom', 'Student', 'Submission status', 'Submitted at', 'Mark', 'Maximum marks'],
      rows,
    )
  },

  async exportAssessmentResults(auth: Auth, query: Record<string, unknown>) {
    validateListFilters(query, ['draft', 'scheduled', 'published', 'completed', 'archived'])
    const students = await authorizedStudents(auth)
    const ids = students.map((student) => student._id)
    const filter: Record<string, unknown> = {
      schoolId: oid(auth.schoolId), teacherId: oid(auth.id), eligibleStudentIds: { $in: ids },
    }
    if (query.status) filter.status = query.status
    if (query.grade !== undefined) filter.grade = Number(query.grade)
    if (query.className) filter.className = String(query.className)
    if (query.search) filter.title = { $regex: String(query.search).slice(0, 200).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' }
    const date = dateRange(query)
    if (Object.keys(date).length) filter.scheduledAt = date
    const assessments = await Assessment.find(filter).sort({ scheduledAt: -1 }).limit(501).lean()
    if (assessments.length > 500) throw ApiError.badRequest('Narrow the filters to export at most 500 assessments')
    const studentNames = new Map(students.map((student) => [student._id.toString(), student.fullName]))
    const rows: unknown[][] = []
    for (const assessment of assessments) {
      for (const studentId of assessment.eligibleStudentIds) {
        const name = studentNames.get(studentId.toString())
        if (!name) continue
        const result = assessment.results.find((item) => item.studentId.equals(studentId))
        const graded = result?.status === 'graded' && typeof result.score === 'number'
        rows.push([
          assessment.title, assessment.topic, assessment.grade, assessment.className || '',
          name, result?.status || 'not_attempted', graded ? result.score : '',
          graded ? assessment.maximumMarks : '',
          graded && assessment.maximumMarks > 0 ? Math.round((result.score! / assessment.maximumMarks) * 1000) / 10 : '',
          result?.releasedAt ? 'Yes' : 'No',
        ])
      }
    }
    if (rows.length > 5000) throw ApiError.badRequest('Narrow the filters to export at most 5000 result records')
    return csvDocument(
      ['Assessment', 'Topic', 'Grade', 'Classroom', 'Student', 'Status', 'Mark', 'Maximum marks', 'Score (%)', 'Released'],
      rows,
    )
  },

  async exportClassroomLearning(auth: Auth, query: Record<string, unknown>) {
    validateListFilters(query, [])
    const filter = await authorizedStudentFilter(auth)
    if (query.className) (filter as any).className = String(query.className)
    if (query.grade !== undefined) (filter as any).grade = Number(query.grade)
    const students = await Student.find({ ...filter, status: 'active' }).select('_id grade className').lean()
    const ids = students.map((student) => student._id)
    const date = dateRange(query)
    const [attempts, progress, assignments, assessments] = await Promise.all([
      ActivityAttempt.find({ studentId: { $in: ids }, ...(Object.keys(date).length ? { createdAt: date } : {}) })
        .select('studentId score').limit(10001).lean(),
      Progress.find({ studentId: { $in: ids } }).select('studentId levels.status').lean(),
      Assignment.find({ schoolId: oid(auth.schoolId), teacherId: oid(auth.id), eligibleStudentIds: { $in: ids }, status: { $in: ['published', 'closed'] } })
        .where(Object.keys(date).length ? { assignedAt: date } : {})
        .select('grade className eligibleStudentIds submissions').limit(5001).lean(),
      Assessment.find({ schoolId: oid(auth.schoolId), teacherId: oid(auth.id), eligibleStudentIds: { $in: ids } })
        .where(Object.keys(date).length ? { scheduledAt: date } : {})
        .select('grade className eligibleStudentIds results maximumMarks').limit(5001).lean(),
    ])
    if (attempts.length > 10000 || assignments.length > 5000 || assessments.length > 5000) {
      throw ApiError.badRequest('Narrow the classroom filters to keep the export within 10000 evidence records')
    }
    const groups = new Map<string, { grade: number; className: string; studentIds: Set<string>; scores: number[]; activities: number; completedLevels: number; eligibleAssignments: number; submittedAssignments: number; assessmentScores: number[] }>()
    for (const student of students) {
      const className = student.className || 'Unassigned'
      const key = `${student.grade}:${className}`
      if (!groups.has(key)) groups.set(key, {
        grade: student.grade, className, studentIds: new Set(), scores: [], activities: 0,
        completedLevels: 0, eligibleAssignments: 0, submittedAssignments: 0, assessmentScores: [],
      })
      groups.get(key)!.studentIds.add(student._id.toString())
    }
    for (const attempt of attempts) {
      const student = students.find((item) => item._id.equals(attempt.studentId))
      if (!student) continue
      const group = groups.get(`${student.grade}:${student.className || 'Unassigned'}`)!
      group.activities++
      if (typeof attempt.score === 'number') group.scores.push(attempt.score)
    }
    for (const item of progress) {
      const student = students.find((value) => value._id.equals(item.studentId))
      if (!student) continue
      const group = groups.get(`${student.grade}:${student.className || 'Unassigned'}`)!
      group.completedLevels += (item as any).levels?.filter((level: any) => level.status === 'completed').length || 0
    }
    for (const assignment of assignments) {
      for (const studentId of assignment.eligibleStudentIds) {
        const student = students.find((item) => item._id.equals(studentId))
        if (!student) continue
        const group = groups.get(`${student.grade}:${student.className || 'Unassigned'}`)!
        group.eligibleAssignments++
        const submission = assignment.submissions.find((item) => item.studentId.equals(studentId))
        if (submission && ['submitted', 'reviewed'].includes(submission.status)) group.submittedAssignments++
      }
    }
    for (const assessment of assessments) {
      for (const result of assessment.results) {
        const student = students.find((item) => item._id.equals(result.studentId))
        if (student && result.status === 'graded' && typeof result.score === 'number' && Number.isFinite(result.score) && result.score >= 0 && result.score <= assessment.maximumMarks && assessment.maximumMarks > 0) {
          groups.get(`${student.grade}:${student.className || 'Unassigned'}`)!.assessmentScores.push(result.score / assessment.maximumMarks * 100)
        }
      }
    }
    const rows = [...groups.values()].map((group) => [
      group.grade, group.className, group.studentIds.size, group.activities,
      group.scores.length ? Math.round(group.scores.reduce((a, b) => a + b, 0) / group.scores.length * 10) / 10 : '',
      group.completedLevels, group.eligibleAssignments,
      group.eligibleAssignments ? Math.round(group.submittedAssignments / group.eligibleAssignments * 1000) / 10 : '',
      group.assessmentScores.length ? Math.round(group.assessmentScores.reduce((a, b) => a + b, 0) / group.assessmentScores.length * 10) / 10 : '',
      'Generic ActivityAttempt only; specialized KG attempts excluded',
    ])
    return csvDocument(
      ['Grade', 'Classroom', 'Students', 'Recorded activity attempts', 'Average activity score (%)', 'Completed curriculum levels', 'Eligible assignment records', 'Assignment submission rate (%)', 'Normalized assessment average (%)', 'Evidence scope'],
      rows,
    )
  },

  async exportStudentLearning(auth: Auth, id: string, query: Record<string, unknown>) {
    if (!Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid identifier')
    const students = await authorizedStudents(auth)
    const student = students.find((item) => item._id.equals(id))
    if (!student) throw ApiError.forbidden('Student is outside your authorized classrooms')
    const date = dateRange(query)
    const [attempts, progress, assignments, assessments] = await Promise.all([
      ActivityAttempt.find({ studentId: student._id, ...(Object.keys(date).length ? { createdAt: date } : {}) }).select('score').limit(10001).lean(),
      Progress.findOne({ studentId: student._id }).select('levels.status').lean(),
      Assignment.find({ schoolId: oid(auth.schoolId), teacherId: oid(auth.id), eligibleStudentIds: student._id, ...(Object.keys(date).length ? { assignedAt: date } : {}) }).select('submissions').limit(5001).lean(),
      Assessment.find({ schoolId: oid(auth.schoolId), teacherId: oid(auth.id), eligibleStudentIds: student._id, ...(Object.keys(date).length ? { scheduledAt: date } : {}) }).select('results maximumMarks').limit(5001).lean(),
    ])
    if (attempts.length > 10000 || assignments.length > 5000 || assessments.length > 5000) {
      throw ApiError.badRequest('Learning evidence exceeds the export limit; narrow the date range')
    }
    const scores = attempts.flatMap((attempt) => typeof attempt.score === 'number' ? [attempt.score] : [])
    const submissionCount = assignments.filter((assignment) => {
      const submission = assignment.submissions.find((item) => item.studentId.equals(student._id))
      return submission && ['submitted', 'reviewed'].includes(submission.status)
    }).length
    const assessmentScores = assessments.flatMap((assessment) => {
      const result = assessment.results.find((item) => item.studentId.equals(student._id))
      return result?.status === 'graded' && typeof result.score === 'number' && Number.isFinite(result.score) && result.score >= 0 && result.score <= assessment.maximumMarks && assessment.maximumMarks > 0
        ? [result.score / assessment.maximumMarks * 100]
        : []
    })
    const completedLevels = (progress as any)?.levels?.filter((level: any) => level.status === 'completed').length || 0
    return csvDocument(
      ['Student', 'Grade', 'Classroom', 'Generic activity attempts', 'Average activity score (%)', 'Completed curriculum levels', 'Assignments submitted', 'Assignments eligible', 'Normalized assessment average (%)', 'Evidence scope'],
      [[
        student.fullName, student.grade, student.className || '', attempts.length,
        scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length * 10) / 10 : '',
        completedLevels, submissionCount, assignments.length,
        assessmentScores.length ? Math.round(assessmentScores.reduce((a, b) => a + b, 0) / assessmentScores.length * 10) / 10 : '',
        'Generic ActivityAttempt only; specialized KG attempts excluded',
      ]],
    )
  },

  async interventions(auth: Auth, query: Record<string, unknown>) {
    const students = await authorizedStudents(auth)
    const ids = students.map((student) => student._id)
    const filter: Record<string, unknown> = { schoolId: oid(auth.schoolId), studentId: { $in: ids } }
    if (query.status) filter.status = query.status
    const { page, limit, skip } = paginate(query)
    const [rows, total] = await Promise.all([
      AcademicIntervention.find(filter).sort({ reviewAt: 1 }).skip(skip).limit(limit).lean(),
      AcademicIntervention.countDocuments(filter),
    ])
    return {
      rows: rows.map((row) => ({ ...row, canManage: String(row.teacherId) === auth.id })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    }
  },

  async createIntervention(auth: Auth, body: Record<string, any>) {
    const students = await authorizedStudents(auth)
    if (!body.studentId || !Types.ObjectId.isValid(body.studentId)) throw ApiError.badRequest('Invalid student identifier')
    const student = students.find((item) => item._id.equals(body.studentId))
    if (!student) throw ApiError.forbidden('Student is outside your authorized classrooms')
    const reviewAt = new Date(body.reviewAt)
    if (!Number.isFinite(reviewAt.getTime())) throw ApiError.badRequest('Invalid review date')
    if (body.status !== undefined && !['open', 'monitoring', 'completed', 'cancelled'].includes(body.status)) {
      throw ApiError.badRequest('Invalid intervention status')
    }
    const row = await AcademicIntervention.create({
      schoolId: oid(auth.schoolId), createdBy: oid(auth.id), teacherId: oid(auth.id),
      studentId: student._id, grade: student.grade, className: student.className,
      concern: body.concern, recommendedPractice: body.recommendedPractice, reviewAt,
      status: body.status || 'open', notes: body.notes,
    })
    return row
  },

  async updateIntervention(auth: Auth, id: string, body: Record<string, any>) {
    if (!Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid intervention identifier')
    const students = await authorizedStudents(auth)
    const row = await AcademicIntervention.findOne({
      _id: oid(id), schoolId: oid(auth.schoolId), teacherId: oid(auth.id),
      studentId: { $in: students.map((student) => student._id) },
    })
    if (!row) throw ApiError.notFound('Intervention not found')
    if (body.status !== undefined) {
      if (!['open', 'monitoring', 'completed', 'cancelled'].includes(body.status)) throw ApiError.badRequest('Invalid intervention status')
      row.status = body.status
    }
    if (body.notes !== undefined) {
      if (typeof body.notes !== 'string' || body.notes.length > 5000) throw ApiError.badRequest('Notes must be 5000 characters or fewer')
      row.notes = body.notes
    }
    if (body.reviewAt !== undefined) {
      const reviewAt = new Date(body.reviewAt)
      if (!Number.isFinite(reviewAt.getTime())) throw ApiError.badRequest('Invalid review date')
      row.reviewAt = reviewAt
    }
    await row.save()
    return row
  },
}
