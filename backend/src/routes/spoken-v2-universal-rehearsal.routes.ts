import {Router} from 'express'
import {z} from 'zod'
import {draftPracticeEnabled,draftPracticeUnit,draftPracticeRow,draftSemanticStep} from '../curriculum/spoken-v2/universal-draft-practice'
import {evaluateUniversalAnswer,universalSemanticEnabled} from '../services/universal-semantic-answer'
import {draftPracticeHint,draftRehearsalFeedback,draftQwenEncouragement} from '../services/universal-draft-rehearsal'
import {checkSemanticCapabilities,REQUIRED_SEMANTIC_EVALUATION_POLICY} from '../services/semantic-capabilities'
import {issueTeacherContext,readTeacherContext} from '../services/teacher-turn-context'
import {checkProvider,azure} from './spoken-v2-voice-handlers'
import {spokenLanguage} from '../curriculum/spoken-v2/spoken-language-support'
import {voiceMediaLimiter} from '../middleware/rateLimit'
import {parseVoiceUpload,type VoiceUploadRequest} from '../middleware/voice-upload'
import {isSupportedVoiceAudioMimeType} from '../schemas/voice.schema'
import {getSpeechProvider} from '../providers/speech'
import {catchAsync} from '../utils/catchAsync'
import {ApiError} from '../utils/ApiError'
import {ok} from '../utils/ApiResponse'

const router=Router()
// This router is mounted ONLY below authenticated TEACHER/SCHOOL_ADMIN routes.
// No database writes, student identities, evidence persistence or progress receipts.
router.use((_req,res,next)=>{
 res.setHeader('Cache-Control','no-store')
 if(!draftPracticeEnabled()||!universalSemanticEnabled()||process.env.TALKORA_GUIDED_QWEN_ENABLED!=='true')
  return next(ApiError.notFound())
 next()
})
const schema=z.object({sessionId:z.string().regex(/^spoken-v2-g(?:0[1-9]|10)-l(?:0[1-9]|10)-draft-s\d{2}$/),locale:z.enum(['en','hi','mr'])}).strict()
function parse(input:unknown){
 const validated=schema.safeParse(input)
 if(!validated.success)throw ApiError.badRequest('Invalid draft practice request')
 const {sessionId,locale}=validated.data,row=draftPracticeRow(sessionId)
 if(!row)throw ApiError.notFound()
 return {row,sessionId,locale}
}
router.get('/plan/:address',catchAsync(async(req,res)=>{
 const rows=draftPracticeUnit(String(req.params.address))
 if(!rows.length)throw ApiError.notFound()
 ok(res,{title:rows[0].title,steps:rows.map(r=>({id:r.stepId,question:r.question,skill:r.skill})),audience:'staff-draft',studentReleaseCertified:false})
}))
router.get('/availability',catchAsync(async(_req,res)=>{
 checkProvider()
 const capabilities=await checkSemanticCapabilities(REQUIRED_SEMANTIC_EVALUATION_POLICY)
 ok(res,{available:capabilities.passed,providerMissing:false})
}))
router.post('/prompt',voiceMediaLimiter,catchAsync(async(req,res)=>{
 const {row,sessionId,locale}=parse(req.body)
 checkProvider()
 const abort=new AbortController()
 res.once('close',()=>{if(!res.writableEnded)abort.abort()})
 const scope={activity:row.lessonId,step:sessionId,authorization:req.headers.authorization||'',promptTicket:locale}
 const ticket=issueTeacherContext(scope,{kind:'practice',topic:sessionId,attempts:0},[sessionId])
 if(!ticket)throw ApiError.forbidden()
 const text=locale==='en'?row.question:draftPracticeHint(row,locale)
 const audio=await azure(text,spokenLanguage(locale),abort.signal,locale==='en'?undefined:row.question)
 if(!res.destroyed&&!abort.signal.aborted)ok(res,{...audio,text:locale==='en'?text:text+' '+row.question,ticket,listenAfter:true})
}))
router.post('/turn',voiceMediaLimiter,parseVoiceUpload,catchAsync(async(req,res)=>{
 const upload=req as VoiceUploadRequest,fields=upload.voiceFields||{}
 const {row,sessionId,locale}=parse({sessionId:fields.sessionId,locale:fields.locale})
 const scope={activity:row.lessonId,step:sessionId,authorization:req.headers.authorization||'',promptTicket:locale}
 const initial=readTeacherContext(scope,fields.ticket,[sessionId])
 const continued=fields.teacherContext?readTeacherContext(scope,fields.teacherContext,[sessionId]):initial
 if(!initial||initial.attempts!==0||!continued||continued.attempts>=3)throw ApiError.forbidden()
 checkProvider()
 const file=upload.voiceFile,durationMs=Number(fields.durationMs)
 if(!file||!file.size||file.size>4*1024*1024||!isSupportedVoiceAudioMimeType(file.mimetype)||!Number.isFinite(durationMs)||durationMs<250||durationMs>12000)
  throw ApiError.badRequest('Invalid draft recording')
 const abort=new AbortController()
 res.once('close',()=>{if(!res.writableEnded)abort.abort()})
 const provider=getSpeechProvider()
 if(provider.name!=='sarvam')throw ApiError.serviceUnavailable('Sarvam is required')
 const result=await provider.transcribe({audioBase64:file.buffer.toString('base64'),mimeType:file.mimetype,durationMs,signal:abort.signal,detectLanguage:true})
 if(res.destroyed||abort.signal.aborted)return
 if(!result.available)throw ApiError.provider('Speech recognition unavailable')
 const heard=!!result.transcript?.trim()
 const decision=heard?await evaluateUniversalAnswer(row.lessonId,row.revision,draftSemanticStep(row),result.transcript,abort.signal,undefined,true):null
 if(res.destroyed||abort.signal.aborted)return
 const attempts=continued.attempts+1,feedback=draftRehearsalFeedback(row,locale,heard,decision,attempts)
 const coach=decision?.source==='QWEN_SEMANTIC'?await draftQwenEncouragement(row,locale,feedback.advance,abort.signal).catch(()=>null):null
 if(res.destroyed||abort.signal.aborted)return
 const message=coach?coach+' '+feedback.message:feedback.message
 const englishReturn=feedback.englishReturn
 const spoken=locale==='en'&&englishReturn?message+' '+englishReturn:message
 const audio=await azure(spoken,spokenLanguage(locale),abort.signal,locale!=='en'&&englishReturn?englishReturn:undefined)
 const teacherContext=feedback.retry&&attempts<3?issueTeacherContext(scope,{kind:'practice',topic:sessionId,attempts},[sessionId]):undefined
 if(!res.destroyed&&!abort.signal.aborted)ok(res,{...feedback,message,teachingSource:coach?'QWEN':'AUTHORED',...audio,language:spokenLanguage(locale),teacherContext})
}))
export default router
