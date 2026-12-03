import { Router } from 'express'
import { authenticate, requireRole } from '../middleware/auth'
import { validate } from '../middleware/validate'
import { LearningIntelligenceController } from '../controllers/domain.controllers'
import { evaluationQuerySchema, recordInterventionSchema } from '../schemas/domain.schemas'

const router = Router()
router.use(authenticate, requireRole('SCHOOL_ADMIN'))

router.get('/overview', validate(evaluationQuerySchema), LearningIntelligenceController.overview)
router.get('/skills', validate(evaluationQuerySchema), LearningIntelligenceController.skills)
router.get('/trends', validate(evaluationQuerySchema), LearningIntelligenceController.trends)
router.get('/difficulties', validate(evaluationQuerySchema), LearningIntelligenceController.difficulties)
router.get('/interventions', validate(evaluationQuerySchema), LearningIntelligenceController.interventions)
router.post('/interventions', validate(recordInterventionSchema), LearningIntelligenceController.createIntervention)

export default router
