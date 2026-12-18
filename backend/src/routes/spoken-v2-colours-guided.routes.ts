import {Router} from 'express'
import {z} from 'zod'
import {voiceMediaLimiter,guidedSchoolVoiceLimiter} from '../middleware/rateLimit'
import {guidedTurnAdmission} from '../services/guided-turn-admission'
import {parseVoiceUpload,type VoiceUploadRequest} from '../middleware/voice-upload'
import {catchAsync} from '../utils/catchAsync'
import {ApiError} from '../utils/ApiError'
import {ok} from '../utils/ApiResponse'
import {getSpeechProvider} from '../providers/speech'
import {isSupportedVoiceAudioMimeType} from '../schemas/voice.schema'
import {adaptiveSemanticRetry} from '../services/semantic-adaptive-retry'
import {evaluateUniversalAnswer,universalSemanticEnabled,registeredRubric} from '../services/universal-semantic-answer'
import {semanticMode} from '../services/semantic-answer-evaluator'
import {classifyColoursAttempt,coloursDraft,COLOURS_LEVEL} from '../curriculum/spoken-v2/colours-authoring'
import {automaticSpokenLocale,spokenLanguage,spokenPraise,spokenRetry} from '../curriculum/spoken-v2/spoken-language-support'
import {coloursBrainEncouragement} from '../services/colours-brain-encouragement'
import {coloursStudentAccess,requireColoursStep,verifyColoursAudio,acknowledgeColours} from '../services/colours-guided-progress'
import {guidedTicket,verifyGuidedTicket,guidedPilotEligible} from '../services/guided-classroom-access'
import {readSpokenNarration} from '../services/spoken-v2-fixed-narration'
import {azure,checkProvider} from './spoken-v2-voice-handlers'
const router=Router()
const schema=z.object({sessionId:z.string().max(80),locale:z.enum(['en','hi','mr']),ticket:z.string().max(4096).optional()}).strict()
function input(body:unknown){const p=schema.safeParse(body);if(!p.success)throw ApiError.badRequest('Invalid teaching request');return p.data}
router.use((_req,res,next)=>{res.setHeader('Cache-Control','no-store');next()})
router.get('/availability',catchAsync(async(req,res)=>{
 const access=await coloursStudentAccess(req.auth);checkProvider()
 ok(res,{available:true,classroomMode:'guided',guidedState:access.state,conversationConfigured:process.env.TALKORA_COLOURS_QWEN_ENABLED==='true'&&process.env.TALKORA_TEACHER_CONTRACT_V2==='true',guidedRealtime:false,guidedProgressive:false})
}))
router.post('/guided/prompt',voiceMediaLimiter,guidedSchoolVoiceLimiter,catchAsync(async(req,res)=>{
 const p=input(req.body),access=await coloursStudentAccess(req.auth),step=requireColoursStep(access,p.sessionId)
 checkProvider()
 const abort=new AbortController();res.once('close',()=>{if(!res.writableEnded)abort.abort()})
 const audio=await readSpokenNarration(step.line)
 verifyColoursAudio(access,audio.audioBase64)
 const supportText=p.locale==='en'?null:step.localized[p.locale]
 const support=supportText?await azure(supportText,spokenLanguage(p.locale),abort.signal):null
 if(!res.destroyed&&!abort.signal.aborted)ok(res,{...audio,listenAfter:step.listenAfter,ticket:guidedTicket(access,step.listenAfter?'prompt':'taught'),...(support&&supportText?{support:{...support,text:supportText,language:spokenLanguage(p.locale)}}:{})})
}))
router.post('/guided/ack',catchAsync(async(req,res)=>{
 const p=input(req.body),access=await coloursStudentAccess(req.auth)
 ok(res,await acknowledgeColours(access,p.sessionId,p.ticket))
}))
router.post('/guided/retry',voiceMediaLimiter,guidedSchoolVoiceLimiter,catchAsync(async(req,res)=>{
 const p=input(req.body),access=await coloursStudentAccess(req.auth),step=requireColoursStep(access,p.sessionId)
 if(!step.listenAfter)throw ApiError.badRequest('No speaking task')
 verifyGuidedTicket(access,p.ticket,['prompt']);checkProvider()
 const abort=new AbortController();res.once('close',()=>{if(!res.writableEnded)abort.abort()})
 const message=spokenRetry(p.locale),language=spokenLanguage(p.locale),audio=await azure(message,language,abort.signal)
 if(!res.destroyed&&!abort.signal.aborted)ok(res,{...audio,message,language,heard:false,retry:true,advance:false})
}))
router.post('/guided/turn',voiceMediaLimiter,guidedSchoolVoiceLimiter,guidedTurnAdmission,parseVoiceUpload,catchAsync(async(req,res)=>{
 const upload=req as VoiceUploadRequest,fields=upload.voiceFields||{}
 const p=input({sessionId:fields.sessionId,locale:fields.locale,ticket:fields.ticket})
 const access=await coloursStudentAccess(req.auth),step=requireColoursStep(access,p.sessionId)
 if(!step.listenAfter)throw ApiError.badRequest('No speaking task')
 verifyGuidedTicket(access,p.ticket,['prompt']);checkProvider()
 const file=upload.voiceFile,durationMs=Number(fields.durationMs)
 if(!file||!file.size||file.size>4*1024*1024||!isSupportedVoiceAudioMimeType(file.mimetype)||!Number.isFinite(durationMs)||durationMs<250||durationMs>12000)throw ApiError.badRequest('Invalid recording')
 const abort=new AbortController();res.once('close',()=>{if(!res.writableEnded)abort.abort()})
 const provider=getSpeechProvider()
 if(provider.name!=='sarvam')throw ApiError.serviceUnavailable('Sarvam is required')
 const result=await provider.transcribe({audioBase64:file.buffer.toString('base64'),mimeType:file.mimetype,durationMs,detectLanguage:true})
 if(res.destroyed||abort.signal.aborted)return
 if(!result.available)throw ApiError.provider('Speech recognition unavailable')
 const category=classifyColoursAttempt(step,result.transcript)
 const semantic=category==='retry'&&universalSemanticEnabled()&&guidedPilotEligible(req.auth)
  ?await evaluateUniversalAnswer(COLOURS_LEVEL,coloursDraft.revision,step,result.transcript,abort.signal):null
 if(res.destroyed||abort.signal.aborted)return
 const accepted=category==='accepted'||(semanticMode()==='approve'&&semantic?.verdict==='match')
 const evaluationSource=category==='accepted'?'RULE':accepted?semantic?.source:'RETRY'
 const locale=accepted?'en':automaticSpokenLocale(result.transcript,result.languageCode,p.locale)
 const adaptive=adaptiveSemanticRetry(registeredRubric(COLOURS_LEVEL,coloursDraft.revision,step),semantic?.verdict,locale,accepted,step.independent)
 const coached=adaptive||category==='silence'?null:await coloursBrainEncouragement(step.id,accepted,locale,abort.signal)
 if(res.destroyed||abort.signal.aborted)return
 const message=adaptive?adaptive.message+' '+step.localized[locale]:(coached??(accepted?spokenPraise(locale):spokenRetry(locale)))+(!accepted&&!step.independent&&category!=='silence'?' '+step.localized[locale]:'')
 const language=spokenLanguage(locale),audio=await azure(message,language,abort.signal)
 if(res.destroyed||abort.signal.aborted)return
 // Recheck grant and exact cursor before issuing evidence; only playback ACK advances.
 const current=await coloursStudentAccess(req.auth)
 if(current.id!==access.id||current.cursor!==access.cursor)throw ApiError.conflict('Teaching step changed')
 if(!res.destroyed&&!abort.signal.aborted)ok(res,{...audio,message,language,heard:category!=='silence',retry:!accepted,advance:accepted,evaluationSource,...(adaptive?{retryStrategy:adaptive.strategy}:{}),teachingSource:coached?'QWEN':'AUTHORED',...(accepted?{ticket:guidedTicket(access,'accepted')}:{})})
}))
export default router

