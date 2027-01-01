import { catchAsync } from '../utils/catchAsync'
import { ok } from '../utils/ApiResponse'
import { StudentEvaluationService } from '../services/evaluation.service'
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

export const studentEvaluationRoutes = Router()
studentEvaluationRoutes.use(authenticate, requireRole('STUDENT'))
for (const path of ['/assignments', '/assignments/:id']) {
  studentEvaluationRoutes.get(path, catchAsync(async (req, res) =>
    ok(res, await StudentEvaluationService.assignments(req.auth!, req.params.id))))
}
studentEvaluationRoutes.post('/assignments/:id/submissions', catchAsync(async (req, res) =>
  ok(res, await StudentEvaluationService.submitAssignment(req.auth!, req.params.id, req.body?.responseText))))
for (const path of ['/assessments', '/assessments/:id']) {
  studentEvaluationRoutes.get(path, catchAsync(async (req, res) =>
    ok(res, await StudentEvaluationService.assessments(req.auth!, req.params.id))))
}
studentEvaluationRoutes.post('/assessments/:id/start', catchAsync(async (req, res) =>
  ok(res, await StudentEvaluationService.start(req.auth!, req.params.id))))
studentEvaluationRoutes.post('/assessments/:id/submit', catchAsync(async (req, res) =>
  ok(res, await StudentEvaluationService.submitAssessment(req.auth!, req.params.id, req.body?.answers))))
