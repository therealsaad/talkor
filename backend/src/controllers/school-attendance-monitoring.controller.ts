import { Request, Response } from 'express'
import { ApiError } from '../utils/ApiError'
import { ok } from '../utils/ApiResponse'
import { catchAsync } from '../utils/catchAsync'
import { SchoolAttendanceMonitoringService } from '../services/school-attendance-monitoring.service'
import {
  schoolAttendanceClassroomSchema,
  schoolAttendanceQuerySchema,
  schoolAttendanceStudentSchema,
} from '../schemas/school-attendance-monitoring.schema'

function schoolId(req: Request) {
  if (!req.auth || req.auth.role !== 'SCHOOL_ADMIN') throw ApiError.forbidden('School administrator required')
  return req.auth.schoolId
}

export const SchoolAttendanceMonitoringController = {
  filters: catchAsync(async (req: Request, res: Response) => {
    ok(res, await SchoolAttendanceMonitoringService.filters(schoolId(req)))
  }),

  overview: catchAsync(async (req: Request, res: Response) => {
    const query = schoolAttendanceQuerySchema.shape.query.parse(req.query)
    ok(res, await SchoolAttendanceMonitoringService.overview(schoolId(req), query))
  }),

  classroom: catchAsync(async (req: Request, res: Response) => {
    ok(res, await SchoolAttendanceMonitoringService.classroom(schoolId(req), req.params.id))
  }),

  student: catchAsync(async (req: Request, res: Response) => {
    const query = schoolAttendanceStudentSchema.shape.query.parse(req.query)
    ok(res, await SchoolAttendanceMonitoringService.studentHistory(
      schoolId(req),
      req.params.studentId,
      query,
    ))
  }),

  exportCsv: catchAsync(async (req: Request, res: Response) => {
    const query = schoolAttendanceQuerySchema.shape.query.parse(req.query)
    const csv = await SchoolAttendanceMonitoringService.exportCsv(schoolId(req), query)
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', 'attachment; filename="talkora-school-attendance.csv"')
    res.send(`\uFEFF${csv}`)
  }),
}
