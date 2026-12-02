import { Router } from 'express'
import { TeacherController } from '../controllers/teacher.controller'
import { authenticate, requireRole } from '../middleware/auth'
import { validate } from '../middleware/validate'
import { teacherInvitationSchema, kgTeacherInvitationSchema, resendKGTeacherInvitationSchema } from '../schemas/kg-teacher.schema'

const router = Router()

router.use(authenticate, requireRole('SCHOOL_ADMIN'))
router.get('/', TeacherController.list)
router.post('/', TeacherController.invite)
router.patch('/:id', TeacherController.update)

export default router
