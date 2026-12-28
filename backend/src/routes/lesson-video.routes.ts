import { Router } from 'express'
import { LessonVideoController } from '../controllers/lesson-video.controller'
import { authenticate, requireRole } from '../middleware/auth'
import { kgLessonLimiter } from '../middleware/rateLimit'

const router = Router()
router.use(authenticate, kgLessonLimiter, requireRole('STUDENT'))
router.get('/:assetId/playback', LessonVideoController.playbackUrl)

export default router
