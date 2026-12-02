import { Request, Response } from 'express'
import { catchAsync } from '../utils/catchAsync'
import { ok } from '../utils/ApiResponse'
import { ApiError } from '../utils/ApiError'
import { EducatorAIService } from '../services/educator-ai.service'
import { teacherStudentFilter } from '../services/teacher-student-access.service'

export const EducatorAIController = { chat: catchAsync(async (req: Request, res: Response) => {
  if (!req.auth || !['SCHOOL_ADMIN', 'TEACHER'].includes(req.auth.role)) throw ApiError.forbidden()
  const result = await EducatorAIService.chat({ schoolId: req.auth.schoolId, role: req.auth.role as 'SCHOOL_ADMIN' | 'TEACHER', educatorId: req.auth.id, ...req.body })
  if (req.auth.role === 'TEACHER') await teacherStudentFilter(req.auth.schoolId, req.auth.id)
  ok(res, result)
}) }
