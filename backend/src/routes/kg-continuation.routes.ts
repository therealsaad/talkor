import { Router } from 'express'
import { authenticate, requireRole } from '../middleware/auth'
import { kgLessonLimiter } from '../middleware/rateLimit'
import { KGContinuationController } from '../controllers/kg-continuation.controller'
const router = Router()
router.use(authenticate, kgLessonLimiter)
router.use(requireRole('STUDENT'))
router.get('/overview', KGContinuationController.overview)
router.get('/:level/state', KGContinuationController.getState)
router.get('/:level/video/playback', KGContinuationController.videoPlayback)
router.post('/:level/intro/start', KGContinuationController.startIntro)
router.post('/:level/intro/complete', KGContinuationController.completeIntro)
router.get('/:level/narration/:id', KGContinuationController.narration)
router.get('/:level/review/narration/:id', KGContinuationController.reviewNarration)
router.post('/:level/attempt', KGContinuationController.attempt)
router.post('/:level/review/attempt', KGContinuationController.reviewAttempt)
router.get('/:level/attempt/:submissionId/feedback-audio', KGContinuationController.feedbackAudio)
router.post('/:level/attempt/:submissionId/feedback-played', KGContinuationController.acknowledge)
export default router
