import { Router } from 'express'
import { SchoolController } from '../controllers/school.controller'
import { authenticate, requireRole } from '../middleware/auth'
import { authLimiter } from '../middleware/rateLimit'
import { validate } from '../middleware/validate'
import { assignKGTeacherSchema, kgRosterMigrationPreviewSchema } from '../schemas/kg-teacher.schema'
import { schoolClassScheduleQuerySchema } from '../schemas/school-class-dashboard.schema'
import academicPlannerRoutes from './academic-planner.routes'
import classroomAllocationRoutes from './classroom-allocation.routes'
import curriculumMonitoringRoutes from './curriculum-monitoring.routes'
import schoolAttendanceMonitoringRoutes from './school-attendance-monitoring.routes'
import schoolEventsRoutes from './school-events.routes'

const router = Router()

// Public: bootstrapping a new school account (in production this would likely be gated further, e.g. an admin invite).
router.post('/register', authLimiter, SchoolController.register)
router.use('/events', schoolEventsRoutes)

router.get('/overview', authenticate, requireRole('SCHOOL_ADMIN', 'TEACHER'), SchoolController.overview)
router.get('/classes/summary', authenticate, requireRole('SCHOOL_ADMIN'), SchoolController.classRosterSummary)
router.get('/classes/schedule', authenticate, requireRole('SCHOOL_ADMIN'), validate(schoolClassScheduleQuerySchema), SchoolController.classSchedule)
router.get('/classes/activities', authenticate, requireRole('SCHOOL_ADMIN', 'TEACHER'), SchoolController.classActivities)
router.get('/kg-a-class', authenticate, requireRole('SCHOOL_ADMIN'), SchoolController.kgAClass)
router.get(
  '/kg-a-class/roster-migration/preview',
  authenticate,
  requireRole('SCHOOL_ADMIN'),
  validate(kgRosterMigrationPreviewSchema),
  SchoolController.previewKGARosterMigration,
)
router.put('/kg-a-class/teacher', authenticate, requireRole('SCHOOL_ADMIN'), validate(assignKGTeacherSchema), SchoolController.assignKGATeacher)
router.post('/kg-a-class/audit-reconcile', authenticate, requireRole('SCHOOL_ADMIN'), SchoolController.reconcileKGAAuditEvents)
router.use('/academic-planner', authenticate, requireRole('SCHOOL_ADMIN'), academicPlannerRoutes)
router.use('/classroom-allocation', authenticate, requireRole('SCHOOL_ADMIN'), classroomAllocationRoutes)
router.use('/curriculum-monitoring', authenticate, requireRole('SCHOOL_ADMIN'), curriculumMonitoringRoutes)
router.use('/attendance-monitoring', authenticate, requireRole('SCHOOL_ADMIN'), schoolAttendanceMonitoringRoutes)

export default router
