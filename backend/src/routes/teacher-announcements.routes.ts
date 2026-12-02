import { Router } from 'express'
import { authenticate, requireRole } from '../middleware/auth'
import { validate } from '../middleware/validate'
import { AnnouncementController } from '../controllers/domain.controllers'
import { idParamsSchema } from '../schemas/domain.schemas'

const router = Router()
router.use(authenticate, requireRole('TEACHER'))
router.get('/', AnnouncementController.teacherList)
router.post('/:id/acknowledge', validate(idParamsSchema), AnnouncementController.acknowledge)

export default router
