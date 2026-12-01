import { Request, Response } from 'express'
import { catchAsync } from '../utils/catchAsync'
import { ok } from '../utils/ApiResponse'
import { ApiError } from '../utils/ApiError'
import {
  LearningProgressService,
  parseLearningProgressQuery,
} from '../services/learning-progress.service'
import { teacherStudentFilter } from '../services/teacher-student-access.service'

function educatorScope(req: Request) {
  if (!req.auth || !['SCHOOL_ADMIN', 'TEACHER'].includes(req.auth.role)) {
    throw ApiError.forbidden()
  }
  return {
    schoolId: req.auth.schoolId,
    teacherId: req.auth.role === 'TEACHER' ? req.auth.id : undefined,
  }
}

async function revalidateTeacher(scope: ReturnType<typeof educatorScope>) {
  if (scope.teacherId) await teacherStudentFilter(scope.schoolId, scope.teacherId)
}

export const LearningProgressController = {
  overview: catchAsync(async (req: Request, res: Response) => {
    const scope = educatorScope(req)
    const filters = parseLearningProgressQuery(req.query as Record<string, unknown>)
    const result = await LearningProgressService.overview(scope, filters)
    await revalidateTeacher(scope)
    ok(res, result)
  }),

  levelsForGrade: catchAsync(async (req: Request, res: Response) => {
    const scope = educatorScope(req)
    const grade = Number(req.params.grade)
    if (!Number.isInteger(grade) || grade < 0 || grade > 10) throw ApiError.badRequest('grade must be 0–10')
    ok(res, await LearningProgressService.levelsForGrade(scope, grade))
  }),

  levelReport: catchAsync(async (req: Request, res: Response) => {
    const scope = educatorScope(req)
    const filters = parseLearningProgressQuery(req.query as Record<string, unknown>)
    const result = await LearningProgressService.levelReport(scope, req.params.levelId, filters)
    await revalidateTeacher(scope)
    ok(res, result)
  }),

  studentDetail: catchAsync(async (req: Request, res: Response) => {
    const scope = educatorScope(req)
    const result = await LearningProgressService.studentDetail(scope, req.params.studentId)
    await revalidateTeacher(scope)
    ok(res, result)
  }),

  exportLevelCsv: catchAsync(async (req: Request, res: Response) => {
    const scope = educatorScope(req)
    const filters = parseLearningProgressQuery(req.query as Record<string, unknown>)
    const output = await LearningProgressService.exportLevelCsv(scope, req.params.levelId, filters)
    await revalidateTeacher(scope)
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="talkora-level-progress-${req.params.levelId}.csv"`,
    )
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Talkora-Records', String(output.records))
    res.setHeader('Access-Control-Expose-Headers', 'X-Talkora-Records')
    res.status(200).send(output.csv)
  }),
}
