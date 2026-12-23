import {Router} from 'express'
import {createHash} from 'node:crypto'
import {z} from 'zod'
import {guidedAccess} from '../services/guided-classroom-access'
import {coloursStudentAccess,coloursSteps} from '../services/colours-guided-progress'
import {GUIDED_LEVEL,GUIDED_REVISION,guidedSteps} from '../curriculum/spoken-v2/guided-classroom'
import {COLOURS_LEVEL,coloursDraft} from '../curriculum/spoken-v2/colours-authoring'
import {GuidedLearningMemory} from '../models/GuidedLearningMemory'
import {authorizeMemory,memoryEnabled,memoryOwner,memoryPatternAccepted,memoryTicket,verifyMemoryTicket,advanceMemoryReview} from '../services/guided-learning-memory'
import {adaptiveLearningEnabled,adaptiveMemoryRubric,selectAdaptiveRevision,reviewStage,evaluateAdaptiveRevision,adaptiveRevisionFeedback} from '../services/adaptive-learning'
import {explicitSemanticRepeat} from '../services/semantic-adaptive-retry'
import {voiceMediaLimiter,guidedSchoolVoiceLimiter} from '../middleware/rateLimit'
import {guidedTurnAdmission} from '../services/guided-turn-admission'
import {parseVoiceUpload,type VoiceUploadRequest} from '../middleware/voice-upload'
import {getSpeechProvider} from '../providers/speech'
import {isSupportedVoiceAudioMimeType} from '../schemas/voice.schema'
import {readSpokenNarration} from '../services/spoken-v2-fixed-narration'
import {automaticSpokenLocale,spokenLanguage,spokenPraise,spokenRetry} from '../curriculum/spoken-v2/spoken-language-support'
import {azure,checkProvider} from './spoken-v2-voice-handlers'
import {ApiError} from '../utils/ApiError'
import {catchAsync} from '../utils/catchAsync'
import {ok} from '../utils/ApiResponse'
import type {Request} from 'express'

