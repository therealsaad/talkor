import { Router } from 'express'
import { TeacherPlanningController } from '../controllers/teacher-planning.controller'
import { TeacherResourcesController } from '../controllers/teacher-resources.controller'
import { TeacherStudioController } from '../controllers/teacher-studio.controller'
import { ClassroomAttendanceController } from '../controllers/classroom-attendance.controller'
import { authenticate, requireRole } from '../middleware/auth'
import { validate } from '../middleware/validate'
import {
  completeTeachingSessionSchema,
  createTeachingPlanSchema,
  resourceKeySchema,
  resourceListQuerySchema,
  sessionIdSchema,
  setResourceFavoriteSchema,
  startTeachingSessionSchema,
  studioCurriculumQuerySchema,
  studioLessonQuerySchema,
  studioSessionListQuerySchema,
  teachingCalendarQuerySchema,
  teachingPlanIdSchema,
  teachingPlanListQuerySchema,
  updateSessionPositionSchema,
  updateTeachingSessionNotesSchema,
  updateTeachingPlanSchema,
} from '../schemas/teacher-portal.schema'
import {
  attendanceAnalyticsQuerySchema,
  attendanceExportQuerySchema,
  attendanceIdSchema,
  attendanceListQuerySchema,
  attendanceRosterQuerySchema,
  createAttendanceDraftSchema,
  finalizeAttendanceSchema,
  updateAttendanceSchema,
} from '../schemas/classroom-attendance.schema'

const router = Router()
router.use(authenticate, requireRole('TEACHER'))

router.get('/teaching-planner/calendar', validate(teachingCalendarQuerySchema), TeacherPlanningController.calendar)
router.get('/teaching-planner/plans', validate(teachingPlanListQuerySchema), TeacherPlanningController.listPlans)
router.post('/teaching-planner/plans', validate(createTeachingPlanSchema), TeacherPlanningController.createPlan)
router.patch('/teaching-planner/plans/:id', validate(updateTeachingPlanSchema), TeacherPlanningController.updatePlan)
router.delete('/teaching-planner/plans/:id', validate(teachingPlanIdSchema), TeacherPlanningController.deleteDraft)

router.get('/classroom-studio/classrooms', TeacherStudioController.classrooms)
router.get('/classroom-studio/curriculum', validate(studioCurriculumQuerySchema), TeacherStudioController.curriculum)
router.get('/classroom-studio/lessons/:lessonId', validate(studioLessonQuerySchema), TeacherStudioController.lesson)
router.get('/classroom-studio/sessions', validate(studioSessionListQuerySchema), TeacherStudioController.sessions)
router.get('/classroom-studio/sessions/:id', validate(sessionIdSchema), TeacherStudioController.session)
router.post('/classroom-studio/sessions', validate(startTeachingSessionSchema), TeacherStudioController.startSession)
router.patch('/classroom-studio/sessions/:id/position', validate(updateSessionPositionSchema), TeacherStudioController.updatePosition)
router.patch('/classroom-studio/sessions/:id/notes', validate(updateTeachingSessionNotesSchema), TeacherStudioController.saveNotes)
router.post('/classroom-studio/sessions/:id/complete', validate(completeTeachingSessionSchema), TeacherStudioController.completeSession)
router.post('/classroom-studio/sessions/:id/cancel', validate(sessionIdSchema), TeacherStudioController.cancelSession)

router.get('/resource-library', validate(resourceListQuerySchema), TeacherResourcesController.list)
router.get('/resource-library/:resourceKey/reference', validate(resourceKeySchema), TeacherResourcesController.reference)
router.post('/resource-library/:resourceKey/open', validate(resourceKeySchema), TeacherResourcesController.open)
router.patch('/resource-library/:resourceKey/favorite', validate(setResourceFavoriteSchema), TeacherResourcesController.setFavorite)

router.get('/classroom-attendance/classrooms', ClassroomAttendanceController.classrooms)
router.get('/classroom-attendance/roster', validate(attendanceRosterQuerySchema), ClassroomAttendanceController.roster)
router.post('/classroom-attendance/sessions', validate(createAttendanceDraftSchema), ClassroomAttendanceController.create)
router.get('/classroom-attendance/sessions', validate(attendanceListQuerySchema), ClassroomAttendanceController.list)
router.get('/classroom-attendance/sessions/:id', validate(attendanceIdSchema), ClassroomAttendanceController.get)
router.patch('/classroom-attendance/sessions/:id/records', validate(updateAttendanceSchema), ClassroomAttendanceController.update)
router.post('/classroom-attendance/sessions/:id/finalize', validate(finalizeAttendanceSchema), ClassroomAttendanceController.finalize)
router.get('/classroom-attendance/analytics', validate(attendanceAnalyticsQuerySchema), ClassroomAttendanceController.analytics)
router.get('/classroom-attendance/export', validate(attendanceExportQuerySchema), ClassroomAttendanceController.exportCsv)

export default router
