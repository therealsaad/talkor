import { Router } from 'express'
import { authenticate,requireRole } from '../middleware/auth'
import { voiceLimiter } from '../middleware/rateLimit'
import { catchAsync } from '../utils/catchAsync'
import { ApiError } from '../utils/ApiError'
import { ok } from '../utils/ApiResponse'
import { publishedHelloForStudent,resolveHelloBookmark,helloPracticeState } from '../services/spoken-v2-release'
import handlers from './spoken-v2-voice-handlers'
const router=Router()
router.use(authenticate,requireRole('STUDENT'))
router.get('/resolve/:lessonId',catchAsync(async(req,res)=>{
 const release=await resolveHelloBookmark(req.auth!.id,req.auth!.schoolId,req.params.lessonId)
 res.setHeader('Cache-Control','no-store')
 ok(res,release?await helloPracticeState(req.auth!.id,release):null)
}))
router.use(catchAsync(async(req,_res,next)=>{
 if(!await publishedHelloForStudent(req.auth!.id,req.auth!.schoolId))throw ApiError.forbidden('Hello and Me is not published for your class')
 next()
}),voiceLimiter)
router.use(handlers)
export default router
