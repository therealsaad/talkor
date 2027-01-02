import { Router } from 'express'
import { authenticate, requireRole } from '../middleware/auth'
import { voiceLimiter } from '../middleware/rateLimit'
import { ApiError } from '../utils/ApiError'
import { catchAsync } from '../utils/catchAsync'
import { ok } from '../utils/ApiResponse'
import { spokenTeachingRegistry } from '../curriculum/spoken-v2/teaching-registry'
import { directionsId } from '../curriculum/spoken-v2/directions'
import { retellingId } from '../curriculum/spoken-v2/retelling'
import { resolveTeachingAccess } from '../services/spoken-v2-teaching-access'
import handlers from './spoken-v2-voice-handlers'
import universalRehearsal from './spoken-v2-universal-rehearsal.routes'
import coloursReview from './spoken-v2-colours-review.routes'
import describingPeople from './spoken-v2-describing-people.routes'
import healthDoctor from './spoken-v2-health-doctor.routes'
import shoppingBargaining from './spoken-v2-shopping-bargaining.routes'
const router=Router()
router.use(authenticate,requireRole('TEACHER','SCHOOL_ADMIN'),voiceLimiter)
// Report a closed gate to assigned staff without opening any voice operation.
router.get('/availability',catchAsync(async(req,res,next)=>{
 if(req.query.lesson!=='retelling'&&req.query.lesson!=='directions')return next()
 const session=spokenTeachingRegistry.getSession((req.query.lesson==='directions'?directionsId:retellingId)+'-s01')
 if(!session)throw ApiError.notFound()
 await resolveTeachingAccess(session,req.auth)
 if(process.env.TALKORA_SPOKEN_V2_STAFF_VOICE_ENABLED!=='true'){
  res.setHeader('Cache-Control','no-store')
  ok(res,{available:false,staffVoiceDisabled:true})
  return
 }
 next()
}))
router.use((_req,_res,next)=>{
 if(process.env.TALKORA_SPOKEN_V2_STAFF_VOICE_ENABLED!=='true')return next(ApiError.notFound())
 next()
})
router.use('/colours',coloursReview)
router.use('/describing-people',describingPeople)
router.use('/health-and-doctor',healthDoctor)
router.use('/shopping-and-bargaining',shoppingBargaining)
router.use('/universal',universalRehearsal)
router.use(handlers)
export default router
