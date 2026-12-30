import { Router } from 'express'
import { authenticate, requireRole } from '../middleware/auth'
import { KGTeacherController } from '../controllers/kg-teacher.controller'

import { validate } from '../middleware/validate'
import { confirmPinResetSchema } from '../schemas/student.schema'

const router = Router()
router.use(authenticate, requireRole('TEACHER'))
router.get('/dashboard', KGTeacherController.dashboard)
router.get('/notifications', KGTeacherController.notifications)
router.patch('/notifications/:studentId/read', KGTeacherController.markNotificationRead)
router.get('/students/:studentId', KGTeacherController.studentProfile)
router.post('/students/:studentId/reset-pin', validate(confirmPinResetSchema), KGTeacherController.resetStudentPin)

export default router
