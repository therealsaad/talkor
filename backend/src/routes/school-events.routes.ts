import { Router } from 'express'
import { SchoolEventsController } from '../controllers/school-events.controller'
import { authenticate, requireRole } from '../middleware/auth'
import { validate } from '../middleware/validate'
import {
  createSchoolEventSchema,
  deleteSchoolEventSchema,
  listSchoolEventsSchema,
  updateSchoolEventSchema,
} from '../schemas/school-event.schema'

const router = Router()

router.use(authenticate, requireRole('SCHOOL_ADMIN'))
router.get('/', validate(listSchoolEventsSchema), SchoolEventsController.list)
router.post('/', validate(createSchoolEventSchema), SchoolEventsController.create)
router.patch('/:eventId', validate(updateSchoolEventSchema), SchoolEventsController.update)
router.delete('/:eventId', validate(deleteSchoolEventSchema), SchoolEventsController.delete)

export default router
