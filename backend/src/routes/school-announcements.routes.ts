import { Router } from 'express'
import { authenticate, requireRole } from '../middleware/auth'
import { validate } from '../middleware/validate'
import { AnnouncementController } from '../controllers/domain.controllers'
import { announcementCreateSchema, evaluationQuerySchema, idParamsSchema } from '../schemas/domain.schemas'

const router = Router()

router.use(authenticate, requireRole('SCHOOL_ADMIN'))
router.get('/summary', AnnouncementController.summary)
router.get('/', validate(evaluationQuerySchema), AnnouncementController.list)
router.post('/', validate(announcementCreateSchema), AnnouncementController.create)
router.get('/:id', validate(idParamsSchema), AnnouncementController.detail)
router.patch('/:id', validate(idParamsSchema), AnnouncementController.update)
router.post('/:id/transition', validate(idParamsSchema), AnnouncementController.transition)
router.delete('/:id', validate(idParamsSchema), AnnouncementController.deleteDraft)

export default router
