import { Request, Response } from 'express'
import { ApiError } from '../utils/ApiError'
import { ok } from '../utils/ApiResponse'
import { catchAsync } from '../utils/catchAsync'
import { ClassroomAttendanceService } from '../services/classroom-attendance.service'
import {
  attendanceAnalyticsQuerySchema,
  attendanceExportQuerySchema,
  attendanceListQuerySchema,
  attendanceRosterQuerySchema,
  createAttendanceDraftSchema,
  finalizeAttendanceSchema,
  updateAttendanceSchema,
} from '../schemas/classroom-attendance.schema'

function identity(req: Request) {
  if (!req.auth) throw ApiError.unauthorized()
  return { schoolId: req.auth.schoolId, teacherId: req.auth.id }
}

function csvFilename() {
  return `talkora-attendance-${new Date().toISOString().slice(0, 10)}.csv`
}

export const ClassroomAttendanceController = {
  classrooms: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, teacherId } = identity(req)
    ok(res, await ClassroomAttendanceService.classrooms(schoolId, teacherId))
  }),

  roster: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, teacherId } = identity(req)
    const query = attendanceRosterQuerySchema.shape.query.parse(req.query)
    ok(res, await ClassroomAttendanceService.roster(schoolId, teacherId, query.classId, query.sectionName, query.division))
  }),

  create: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, teacherId } = identity(req)
    const body = createAttendanceDraftSchema.shape.body.parse(req.body)
    ok(res, await ClassroomAttendanceService.createDraft(schoolId, teacherId, body), 201)
  }),

  get: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, teacherId } = identity(req)
    ok(res, await ClassroomAttendanceService.get(schoolId, teacherId, req.params.id))
  }),

  update: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, teacherId } = identity(req)
    const body = updateAttendanceSchema.shape.body.parse(req.body)
    ok(res, await ClassroomAttendanceService.update(schoolId, teacherId, req.params.id, body.revision, body.records))
  }),

  finalize: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, teacherId } = identity(req)
    const body = finalizeAttendanceSchema.shape.body.parse(req.body)
    ok(res, await ClassroomAttendanceService.finalize(schoolId, teacherId, req.params.id, body.revision))
  }),

  list: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, teacherId } = identity(req)
    const query = attendanceListQuerySchema.shape.query.parse(req.query)
    ok(res, await ClassroomAttendanceService.list(schoolId, teacherId, query))
  }),

  analytics: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, teacherId } = identity(req)
    const query = attendanceAnalyticsQuerySchema.shape.query.parse(req.query)
    ok(res, await ClassroomAttendanceService.analytics(schoolId, teacherId, query))
  }),

  exportCsv: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, teacherId } = identity(req)
    const query = attendanceExportQuerySchema.shape.query.parse(req.query)
    const csv = await ClassroomAttendanceService.csv(schoolId, teacherId, query)
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename="${csvFilename()}"`)
    res.send(csv)
  }),
}
