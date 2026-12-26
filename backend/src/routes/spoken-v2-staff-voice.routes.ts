import { Router } from 'express'
import { authenticate, requireRole } from '../middleware/auth'
import { voiceLimiter } from '../middleware/rateLimit'
import { ApiError } from '../utils/ApiError'
import handlers from './spoken-v2-voice-handlers'
import universalRehearsal from './spoken-v2-universal-rehearsal.routes'
import coloursReview from './spoken-v2-colours-review.routes'
const router=Router()
router.use(authenticate,requireRole('TEACHER','SCHOOL_ADMIN'),voiceLimiter)
router.use((_req,_res,next)=>{
 if(process.env.TALKORA_SPOKEN_V2_STAFF_VOICE_ENABLED!=='true')return next(ApiError.notFound())
 next()
})
router.use('/colours',coloursReview)
router.use('/universal',universalRehearsal)
router.use(handlers)
export default router
