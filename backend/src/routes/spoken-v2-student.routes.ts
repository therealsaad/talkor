import { Router } from 'express'
import { authenticate,requireRole } from '../middleware/auth'
import { voiceLimiter } from '../middleware/rateLimit'
import { catchAsync } from '../utils/catchAsync'
import { ApiError } from '../utils/ApiError'
import { hasPublishedTeachingAccess } from '../services/spoken-v2-teaching-access'
import handlers from './spoken-v2-voice-handlers'
import guidedLearningMemory from './guided-learning-memory.routes'
import guidedColours from './spoken-v2-colours-guided.routes'
const router=Router()
router.use(authenticate,requireRole('STUDENT'))
router.use(voiceLimiter)
// Availability is an existing no-session capability check. Prompt/turn authorize the actual session.
router.get('/availability',catchAsync(async(req,_res,next)=>{
 if(!req.auth||!await hasPublishedTeachingAccess(req.auth))throw ApiError.forbidden('Speaking lesson is not published for your class')
 next()
}))
router.use('/learning-memory',guidedLearningMemory)
router.use('/colours',guidedColours)
router.use(handlers)
export default router
