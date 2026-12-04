import type { Request, Response } from 'express'
import { ClassroomAllocationService } from '../services/classroom-allocation.service'
import { ok } from '../utils/ApiResponse'
import { ApiError } from '../utils/ApiError'
import { catchAsync } from '../utils/catchAsync'

function identity(req: Request) {
  if (!req.auth || req.auth.role !== 'SCHOOL_ADMIN') throw ApiError.forbidden('School administrator required')
  return { schoolId: req.auth.schoolId, actorId: req.auth.id }
}

export const ClassroomAllocationController = {
  exportCsv: catchAsync(async (req: Request, res: Response) => {
    const { schoolId } = identity(req)
    const csv = await ClassroomAllocationService.exportCsv(schoolId)
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', 'attachment; filename="talkora-teacher-classroom-allocation.csv"')
    res.send(`\uFEFF${csv}`)
  }),
  overview: catchAsync(async (req: Request, res: Response) => {
    const { schoolId } = identity(req)
    res.setHeader('Cache-Control', 'private, no-store')
    ok(res, await ClassroomAllocationService.overview(schoolId))
  }),
  assign: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, actorId } = identity(req)
    ok(res, await ClassroomAllocationService.assign(schoolId, actorId, req.body))
  }),
  unassign: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, actorId } = identity(req)
    ok(res, await ClassroomAllocationService.unassign(schoolId, actorId, req.body))
  }),
}
