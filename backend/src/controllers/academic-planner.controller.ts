import type { Request, Response } from 'express'
import { AcademicPlannerService } from '../services/academic-planner.service'
import { ok } from '../utils/ApiResponse'
import { ApiError } from '../utils/ApiError'
import { catchAsync } from '../utils/catchAsync'
import type { AcademicEventCategory, AcademicEventStatus } from '../models/AcademicEvent'

function identity(req: Request) {
  if (!req.auth || req.auth.role !== 'SCHOOL_ADMIN') throw ApiError.forbidden('School administrator required')
  return { schoolId: req.auth.schoolId, actorId: req.auth.id }
}

export const AcademicPlannerController = {
  exportEvents: catchAsync(async (req: Request, res: Response) => {
    const { schoolId } = identity(req)
    const csv = await AcademicPlannerService.exportEventsCsv(schoolId, req.query as {
      from?: string; to?: string; category?: AcademicEventCategory
      status?: AcademicEventStatus; periodId?: string
    })
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', 'attachment; filename="talkora-academic-schedule.csv"')
    res.send(`\uFEFF${csv}`)
  }),
  listPeriods: catchAsync(async (req: Request, res: Response) => {
    const { schoolId } = identity(req)
    res.setHeader('Cache-Control', 'private, no-store')
    ok(res, await AcademicPlannerService.listPeriods(schoolId, req.query as {
      status?: 'active' | 'archived'; academicYear?: string
    }))
  }),
  createPeriod: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, actorId } = identity(req)
    ok(res, await AcademicPlannerService.createPeriod(schoolId, actorId, req.body), 201)
  }),
  updatePeriod: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, actorId } = identity(req)
    ok(res, await AcademicPlannerService.updatePeriod(schoolId, actorId, req.params.id, req.body))
  }),
  listEvents: catchAsync(async (req: Request, res: Response) => {
    const { schoolId } = identity(req)
    res.setHeader('Cache-Control', 'private, no-store')
    ok(res, await AcademicPlannerService.listEvents(schoolId, req.query as {
      from?: string; to?: string; category?: 'academic' | 'assessment' | 'holiday' | 'meeting' | 'school'
      status?: 'scheduled' | 'completed' | 'cancelled' | 'archived'; periodId?: string
    }))
  }),
  createEvent: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, actorId } = identity(req)
    ok(res, await AcademicPlannerService.createEvent(schoolId, actorId, req.body), 201)
  }),
  updateEvent: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, actorId } = identity(req)
    ok(res, await AcademicPlannerService.updateEvent(schoolId, actorId, req.params.id, req.body))
  }),
  archiveEvent: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, actorId } = identity(req)
    ok(res, await AcademicPlannerService.archiveEvent(schoolId, actorId, req.params.id))
  }),
  listMilestones: catchAsync(async (req: Request, res: Response) => {
    const { schoolId } = identity(req)
    ok(res, await AcademicPlannerService.listMilestones(schoolId, req.query as {
      grade?: number; className?: string; periodId?: string
      status?: 'planned' | 'completed' | 'cancelled'; from?: string; to?: string
    }))
  }),
  createMilestone: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, actorId } = identity(req)
    ok(res, await AcademicPlannerService.createMilestone(schoolId, actorId, req.body), 201)
  }),
  updateMilestone: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, actorId } = identity(req)
    ok(res, await AcademicPlannerService.updateMilestone(schoolId, actorId, req.params.id, req.body))
  }),
  cancelMilestone: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, actorId } = identity(req)
    ok(res, await AcademicPlannerService.cancelMilestone(schoolId, actorId, req.params.id))
  }),
}
