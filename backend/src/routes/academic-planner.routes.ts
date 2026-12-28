import { Router } from 'express'
import { AcademicPlannerController } from '../controllers/academic-planner.controller'
import { validate } from '../middleware/validate'
import {
  createEventSchema,
  createMilestoneSchema,
  createPeriodSchema,
  eventIdSchema,
  eventsListSchema,
  milestoneIdSchema,
  milestonesListSchema,
  periodIdSchema,
  periodsListSchema,
  updateEventSchema,
  updateMilestoneSchema,
  updatePeriodSchema,
} from '../schemas/school-admin-modules.schema'

const router = Router()
router.get('/events/export.csv', validate(eventsListSchema), AcademicPlannerController.exportEvents)
router.get('/periods', validate(periodsListSchema), AcademicPlannerController.listPeriods)
router.post('/periods', validate(createPeriodSchema), AcademicPlannerController.createPeriod)
router.patch('/periods/:id', validate(updatePeriodSchema), AcademicPlannerController.updatePeriod)

router.get('/events', validate(eventsListSchema), AcademicPlannerController.listEvents)
router.post('/events', validate(createEventSchema), AcademicPlannerController.createEvent)
router.patch('/events/:id', validate(updateEventSchema), AcademicPlannerController.updateEvent)
router.delete('/events/:id', validate(eventIdSchema), AcademicPlannerController.archiveEvent)

router.get('/milestones', validate(milestonesListSchema), AcademicPlannerController.listMilestones)
router.post('/milestones', validate(createMilestoneSchema), AcademicPlannerController.createMilestone)
router.patch('/milestones/:id', validate(updateMilestoneSchema), AcademicPlannerController.updateMilestone)
router.delete('/milestones/:id', validate(milestoneIdSchema), AcademicPlannerController.cancelMilestone)
export default router
