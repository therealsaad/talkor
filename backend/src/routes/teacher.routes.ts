import { Router } from 'express'
import { TeacherController } from '../controllers/teacher.controller'
import { authenticate, requireRole } from '../middleware/auth'
import { validate } from '../middleware/validate'
import { teacherInvitationSchema, kgTeacherInvitationSchema, resendKGTeacherInvitationSchema } from '../schemas/kg-teacher.schema'

const router = Router()

router.use(authenticate, requireRole('SCHOOL_ADMIN'))
router.get('/', TeacherController.list)
router.post('/', validate(teacherInvitationSchema), TeacherController.invite)
router.post('/kg-invitations', validate(kgTeacherInvitationSchema), TeacherController.inviteKGTeacher)
router.post('/kg-invitations/:teacherId/resend', validate(resendKGTeacherInvitationSchema), TeacherController.resendKGTeacherInvitation)

export default router
