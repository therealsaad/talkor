import { Router } from 'express'
import { KGLevel6PreviewController } from '../controllers/kg-level6-preview.controller'
import { authenticate, requireRole } from '../middleware/auth'
import { kgLessonLimiter } from '../middleware/rateLimit'

const router = Router()
router.use(authenticate, kgLessonLimiter)
router.get('/narration/:id', requireRole('TEACHER', 'SCHOOL_ADMIN'), KGLevel6PreviewController.narration)
router.post('/attempt', requireRole('TEACHER', 'SCHOOL_ADMIN'), KGLevel6PreviewController.attempt)
router.get('/video/playback', requireRole('TEACHER', 'SCHOOL_ADMIN'), KGLevel6PreviewController.videoPlayback)

export default router
