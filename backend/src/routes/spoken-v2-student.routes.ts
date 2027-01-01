import { recordSpokenReportEvent } from '../services/spoken-report-event'
import { directionsPractice, likesPractice, retellingPractice, marketPractice } from '../services/likes-practice'
import {homePractice, toysPractice, homeReplayPractice, toysReplayPractice} from '../services/my-home-practice'
import {reviewState,acknowledgeReview,retryGreeting} from '../services/greetings-review'
import {ok} from '../utils/ApiResponse'
import { Router } from 'express'
import { authenticate,requireRole } from '../middleware/auth'
import { voiceLimiter } from '../middleware/rateLimit'
import { catchAsync } from '../utils/catchAsync'
import { ApiError } from '../utils/ApiError'
import { hasPublishedTeachingAccess } from '../services/spoken-v2-teaching-access'
import handlers from './spoken-v2-voice-handlers'
import guidedLearningMemory from './guided-learning-memory.routes'
import guidedColours from './spoken-v2-colours-guided.routes'
import { createDescribingPeopleRouter } from './spoken-v2-describing-people.routes'
import { createHealthDoctorRouter } from './spoken-v2-health-doctor.routes'
import { createShoppingBargainingRouter } from './spoken-v2-shopping-bargaining.routes'
const router=Router()
router.use(authenticate,requireRole('STUDENT'))
router.use(voiceLimiter)
router.use('/describing-people',createDescribingPeopleRouter('student'))
router.use('/health-and-doctor',createHealthDoctorRouter('student'))
router.use('/shopping-and-bargaining',createShoppingBargainingRouter('student'))
for (const [name, practice] of Object.entries({directions:directionsPractice,market:marketPractice,retelling:retellingPractice, likes:likesPractice, home:homePractice, toys:toysPractice})) {
  router.get('/'+name,catchAsync(async(req,res)=>{
    res.setHeader('Cache-Control','no-store')
    try {
      const state = await practice.readState(req.auth)
      ok(res,{eligible:true, complete:'complete' in state ? state.complete : state.sessionId===null})
    } catch (error) {
      if (!(error instanceof ApiError) || error.code!=='FORBIDDEN') throw error
      ok(res,{eligible:false})
    }
  }))
  router.post('/'+name+'/start',catchAsync(async(req,res)=>{ok(res,await practice.readState(req.auth,'start'))}))
  router.post('/'+name+'/finish',catchAsync(async(req,res)=>{ok(res,await practice.readState(req.auth,'finish',req.body?.attempt))}))
  router.post('/'+name+'/ack',catchAsync(async(req,res)=>{
    const state=await practice.acknowledge(req.auth,req.headers.authorization||'',req.body?.sessionId,req.body?.ticket)
    await recordSpokenReportEvent(req.auth,req.body?.sessionId,req.body?.ticket)
    ok(res,state)
  }))
}
router.post('/greetings/start',catchAsync(async(req,res)=>{ok(res,await reviewState(req.auth,'start'))}))
router.post('/greetings/finish',catchAsync(async(req,res)=>{ok(res,await reviewState(req.auth,'finish'))}))
router.post('/greetings/ack',catchAsync(async(req,res)=>{
  const state=await acknowledgeReview(req.auth,req.headers.authorization||'',req.body?.sessionId,req.body?.ticket)
  await recordSpokenReportEvent(req.auth,req.body?.sessionId,req.body?.ticket)
  ok(res,state)
}))
for(const [name,skip] of Object.entries({home:homePractice.retryPractice,toys:toysPractice.retryPractice,greetings:retryGreeting})){
 router.post('/'+name+'/skip',catchAsync(async(req,res)=>{
   await skip(req.auth,req.body?.sessionId)
   ok(res,{skipped:true})
 }))
}
router.post('/directions/skip',catchAsync(async(req,res)=>{
 ok(res,await directionsPractice.skipUnmasteredPrompt(req.auth,req.body?.sessionId))
}))
router.post('/likes/skip',catchAsync(async(req,res)=>{
 ok(res,await likesPractice.skipUnmasteredPrompt(req.auth,req.body?.sessionId))
}))
const replayRouter=Router()
for(const [name,practice] of Object.entries({home:homeReplayPractice,toys:toysReplayPractice})){
 replayRouter.get('/'+name,catchAsync(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  try{const state=await practice.readState(req.auth);ok(res,{eligible:true,complete:state.sessionId===null})}
  catch(error){if(!(error instanceof ApiError)||error.code!=='FORBIDDEN')throw error;ok(res,{eligible:false})}
 }))
 replayRouter.post('/'+name+'/start',catchAsync(async(req,res)=>{ok(res,await practice.readState(req.auth,'start'))}))
 replayRouter.post('/'+name+'/finish',catchAsync(async(req,res)=>{ok(res,await practice.readState(req.auth,'finish',req.body?.attempt))}))
 replayRouter.post('/'+name+'/ack',catchAsync(async(req,res)=>{
  ok(res,await practice.acknowledge(req.auth,req.headers.authorization||'',req.body?.sessionId,req.body?.ticket))
 }))
 replayRouter.post('/'+name+'/skip',catchAsync(async(req,res)=>{
  await practice.retryPractice(req.auth,req.body?.sessionId)
  ok(res,{skipped:true})
 }))
}
replayRouter.post('/greetings/start',catchAsync(async(req,res)=>{ok(res,await reviewState(req.auth,'start',true))}))
replayRouter.post('/greetings/finish',catchAsync(async(req,res)=>{ok(res,await reviewState(req.auth,'finish',true,req.body?.attempt))}))
replayRouter.post('/greetings/ack',catchAsync(async(req,res)=>{
 ok(res,await acknowledgeReview(req.auth,req.headers.authorization||'',req.body?.sessionId,req.body?.ticket,true))
}))
replayRouter.post('/home/skip',catchAsync(async(req,res)=>{
 await homeReplayPractice.retryPractice(req.auth,req.body?.sessionId)
 ok(res,{skipped:true})
}))
replayRouter.post('/toys/skip',catchAsync(async(req,res)=>{
 await toysReplayPractice.retryPractice(req.auth,req.body?.sessionId)
 ok(res,{skipped:true})
}))
replayRouter.post('/greetings/skip',catchAsync(async(req,res)=>{
 await retryGreeting(req.auth,req.body?.sessionId,undefined,true)
 ok(res,{skipped:true})
}))
// Availability is an existing no-session capability check. Prompt/turn authorize the actual session.
router.get('/availability',catchAsync(async(req,_res,next)=>{
 if(req.query.lesson==='directions'){
   if(!(await directionsPractice.readState(req.auth)).sessionId)throw ApiError.forbidden()
   return next()
 }
 if(req.query.lesson==='retelling'||req.query.lesson==='market'){
   const state=await (req.query.lesson==='market'?marketPractice:retellingPractice).readState(req.auth)
   if(!state.watched && !state.teachingOnly)throw ApiError.forbidden()
   return next()
 }
 if(req.query.lesson==='likes'){
   if(!(await likesPractice.readState(req.auth)).watched)throw ApiError.forbidden()
   return next()
 }
 if(req.query.lesson==='home'||req.query.lesson==='toys'){
   const practice=req.query.lesson==='toys'?toysPractice:homePractice
   if(!(await practice.readState(req.auth)).watched)throw ApiError.forbidden()
   return next()
 }
 if(req.query.lesson==='greetings'){await reviewState(req.auth);return next()}
 if(!req.auth||!await hasPublishedTeachingAccess(req.auth))throw ApiError.forbidden('Speaking lesson is not published for your class')
 next()
}))
router.use('/learning-memory',guidedLearningMemory)
router.use('/colours',guidedColours)
router.use(handlers)
router.use('/replay',replayRouter)
router.use('/replay',handlers)
export default router
