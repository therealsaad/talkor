import { Router } from 'express'
import { SchoolAttendanceMonitoringController } from '../controllers/school-attendance-monitoring.controller'
import { validate } from '../middleware/validate'
import {
  schoolAttendanceClassroomSchema,
  schoolAttendanceQuerySchema,
  schoolAttendanceStudentSchema,
} from '../schemas/school-attendance-monitoring.schema'

const router = Router()
router.get('/filters', SchoolAttendanceMonitoringController.filters)
router.get('/overview', validate(schoolAttendanceQuerySchema), SchoolAttendanceMonitoringController.overview)
router.get('/sessions/:id', validate(schoolAttendanceClassroomSchema), SchoolAttendanceMonitoringController.classroom)
router.get('/students/:studentId', validate(schoolAttendanceStudentSchema), SchoolAttendanceMonitoringController.student)
router.get('/export.csv', validate(schoolAttendanceQuerySchema), SchoolAttendanceMonitoringController.exportCsv)
export default router
