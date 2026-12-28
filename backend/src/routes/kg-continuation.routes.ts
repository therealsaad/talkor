import { Router } from 'express'
import { authenticate, requireRole } from '../middleware/auth'
import { kgLessonLimiter } from '../middleware/rateLimit'
import { KGContinuationController } from '../controllers/kg-continuation.controller'
const router = Router()
// Video URLs are short-lived bearer capabilities issued only after the
// authenticated student passes the Level 5 gate. Request logs use route
// templates and never record the capability value.
router.get('/6/intro/video/:playbackId', KGContinuationController.introVideo)
router.get('/6/preview/intro/video/:playbackId', KGContinuationController.previewIntroVideo)
router.use(authenticate, kgLessonLimiter)
router.get('/6/preview/intro/start', requireRole('TEACHER', 'SCHOOL_ADMIN'), KGContinuationController.previewIntroStart)
router.get('/6/preview/narration/:id', requireRole('TEACHER', 'SCHOOL_ADMIN'), KGContinuationController.previewNarration)
router.post('/6/preview/attempt', requireRole('TEACHER', 'SCHOOL_ADMIN'), KGContinuationController.previewAttempt)
router.use(requireRole('STUDENT'))
router.get('/overview', KGContinuationController.overview)
router.get('/:level/state', KGContinuationController.getState)
router.get('/:level/video/playback', KGContinuationController.videoPlayback)
router.post('/:level/intro/start', KGContinuationController.startIntro)
router.post('/:level/intro/complete', KGContinuationController.completeIntro)
router.get('/:level/narration/:id', KGContinuationController.narration)
router.get('/:level/review/narration/:id', KGContinuationController.reviewNarration)
router.post('/:level/attempt', KGContinuationController.attempt)
router.get('/:level/attempt/:submissionId/feedback-audio', KGContinuationController.feedbackAudio)
router.post('/:level/attempt/:submissionId/feedback-played', KGContinuationController.acknowledge)
export default router
