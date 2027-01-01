import { Request, Response } from 'express'
import { catchAsync } from '../utils/catchAsync'
import { ok } from '../utils/ApiResponse'
import { AnalyticsService } from '../services/analytics.service'
import { ApiError } from '../utils/ApiError'
import { StudentReportService, type ReportPeriod } from '../services/student-report.service'
import { reportPage } from '../services/report-csv.service'
import { teacherStudentFilter } from '../services/teacher-student-access.service'
import { analyticsFilterQuerySchema, reportExportQuerySchema } from '../schemas/analytics-query.schema'

async function revalidateTeacher(req: Request) {
  if (req.auth?.role === 'TEACHER') await teacherStudentFilter(req.auth.schoolId, req.auth.id)
}

export const AnalyticsController = {
  /** Export a bounded page of teacher/school-scoped records. Never expose this to students. */
  exportReports: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || !['SCHOOL_ADMIN', 'TEACHER'].includes(req.auth.role)) throw ApiError.forbidden()
    const query = reportExportQuerySchema.shape.query.parse(req.query)
    const period = query.period || 'weekly'
    const limit = query.limit ?? 30
    const output = await reportPage({ schoolId: req.auth.schoolId, requesterId: req.auth.id,
      role: req.auth.role as 'SCHOOL_ADMIN' | 'TEACHER', period: period as ReportPeriod,
      after: query.after, limit, grade: query.grade, division: query.division })
    await revalidateTeacher(req)
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('Content-Disposition', `attachment; filename="talkora-reports-${period}.csv"`)
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Talkora-Records', String(output.records))
    if (output.nextCursor) res.setHeader('X-Talkora-Next-Cursor', output.nextCursor)
    res.setHeader('Access-Control-Expose-Headers', 'X-Talkora-Records, X-Talkora-Next-Cursor')
    res.status(200).send(output.csv)
  }),
  studentReport: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || !['SCHOOL_ADMIN', 'TEACHER'].includes(req.auth.role)) throw ApiError.forbidden()
    const period = String(req.query.period || 'weekly')
    if (!['daily', 'weekly', 'monthly'].includes(period)) throw ApiError.badRequest('Period must be daily, weekly, or monthly')
    res.setHeader('Cache-Control', 'private, no-store')
    const report = await StudentReportService.generate(req.auth.schoolId, req.params.studentId,
      req.auth.role as 'SCHOOL_ADMIN' | 'TEACHER', req.auth.id, period as ReportPeriod)
    await revalidateTeacher(req)
    ok(res, report)
  }),
  overview: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth) throw ApiError.unauthorized()
    const { grade, division } = analyticsFilterQuerySchema.parse(req.query)
    const result = await AnalyticsService.analyticsOverview(
      req.auth.schoolId,
      req.auth.role === 'TEACHER' ? req.auth.id : undefined,
      grade,
      division,
    )
    await revalidateTeacher(req)
    res.setHeader('Cache-Control', 'private, no-store')
    ok(res, result)
  }),

  weakestSkills: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth) throw ApiError.unauthorized()
    const { grade, division } = analyticsFilterQuerySchema.parse(req.query)
    const result = await AnalyticsService.weakestSkillsForSchool(
      req.auth.schoolId, 5, req.auth.role === 'TEACHER' ? req.auth.id : undefined, grade, division,
    )
    await revalidateTeacher(req)
    res.setHeader('Cache-Control', 'private, no-store')
    ok(res, result)
  }),
}
