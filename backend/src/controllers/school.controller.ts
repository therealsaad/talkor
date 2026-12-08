import { Request, Response } from 'express'
import { catchAsync } from '../utils/catchAsync'
import { ok } from '../utils/ApiResponse'
import { AuthService } from '../services/auth.service'
import { AnalyticsService } from '../services/analytics.service'
import { ApiError } from '../utils/ApiError'
import { KGClassAssignmentService } from '../services/kg-class-assignment.service'
import { teacherStudentFilter } from '../services/teacher-student-access.service'
import { LearningProgressService } from '../services/learning-progress.service'
import { ClassManagementService } from '../services/class-management.service'

export const SchoolController = {
  register: catchAsync(async (req: Request, res: Response) => {
    const { name, code, password, contactEmail, location } = req.body
    if (!name || !password) throw ApiError.badRequest('name and password are required')
    const school = await AuthService.createSchool({ name, code, password, contactEmail, location })
    ok(res, { id: school._id, name: school.name, code: school.code }, 201)
  }),

  overview: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth) throw ApiError.unauthorized()
    const rows = await AnalyticsService.schoolOverview(req.auth.schoolId, req.auth.role === 'TEACHER' ? req.auth.id : undefined)
    if (req.auth.role === 'TEACHER') await teacherStudentFilter(req.auth.schoolId, req.auth.id)
    ok(res, rows)
  }),

  kgAClass: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || req.auth.role !== 'SCHOOL_ADMIN') throw ApiError.forbidden('School administrator required')
    ok(res, await KGClassAssignmentService.adminView(req.auth.schoolId))
  }),

  classActivities: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || !['SCHOOL_ADMIN', 'TEACHER'].includes(req.auth.role)) throw ApiError.forbidden()
    let grade: number | undefined
    if (req.query.grade !== undefined) {
      if (typeof req.query.grade !== 'string' || !req.query.grade.trim()) {
        throw ApiError.badRequest('grade must be 0–10')
      }
      grade = Number(req.query.grade)
      if (!Number.isInteger(grade) || grade < 0 || grade > 10) {
        throw ApiError.badRequest('grade must be 0–10')
      }
    }
    const result = await LearningProgressService.classActivities({
      schoolId: req.auth.schoolId,
      teacherId: req.auth.role === 'TEACHER' ? req.auth.id : undefined,
    }, grade)
    if (req.auth.role === 'TEACHER') await teacherStudentFilter(req.auth.schoolId, req.auth.id)
    ok(res, result)
  }),

  classRosterSummary: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || req.auth.role !== 'SCHOOL_ADMIN') throw ApiError.forbidden('School administrator required')
    ok(res, await ClassManagementService.rosterSummary(req.auth.schoolId))
  }),

  assignKGATeacher: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || req.auth.role !== 'SCHOOL_ADMIN') throw ApiError.forbidden('School administrator required')
    ok(res, await KGClassAssignmentService.assignPrimaryTeacher(
      req.auth.schoolId,
      req.auth.id,
      req.body.teacherId,
      req.body.reassignAssignedStudents,
      req.body.previewToken,
    ))
  }),

  reconcileKGAAuditEvents: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || req.auth.role !== 'SCHOOL_ADMIN') throw ApiError.forbidden('School administrator required')
    ok(res, await KGClassAssignmentService.reconcileAuditEvents(req.auth.schoolId))
  }),

  previewKGARosterMigration: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || req.auth.role !== 'SCHOOL_ADMIN') throw ApiError.forbidden('School administrator required')
    ok(res, await KGClassAssignmentService.previewRoster(
      req.auth.schoolId,
      String(req.query.targetTeacherId),
      String(req.query.reassignAssignedStudents) === 'true',
    ))
  }),
}
