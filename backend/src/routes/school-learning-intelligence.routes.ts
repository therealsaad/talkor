import {semanticCurriculumReadiness} from '../services/semantic-curriculum-readiness'
import {ok} from '../utils/ApiResponse'
import { Router } from 'express'
import { authenticate, requireRole } from '../middleware/auth'
import { validate } from '../middleware/validate'
import { LearningIntelligenceController } from '../controllers/domain.controllers'
import { evaluationQuerySchema, recordInterventionSchema } from '../schemas/domain.schemas'

const router = Router()
router.use(authenticate, requireRole('SCHOOL_ADMIN'))

// Code inventory only; never an authorization or release grant.
router.get('/ai-curriculum-readiness', (_req, res) => {
  res.setHeader('Cache-Control', 'private, no-store')
  const inventory=semanticCurriculumReadiness()
  return ok(res,{guidedAdapters:inventory.guidedAdapters,staffSemanticAdapters:inventory.staffSemanticAdapters,
    nonKgAddresses:inventory.nonKgAddresses,studentReleaseCertified:false,levels:inventory.levels.filter(r=>r.status==='GUIDED_ADAPTER').map(r=>({
      address:r.address,title:r.roadmapTitle,totalSpeakingSteps:r.totalSpeakingSteps,modelSupportedSpeakingSteps:r.modelSupportedSpeakingSteps,localOnlySpeakingSteps:r.localOnlySpeakingSteps
    }))})
})
router.get('/overview', validate(evaluationQuerySchema), LearningIntelligenceController.overview)
router.get('/skills', validate(evaluationQuerySchema), LearningIntelligenceController.skills)
router.get('/trends', validate(evaluationQuerySchema), LearningIntelligenceController.trends)
router.get('/difficulties', validate(evaluationQuerySchema), LearningIntelligenceController.difficulties)
router.get('/interventions', validate(evaluationQuerySchema), LearningIntelligenceController.interventions)
router.post('/interventions', validate(recordInterventionSchema), LearningIntelligenceController.createIntervention)

export default router

