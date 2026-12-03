import { Request, Response } from 'express'
import { catchAsync } from '../utils/catchAsync'
import { ok } from '../utils/ApiResponse'
import { ApiError } from '../utils/ApiError'
import { EvaluationService } from '../services/evaluation.service'
import { LearningIntelligenceService } from '../services/learning-intelligence.service'
import { AnnouncementService } from '../services/announcement.service'
import { Announcement } from '../models/Announcement'
import { Types } from 'mongoose'
import { Student } from '../models/Student'
import { Teacher } from '../models/Teacher'

function schoolAdmin(req: Request) {
  if (!req.auth || req.auth.role !== 'SCHOOL_ADMIN') throw ApiError.forbidden('School administrator required')
  return { schoolId: req.auth.schoolId, userId: req.auth.id }
}

export const EvaluationController = {
  options: catchAsync(async (req: Request, res: Response) => {
    const auth = schoolAdmin(req)
    const schoolId = new Types.ObjectId(auth.schoolId)
    const [students, teachers] = await Promise.all([
      Student.find({ schoolId, status: 'active' }).select('grade className').lean(),
      Teacher.find({ schoolId, status: 'active' }).select('_id name').lean(),
    ])
    const grades = [...new Set(students.map((student) => student.grade))].sort((a, b) => a - b)
    const classrooms = [...new Set(students.map((student) => student.className).filter((value): value is string => Boolean(value)))].sort()
    ok(res, {
      grades: grades.map((grade) => ({ value: String(grade), label: grade === 0 ? 'KG' : `Grade ${grade}` })),
      classrooms: classrooms.map((className) => ({ value: className, label: className })),
      teachers: teachers.map((teacher) => ({ value: teacher._id.toString(), label: teacher.name })),
    })
  }),
  overview: catchAsync(async (req: Request, res: Response) => {
    ok(res, await EvaluationService.overview(schoolAdmin(req), req.query as Record<string, unknown>))
  }),
  assignments: catchAsync(async (req: Request, res: Response) => {
    ok(res, await EvaluationService.listAssignments(schoolAdmin(req), req.query as Record<string, unknown>))
  }),
  assignmentDetail: catchAsync(async (req: Request, res: Response) => {
    const auth = schoolAdmin(req)
    if (!Types.ObjectId.isValid(req.params.id)) throw ApiError.badRequest('Invalid identifier')
    ok(res, await EvaluationService.assignmentDetail(auth, req.params.id))
  }),
  createAssignment: catchAsync(async (req: Request, res: Response) => {
    ok(res, await EvaluationService.createAssignment(schoolAdmin(req), req.body), 201)
  }),
  assessments: catchAsync(async (req: Request, res: Response) => {
    ok(res, await EvaluationService.listAssessments(schoolAdmin(req), req.query as Record<string, unknown>))
  }),
  assessmentDetail: catchAsync(async (req: Request, res: Response) => {
    const auth = schoolAdmin(req)
    if (!Types.ObjectId.isValid(req.params.id)) throw ApiError.badRequest('Invalid identifier')
    ok(res, await EvaluationService.assessmentDetail(auth, req.params.id))
  }),
  createAssessment: catchAsync(async (req: Request, res: Response) => {
    ok(res, await EvaluationService.createAssessment(schoolAdmin(req), req.body), 201)
  }),
  export: catchAsync(async (req: Request, res: Response) => {
    const auth = schoolAdmin(req)
    const kind = req.path.startsWith('/assignments/') ? 'assignments' : 'assessments'
    const csv = await EvaluationService.exportCsv(auth, { ...req.query, kind })
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename="school-${kind}.csv"`)
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.status(200).send(csv)
  }),
}

export const LearningIntelligenceController = {
  overview: catchAsync(async (req: Request, res: Response) => {
    const auth = schoolAdmin(req)
    ok(res, await LearningIntelligenceService.overview(auth.schoolId, req.query as Record<string, unknown>))
  }),
  skills: catchAsync(async (req: Request, res: Response) => {
    ok(res, await LearningIntelligenceService.skills(schoolAdmin(req).schoolId, req.query as Record<string, unknown>))
  }),
  difficulties: catchAsync(async (req: Request, res: Response) => {
    ok(res, await LearningIntelligenceService.difficulties(schoolAdmin(req).schoolId, req.query as Record<string, unknown>))
  }),
  interventions: catchAsync(async (req: Request, res: Response) => {
    ok(res, await LearningIntelligenceService.interventions(schoolAdmin(req).schoolId, req.query as Record<string, unknown>))
  }),
  createIntervention: catchAsync(async (req: Request, res: Response) => {
    const auth = schoolAdmin(req)
    ok(res, await LearningIntelligenceService.createIntervention(auth.schoolId, auth.userId, req.body), 201)
  }),
  trends: catchAsync(async (req: Request, res: Response) => {
    const auth = schoolAdmin(req)
    ok(res, await LearningIntelligenceService.trends(auth.schoolId, req.query as Record<string, unknown>))
  }),
}

export const AnnouncementController = {
  options: catchAsync(async (req: Request, res: Response) => {
    ok(res, await AnnouncementService.teacherOptions(schoolAdmin(req).schoolId))
  }),
  summary: catchAsync(async (req: Request, res: Response) => {
    ok(res, await AnnouncementService.summary(schoolAdmin(req).schoolId))
  }),
  list: catchAsync(async (req: Request, res: Response) => {
    ok(res, await AnnouncementService.list(schoolAdmin(req).schoolId, req.query as Record<string, unknown>))
  }),
  detail: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || req.auth.role !== 'SCHOOL_ADMIN') throw ApiError.forbidden('School administrator required')
    const row = await Announcement.findOne({ _id: req.params.id, schoolId: req.auth.schoolId }).lean()
    if (!row) throw ApiError.notFound('Announcement not found')
    ok(res, row)
  }),
  create: catchAsync(async (req: Request, res: Response) => {
    const auth = schoolAdmin(req)
    ok(res, await AnnouncementService.create(auth.schoolId, auth.userId, req.body), 201)
  }),
  update: catchAsync(async (req: Request, res: Response) => {
    const auth = schoolAdmin(req)
    ok(res, await AnnouncementService.update(auth.schoolId, auth.userId, req.params.id, req.body))
  }),
  transition: catchAsync(async (req: Request, res: Response) => {
    const auth = schoolAdmin(req)
    const action = req.body.action as 'publish' | 'schedule' | 'archive' | 'cancel'
    if (!['publish', 'schedule', 'archive', 'cancel'].includes(action)) throw ApiError.badRequest('Invalid transition')
    ok(res, await AnnouncementService.transition(auth.schoolId, req.params.id, action))
  }),
  deleteDraft: catchAsync(async (req: Request, res: Response) => {
    const auth = schoolAdmin(req)
    const row = await Announcement.findOne({ _id: req.params.id, schoolId: auth.schoolId })
    if (!row) throw ApiError.notFound('Announcement not found')
    if (row.status !== 'draft') throw ApiError.badRequest('Only draft announcements can be deleted')
    await row.deleteOne()
    ok(res, { deleted: true })
  }),
  teacherList: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || req.auth.role !== 'TEACHER') throw ApiError.forbidden('Teacher required')
    ok(res, await AnnouncementService.eligibleForTeacher(req.auth.schoolId, req.auth.id))
  }),
  acknowledge: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || req.auth.role !== 'TEACHER') throw ApiError.forbidden('Teacher required')
    if (!Types.ObjectId.isValid(req.params.id)) throw ApiError.badRequest('Invalid identifier')
    ok(res, await AnnouncementService.acknowledge(req.auth.schoolId, req.auth.id, req.params.id))
  }),
}
