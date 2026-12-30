import type { Request, Response } from 'express'
import { catchAsync } from '../utils/catchAsync'
import { ok } from '../utils/ApiResponse'
import { ApiError } from '../utils/ApiError'
import { StudentService } from '../services/student.service'
import { KGTeacherDashboardService } from '../services/kg-teacher-dashboard.service'

function teacherIdentity(req: Request) {
  if (!req.auth || req.auth.role !== 'TEACHER') throw ApiError.forbidden('Teacher login required')
  return { schoolId: req.auth.schoolId, teacherId: req.auth.id }
}

export const KGTeacherController = {
  dashboard: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, teacherId } = teacherIdentity(req)
    res.setHeader('Cache-Control', 'private, no-store')
    ok(res, await KGTeacherDashboardService.dashboard(schoolId, teacherId))
  }),

  studentProfile: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, teacherId } = teacherIdentity(req)
    res.setHeader('Cache-Control', 'private, no-store')
    ok(res, await KGTeacherDashboardService.studentProfile(schoolId, teacherId, req.params.studentId))
  }),

  notifications: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, teacherId } = teacherIdentity(req)
    res.setHeader('Cache-Control', 'private, no-store')
    ok(res, await KGTeacherDashboardService.notifications(schoolId, teacherId))
  }),

  markNotificationRead: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, teacherId } = teacherIdentity(req)
    ok(res, await KGTeacherDashboardService.markNotificationRead(schoolId, teacherId, req.params.studentId))
  }),

  resetStudentPin: catchAsync(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'private, no-store')
    const { schoolId, teacherId } = teacherIdentity(req)
    const result = await StudentService.resetCode(schoolId, req.params.studentId, teacherId)
    ok(res, { studentId: result.student._id.toString(), studentCode: result.studentCode })
  }),
}
