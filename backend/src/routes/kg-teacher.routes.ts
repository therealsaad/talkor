import { Router } from 'express'
import { authenticate, requireRole } from '../middleware/auth'
import { KGTeacherController } from '../controllers/kg-teacher.controller'

const router = Router()
router.use(authenticate, requireRole('TEACHER'))
router.get('/dashboard', KGTeacherController.dashboard)
router.get('/notifications', KGTeacherController.notifications)
router.patch('/notifications/:studentId/read', KGTeacherController.markNotificationRead)
router.get('/students/:studentId', KGTeacherController.studentProfile)
router.post('/students/:studentId/reset-pin', KGTeacherController.resetStudentPin)

export default router
