import { Request, Response } from 'express'
import { catchAsync } from '../utils/catchAsync'
import { ok } from '../utils/ApiResponse'
import { Teacher } from '../models/Teacher'
import { ApiError } from '../utils/ApiError'
import { KGTeacherAccountService } from '../services/kg-teacher-account.service'

export const TeacherController = {
  invite: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth) throw ApiError.unauthorized()
    const teacher = await KGTeacherAccountService.invite(req.auth.schoolId, req.auth.id, req.body, 'SCHOOL')
    ok(res, { teacher, invitationSent: true }, 201)
  }),

  list: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth) throw ApiError.unauthorized()
    const teachers = await Teacher.find({ schoolId: req.auth.schoolId }).select('name email status teacherScope createdAt')
    ok(res, teachers.map((teacher) => ({
      id: teacher._id.toString(),
      name: teacher.name,
      email: teacher.email,
      status: teacher.status,
      teacherScope: teacher.teacherScope,
      createdAt: teacher.createdAt,
    })))
  }),

  inviteKGTeacher: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || req.auth.role !== 'SCHOOL_ADMIN') throw ApiError.forbidden('School administrator required')
    const teacher = await KGTeacherAccountService.invite(req.auth.schoolId, req.auth.id, req.body)
    ok(res, { teacher, invitationSent: true }, 201)
  }),

  resendKGTeacherInvitation: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || req.auth.role !== 'SCHOOL_ADMIN') throw ApiError.forbidden('School administrator required')
    const teacher = await KGTeacherAccountService.resend(req.auth.schoolId, req.params.teacherId)
    ok(res, { teacher, invitationSent: true })
  }),
}
