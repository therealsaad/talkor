import {Router} from 'express'
import {z} from 'zod'
import {authenticate,requireRole} from '../middleware/auth'
import {voiceMediaLimiter} from '../middleware/rateLimit'
import {parseVoiceUpload,type VoiceUploadRequest} from '../middleware/voice-upload'
import {catchAsync} from '../utils/catchAsync'
import {ApiError} from '../utils/ApiError'
import {ok} from '../utils/ApiResponse'
import {getSpeechProvider} from '../providers/speech'
import {isSupportedVoiceAudioMimeType} from '../schemas/voice.schema'
import {coloursDraft,classifyColoursAttempt} from '../curriculum/spoken-v2/colours-authoring'
import {automaticSpokenLocale,spokenLanguage,spokenPraise,spokenRetry} from '../curriculum/spoken-v2/spoken-language-support'
import {coloursBrainEncouragement} from '../services/colours-brain-encouragement'
import {azure,checkProvider} from './spoken-v2-voice-handlers'

const router=Router()
// Deliberately a staff-only rehearsal, never mounted on the student router.
// Second flag controls paid provider use; no learner data or practice writes.
router.use(authenticate,requireRole('TEACHER','SCHOOL_ADMIN'))
router.use((_req,_res,next)=>{
 if(process.env.TALKORA_COLOURS_STAFF_REHEARSAL_ENABLED!=='true')return next(ApiError.notFound())
 next()
})
const turns=coloursDraft.sessions.flatMap(s=>s.turns.map(t=>({turn:t,sessionId:s.sessionId,independent:s.independent||s.recall})))
const input=z.object({sessionId:z.string().regex(/^spoken-v2-g01-l02-s(?:0[1-9]|1[0-6])-t\d{2}$/),locale:z.enum(['en','hi','mr'])}).strict()
function parse(body:unknown){
 const p=input.safeParse(body)
 if(!p.success)throw ApiError.badRequest('Invalid Colours rehearsal request')
 const found=turns.find(x=>x.turn.id===p.data.sessionId)
 if(!found)throw ApiError.notFound()
 return {...found,locale:p.data.locale}
}
router.get('/availability',catchAsync(async(_req,res)=>{
 checkProvider()
 res.setHeader('Cache-Control','no-store')
 ok(res,{available:true,classroomMode:'legacy',conversationConfigured:process.env.TALKORA_COLOURS_QWEN_ENABLED==='true'&&process.env.TALKORA_TEACHER_CONTRACT_V2==='true'})
}))
router.get('/plan',catchAsync(async(_req,res)=>{
 res.setHeader('Cache-Control','no-store')
 ok(res,{revision:coloursDraft.revision,turns:turns.map(({turn,sessionId,independent})=>({id:turn.id,sessionId,kind:turn.kind,cue:turn.cue,gesture:turn.gesture,listenAfter:turn.listenAfter,independent}))})
}))
router.post('/prompt',voiceMediaLimiter,catchAsync(async(req,res)=>{
 const {turn,locale}=parse(req.body)
 checkProvider()
 const abort=new AbortController()
 res.once('close',()=>{if(!res.writableEnded)abort.abort()})
 // Staff live sample, NOT reviewed Priya fixed narration. English model stays English.
 const supportText=locale==='en'?null:turn.localized[locale]
 const support=supportText?await azure(supportText,spokenLanguage(locale),abort.signal):null
 if(abort.signal.aborted||res.destroyed)return
 const audio=await azure(turn.text,'en-IN',abort.signal)
 if(!res.destroyed&&!abort.signal.aborted){
  res.setHeader('Cache-Control','no-store')
  ok(res,{...audio,text:turn.text,listenAfter:turn.listenAfter,...(support&&supportText?{support:{...support,text:supportText,language:spokenLanguage(locale)}}:{})})
 }
}))
router.post('/turn',voiceMediaLimiter,parseVoiceUpload,catchAsync(async(req,res)=>{
 const upload=req as VoiceUploadRequest,fields=upload.voiceFields||{}
 const {turn,locale,independent}=parse({sessionId:fields.sessionId,locale:fields.locale})
 if(!turn.listenAfter)throw ApiError.badRequest('This teaching step does not request speech')
 checkProvider()
 const file=upload.voiceFile,durationMs=Number(fields.durationMs)
 if(!file||!file.size||file.size>4*1024*1024||!isSupportedVoiceAudioMimeType(file.mimetype)||!Number.isFinite(durationMs)||durationMs<250||durationMs>12000)throw ApiError.badRequest('Invalid rehearsal recording')
 const abort=new AbortController()
 res.once('close',()=>{if(!res.writableEnded)abort.abort()})
 const provider=getSpeechProvider()
 if(provider.name!=='sarvam')throw ApiError.serviceUnavailable('Sarvam is required')
 const result=await provider.transcribe({audioBase64:file.buffer.toString('base64'),mimeType:file.mimetype,durationMs,detectLanguage:true})
 if(res.destroyed||abort.signal.aborted)return
 if(!result.available)throw ApiError.provider('Speech recognition unavailable')
 const category=classifyColoursAttempt(turn,result.transcript)
 const accepted=category==='accepted'
 const observed=accepted?'en':automaticSpokenLocale(result.transcript,result.languageCode,locale)
 const language=spokenLanguage(observed)
 const coached=category!=='silence'?await coloursBrainEncouragement(turn.id,accepted,observed,abort.signal):null
 if(res.destroyed||abort.signal.aborted)return
 const message=(coached??(accepted?spokenPraise(observed):spokenRetry(observed)))+(!accepted&&!independent&&category!=='silence'?' '+turn.localized[observed]:'')
 const audio=await azure(message,language,abort.signal)
 if(!res.destroyed&&!abort.signal.aborted){
  res.setHeader('Cache-Control','no-store')
  ok(res,{...audio,message,language,heard:category!=='silence',retry:!accepted,teachingSource:coached?'QWEN':'AUTHORED',englishReturn:''})
 }
}))
export default router
