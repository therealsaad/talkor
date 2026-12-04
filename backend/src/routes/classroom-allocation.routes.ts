import { Router } from 'express'
import { ClassroomAllocationController } from '../controllers/classroom-allocation.controller'
import { validate } from '../middleware/validate'
import { allocationAssignSchema, allocationUnassignSchema } from '../schemas/school-admin-modules.schema'

const router = Router()
router.get('/export.csv', ClassroomAllocationController.exportCsv)
router.get('/', ClassroomAllocationController.overview)
router.post('/assignments', validate(allocationAssignSchema), ClassroomAllocationController.assign)
router.delete('/assignments', validate(allocationUnassignSchema), ClassroomAllocationController.unassign)
export default router
