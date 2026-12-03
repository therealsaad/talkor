import { Router } from 'express'
import { CurriculumMonitoringController } from '../controllers/curriculum-monitoring.controller'
import { validate } from '../middleware/validate'
import {
  monitoringClassroomSchema,
  monitoringGradeSchema,
  monitoringLevelSchema,
  monitoringOverviewSchema,
} from '../schemas/school-admin-modules.schema'

const router = Router()
router.get('/export.csv', validate(monitoringOverviewSchema), CurriculumMonitoringController.exportCsv)
router.get('/overview', validate(monitoringOverviewSchema), CurriculumMonitoringController.overview)
router.get('/classroom', validate(monitoringClassroomSchema), CurriculumMonitoringController.classroomReport)
router.get('/grades/:grade', validate(monitoringGradeSchema), CurriculumMonitoringController.gradeDetail)
router.get('/levels/:levelId', validate(monitoringLevelSchema), CurriculumMonitoringController.levelDetail)
export default router
