import { Router } from 'express'
import { authenticate, requireRole } from '../middleware/auth'
import { validate } from '../middleware/validate'
import { EvaluationController } from '../controllers/domain.controllers'
import { createAssignmentSchema, createAssessmentSchema, evaluationQuerySchema, idParamsSchema } from '../schemas/domain.schemas'

const router = Router()
router.use(authenticate, requireRole('SCHOOL_ADMIN'))

router.get('/overview', validate(evaluationQuerySchema), EvaluationController.overview)
router.get('/options', EvaluationController.options)
router.get('/assignments', validate(evaluationQuerySchema), EvaluationController.assignments)
router.get('/assignments/export.csv', validate(evaluationQuerySchema), EvaluationController.export)
router.post('/assignments', validate(createAssignmentSchema), EvaluationController.createAssignment)
router.get('/assignments/:id', validate(idParamsSchema), EvaluationController.assignmentDetail)
router.get('/assessments', validate(evaluationQuerySchema), EvaluationController.assessments)
router.get('/assessments/export.csv', validate(evaluationQuerySchema), EvaluationController.export)
router.post('/assessments', validate(createAssessmentSchema), EvaluationController.createAssessment)
router.get('/assessments/:id', validate(idParamsSchema), EvaluationController.assessmentDetail)

export default router
