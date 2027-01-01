import { Router } from 'express'
import type { Request } from 'express'
import { TeacherController, resolveAssignments } from '../controllers/teacher.controller'
import { authenticate, requireRole } from '../middleware/auth'
import { validate } from '../middleware/validate'
import { teacherInvitationSchema, kgTeacherInvitationSchema } from '../schemas/kg-teacher.schema'
import { KGTeacherAccountService } from '../services/kg-teacher-account.service'
import { catchAsync } from '../utils/catchAsync'
import { ApiError } from '../utils/ApiError'
import { ok } from '../utils/ApiResponse'

const router = Router()

router.use(authenticate, requireRole('SCHOOL_ADMIN'))
router.get('/', TeacherController.list)
router.post('/invitations', validate(teacherInvitationSchema), catchAsync(async (req, res) => {
  if (!req.auth) throw ApiError.unauthorized()
  const assignments = req.body.assignedClasses
    ? await resolveAssignments(req.auth.schoolId, req.body.assignedClasses) : undefined
  if (assignments?.some(a => !a.grade)) throw ApiError.badRequest('Use KG management for KG invitations')
  const teacher = await KGTeacherAccountService.invite(req.auth.schoolId, req.auth.id, req.body, 'SCHOOL', assignments)
  ok(res, { teacher }, 201)
}))
router.post('/kg-invitations', validate(kgTeacherInvitationSchema), catchAsync(async (req, res) => {
  if (!req.auth) throw ApiError.unauthorized()
  const teacher = await KGTeacherAccountService.invite(req.auth.schoolId, req.auth.id, req.body, 'KG_A')
  ok(res, { teacher }, 201)
}))
router.post('/', TeacherController.invite)
router.patch('/:id', TeacherController.update)

export default router
