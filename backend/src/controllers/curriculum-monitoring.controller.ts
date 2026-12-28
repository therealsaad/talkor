import type { Request, Response } from 'express'
import { CurriculumMonitoringService } from '../services/curriculum-monitoring.service'
import { ok } from '../utils/ApiResponse'
import { ApiError } from '../utils/ApiError'
import { catchAsync } from '../utils/catchAsync'

function schoolId(req: Request) {
  if (!req.auth || req.auth.role !== 'SCHOOL_ADMIN') throw ApiError.forbidden('School administrator required')
  return req.auth.schoolId
}

export const CurriculumMonitoringController = {
  exportCsv: catchAsync(async (req: Request, res: Response) => {
    const schoolIdValue = schoolId(req)
    const query = req.query as unknown as { grade?: number; className?: string; periodId?: string }
    const csv = await CurriculumMonitoringService.exportCsv(schoolIdValue, query)
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', 'attachment; filename="talkora-curriculum-monitoring.csv"')
    res.send(`\uFEFF${csv}`)
  }),
  overview: catchAsync(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'private, no-store')
    ok(res, await CurriculumMonitoringService.overview(schoolId(req), req.query as {
      grade?: number; className?: string; periodId?: string
    }))
  }),
  gradeDetail: catchAsync(async (req: Request, res: Response) => {
    ok(res, await CurriculumMonitoringService.gradeDetail(
      schoolId(req),
      Number(req.params.grade),
      req.query.periodId as string | undefined,
    ))
  }),
  classroomReport: catchAsync(async (req: Request, res: Response) => {
    const query = req.query as unknown as { grade: number; className: string; periodId?: string }
    ok(res, await CurriculumMonitoringService.classroomReport(
      schoolId(req),
      query.grade,
      query.className,
      query.periodId,
    ))
  }),
  levelDetail: catchAsync(async (req: Request, res: Response) => {
    const query = req.query as { className?: string; periodId?: string }
    ok(res, await CurriculumMonitoringService.levelDetail(
      schoolId(req),
      req.params.levelId,
      query.className,
      query.periodId,
    ))
  }),
}