const router=Router()
router.use((_req,res,next)=>{res.setHeader('Cache-Control','private, no-store');next()})
const body=z.object({stepId:z.string().max(80),ticket:z.string().max(4096).optional(),locale:z.enum(['en','hi','mr']).default('en')}).strict()
function input(value:unknown){const p=body.safeParse(value);if(!p.success)throw ApiError.badRequest('Invalid revision request');return p.data}
async function context(req:Request,unit=req.params.unit){
 if(!memoryEnabled())throw ApiError.notFound('Learning memory disabled')
 if(unit!=='hello'&&unit!=='colours')throw ApiError.notFound()
 const access=unit==='hello'?await guidedAccess(req.auth):await coloursStudentAccess(req.auth)
 const levelId=unit==='hello'?GUIDED_LEVEL:COLOURS_LEVEL,revision=unit==='hello'?GUIDED_REVISION:coloursDraft.revision
 const reviewHash=(unit==='hello'?process.env.TALKORA_GUIDED_PILOT_REVIEW_HASH:process.env.TALKORA_COLOURS_REVIEW_HASH)||''
 const scope=await authorizeMemory(access,levelId,revision,reviewHash,unit)
 const steps=unit==='hello'?guidedSteps:coloursSteps
 const eligible=steps.slice(0,access.cursor).filter(s=>adaptiveMemoryRubric(levelId,revision,s))
 return {access,scope,levelId,revision,eligible}
}
async function item(req:Request,stepId:string){
 const ctx=await context(req),now=new Date()
 const step=ctx.eligible.find(s=>s.id===stepId)
 if(!step)throw ApiError.notFound('Revision item unavailable')
 const row=await GuidedLearningMemory.findOne({scope:ctx.scope.key,stepId,dueAt:{$lte:now},expiresAt:{$gt:now}}).lean()
 if(!row)throw ApiError.notFound('Revision item is not due')
 return {...ctx,row,step}
}
async function readPlan(ctx:Awaited<ReturnType<typeof context>>){
 const now=new Date(),adaptive=adaptiveLearningEnabled()
 const rows=await GuidedLearningMemory.find({scope:ctx.scope.key,stepId:{$in:ctx.eligible.map(s=>s.id)},expiresAt:{$gt:now}}).sort({dueAt:1,_id:1}).limit(adaptive?160:60).lean()
 const describe=(r:typeof rows[number])=>{
  const step=ctx.eligible.find(s=>s.id===r.stepId)!
  return {stepId:r.stepId,question:step.text,cue:step.cue,reviews:r.reviews,dueAt:r.dueAt}
 }
 if(!adaptive)return {due:rows.filter(r=>r.dueAt<=now).slice(0,5).map(describe),nextDueAt:rows.find(r=>r.dueAt>now&&r.dueAt<r.expiresAt)?.dueAt??null,recordedItems:rows.length,mastery:'not-assessed' as const}
 const plan=selectAdaptiveRevision(rows.flatMap(row=>{
  const step=ctx.eligible.find(s=>s.id===row.stepId)
  const rubric=step&&adaptiveMemoryRubric(ctx.levelId,ctx.revision,step)
  return rubric?[{...row,topic:rubric.target,skill:rubric.kind}]:[]
 }),now)
 return {due:plan.selected.map(row=>({...describe(row),skill:row.skill,stage:reviewStage(row.reviews)})),
  nextDueAt:plan.nextDueAt,recordedItems:plan.recordedItems,mastery:plan.mastery,
  adaptive:{version:'adaptive-practice-v1',dueCount:plan.dueCount,counts:plan.counts,recommendation:plan.recommendation}}
}
// The single learner-facing plan exposes only currently authorized units.
// A disabled or unconsented unit has no metadata; unrelated failures still fail closed.
router.get('/plan',catchAsync(async(req,res)=>{
 if(!adaptiveLearningEnabled())throw ApiError.notFound('Adaptive learning disabled')
 const units=[]
 for(const unit of ['hello','colours'] as const){
  try{
   const ctx=await context(req,unit)
   units.push({unit,title:unit==='hello'?'Hello and Me':'Colours',...await readPlan(ctx)})
  }catch(error){
   if(!(error instanceof ApiError)||!['FORBIDDEN','NOT_FOUND'].includes(error.code))throw error
  }
 }
 if(!units.length)throw ApiError.forbidden('Revision is not approved')
 ok(res,{units,mastery:'not-assessed'})
}))
router.get('/:unit',catchAsync(async(req,res)=>{ok(res,await readPlan(await context(req)))}))
router.post('/:unit/prompt',voiceMediaLimiter,guidedSchoolVoiceLimiter,catchAsync(async(req,res)=>{
 const p=input(req.body),ctx=await item(req,p.stepId)
 const audio=await readSpokenNarration(ctx.step.line)
 if(createHash('sha256').update(Buffer.from(audio.audioBase64,'base64')).digest('hex')!==ctx.access.digests.get(ctx.step.line.s3Key))throw ApiError.serviceUnavailable('Revision media review mismatch')
 const fresh=await item(req,p.stepId)
 if(fresh.scope.key!==ctx.scope.key||fresh.row.reviews!==ctx.row.reviews||fresh.row.dueAt.getTime()!==ctx.row.dueAt.getTime())throw ApiError.conflict('Revision changed')
 ok(res,{...audio,question:ctx.step.text,cue:ctx.step.cue,ticket:memoryTicket(ctx.row,ctx.scope,'prompt')})
}))
router.post('/:unit/turn',voiceMediaLimiter,guidedSchoolVoiceLimiter,guidedTurnAdmission,parseVoiceUpload,catchAsync(async(req,res)=>{
 const upload=req as VoiceUploadRequest,fields=upload.voiceFields||{},p=input({stepId:fields.stepId,ticket:fields.ticket,locale:fields.locale})
 const ctx=await item(req,p.stepId)
 verifyMemoryTicket(p.ticket,ctx.row,ctx.scope,'prompt')
 const file=upload.voiceFile,durationMs=Number(fields.durationMs)
 if(!file||!file.size||file.size>4*1024*1024||!isSupportedVoiceAudioMimeType(file.mimetype)||!Number.isFinite(durationMs)||durationMs<250||durationMs>12000)throw ApiError.badRequest('Invalid revision recording')
 checkProvider()
 const abort=new AbortController();res.once('close',()=>{if(!res.writableEnded)abort.abort()})
 const provider=getSpeechProvider()
 if(provider.name!=='sarvam')throw ApiError.serviceUnavailable('Sarvam required')
 const result=await provider.transcribe({audioBase64:file.buffer.toString('base64'),mimeType:file.mimetype,durationMs,detectLanguage:true,signal:abort.signal})
 if(res.destroyed||abort.signal.aborted)return
 if(!result.available)throw ApiError.provider('Speech recognition unavailable')
 const adaptive=adaptiveLearningEnabled()?await evaluateAdaptiveRevision(ctx.levelId,ctx.revision,ctx.step,result.transcript,ctx.access.actor,abort.signal):null
 if(res.destroyed||abort.signal.aborted)return
 const accepted=adaptive?adaptive.accepted:memoryPatternAccepted(ctx.levelId,ctx.revision,ctx.step,result.transcript)
 const locale=accepted?'en':automaticSpokenLocale(result.transcript,result.languageCode,p.locale)
 const support=adaptive?adaptiveRevisionFeedback(adaptive,locale,explicitSemanticRepeat(result.transcript)):null
 const message=support?.message??(accepted?spokenPraise(locale):spokenRetry(locale)),language=spokenLanguage(locale)
 const audio=await azure(message,language,abort.signal)
 if(res.destroyed||abort.signal.aborted)return
 const fresh=await item(req,p.stepId)
 verifyMemoryTicket(p.ticket,fresh.row,fresh.scope,'prompt')
 ok(res,{...audio,message,language,accepted,retry:!accepted,...(adaptive?{evaluationSource:adaptive.source,verdict:adaptive.verdict,...(support?{retryStrategy:support.strategy}:{})}:{}),...(accepted?{ticket:memoryTicket(fresh.row,fresh.scope,'accepted')}:{})})
}))
router.post('/:unit/ack',catchAsync(async(req,res)=>{
 const p=input(req.body),ctx=await item(req,p.stepId)
 verifyMemoryTicket(p.ticket,ctx.row,ctx.scope,'accepted')
 ok(res,await advanceMemoryReview(ctx.row,ctx.scope))
}))
// Privacy deletion is available even while the new feature is disabled.
router.delete('/',catchAsync(async(req,res)=>{
 await GuidedLearningMemory.deleteMany({owner:memoryOwner(req.auth)})
 ok(res,{deleted:true})
}))
export default router
