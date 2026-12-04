import { Request, Response } from 'express'
import { catchAsync } from '../utils/catchAsync'
import { ok } from '../utils/ApiResponse'
import { ApiError } from '../utils/ApiError'
import { TeacherPlanningService } from '../services/teacher-planning.service'
import { teachingCalendarQuerySchema, teachingPlanListQuerySchema } from '../schemas/teacher-portal.schema'

function identity(req: Request) {
  if (!req.auth) throw ApiError.unauthorized()
  return { schoolId: req.auth.schoolId, teacherId: req.auth.id }
}

export const TeacherPlanningController = {
  calendar: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, teacherId } = identity(req)
    const query = teachingCalendarQuerySchema.shape.query.parse(req.query)
    ok(res, await TeacherPlanningService.calendar(schoolId, teacherId, query))
  }),

  listPlans: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, teacherId } = identity(req)
    const query = teachingPlanListQuerySchema.shape.query.parse(req.query)
    ok(res, await TeacherPlanningService.listPlans(schoolId, teacherId, query))
  }),

  createPlan: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, teacherId } = identity(req)
    ok(res, await TeacherPlanningService.createPlan(schoolId, teacherId, req.body), 201)
  }),

  updatePlan: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, teacherId } = identity(req)
    ok(res, await TeacherPlanningService.updatePlan(schoolId, teacherId, req.params.id, req.body))
  }),

  deleteDraft: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, teacherId } = identity(req)
    ok(res, await TeacherPlanningService.deleteDraft(schoolId, teacherId, req.params.id))
  }),
}
