import { Types } from 'mongoose'
import { Assignment } from '../models/Assignment'
import { Assessment } from '../models/Assessment'
import { Student } from '../models/Student'
import { Teacher } from '../models/Teacher'
import { ApiError } from '../utils/ApiError'

type SchoolAuth = { schoolId: string; userId: string }

function oid(value: string) {
  if (!Types.ObjectId.isValid(value)) throw ApiError.badRequest('Invalid identifier')
  return new Types.ObjectId(value)
}

async function scopedStudents(schoolId: string, studentIds: string[]) {
  const valid = await Student.find({ _id: { $in: studentIds.map(oid) }, schoolId: oid(schoolId), status: 'active' }).select('_id').lean()
  return valid.map((student) => student._id)
}

export const EvaluationService = {
  async overview(auth: SchoolAuth) {
    const schoolId = oid(auth.schoolId)
    const [assignments, assessments] = await Promise.all([
      Assignment.find({ schoolId }).select('status dueAt eligibleStudentIds submissions').lean(),
      Assessment.find({ schoolId }).select('status eligibleStudentIds results scheduledAt maximumMarks').lean(),
    ])
    let pending = 0
    let overdue = 0
    const now = new Date()
    for (const assignment of assignments) {
      for (const studentId of assignment.eligibleStudentIds) {
        const submission = assignment.submissions.find((item) => item.studentId.equals(studentId))
        if (!submission || submission.status === 'pending') {
          pending += 1
          if (assignment.dueAt < now && assignment.status !== 'draft') overdue += 1
        }
      }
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
    return {
      totalAssignments: assignments.length,
      activeAssignments: assignments.filter((item) => item.status === 'published').length,
      pendingSubmissions: pending,
      overdueSubmissions: overdue,
      upcomingAssessments: assessments.filter((item) => item.status === 'scheduled' || (item.status === 'published' && item.scheduledAt >= now)).length,
      completedAssessments: assessments.filter((item) => item.status === 'completed').length,
      averageAssessmentPerformance: grades.length ? Math.round(grades.reduce((sum, score) => sum + score, 0) / grades.length * 10) / 10 : null,
      definitions: {
        pendingSubmissions: 'Eligible recipients without a submitted or reviewed assignment submission.',
        overdueSubmissions: 'Pending or submitted? No: pending recipients whose published assignment deadline has passed.',
        averageAssessmentPerformance: 'Mean percentage of valid graded scores normalized by each assessment maximum; null when no valid scores exist.',
      },
    }
  },

  async listAssignments(auth: SchoolAuth, query: Record<string, unknown>) {
    const filter: Record<string, unknown> = { schoolId: oid(auth.schoolId) }
    if (query.grade !== undefined) filter.grade = query.grade
    if (query.className) filter.className = query.className
    if (query.teacherId) filter.teacherId = oid(String(query.teacherId))
    if (query.status) filter.status = query.status
    if (query.search) filter.title = { $regex: String(query.search).slice(0, 200).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' }
    if (query.from || query.to) {
      filter.assignedAt = {}
      if (query.from) (filter.assignedAt as Record<string, unknown>).$gte = new Date(String(query.from))
      if (query.to) (filter.assignedAt as Record<string, unknown>).$lte = new Date(String(query.to))
    }
    const page = Number(query.page || 1)
    const limit = Number(query.limit || 25)
    const [rows, total] = await Promise.all([
      Assignment.find(filter).sort({ assignedAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Assignment.countDocuments(filter),
    ])
    const teacherIds = [...new Set(rows.map((row) => row.teacherId))]
    const teachers = await Teacher.find({ _id: { $in: teacherIds }, schoolId: oid(auth.schoolId) }).select('name').lean()
    const names = new Map(teachers.map((teacher) => [String(teacher._id), teacher.name]))
    return {
      rows: rows.map((row) => {
        const submitted = row.submissions.filter((item) => item.status === 'submitted' || item.status === 'reviewed').length
        const overdue = row.status !== 'draft' && row.dueAt < new Date()
          ? row.submissions.filter((item) => item.status === 'pending').length
          : 0
        return {
          id: row._id.toString(),
          title: row.title,
          grade: row.grade,
          className: row.className || null,
          teacherName: names.get(String(row.teacherId)) || null,
          assignedAt: row.assignedAt,
          dueAt: row.dueAt,
          eligibleCount: row.eligibleStudentIds.length,
          submittedCount: submitted,
          pendingCount: Math.max(0, row.eligibleStudentIds.length - submitted - overdue),
          overdueCount: overdue,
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
    const filter: Record<string, unknown> = { schoolId: oid(auth.schoolId) }
    if (query.grade !== undefined) filter.grade = query.grade
    if (query.className) filter.className = query.className
    if (query.teacherId) filter.teacherId = oid(String(query.teacherId))
    if (query.status) filter.status = query.status
    if (query.search) filter.title = { $regex: String(query.search).slice(0, 200).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' }
    const page = Number(query.page || 1)
    const limit = Number(query.limit || 25)
    const [rows, total] = await Promise.all([
      Assessment.find(filter).sort({ scheduledAt: 1 }).skip((page - 1) * limit).limit(limit).lean(),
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
      })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    }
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
