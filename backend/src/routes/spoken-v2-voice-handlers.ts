import { Router } from 'express'
import { z } from 'zod'
import { voiceMediaLimiter } from '../middleware/rateLimit'
import { parseVoiceUpload, type VoiceUploadRequest } from '../middleware/voice-upload'
import { catchAsync } from '../utils/catchAsync'
import { ApiError } from '../utils/ApiError'
import { ok } from '../utils/ApiResponse'
import { env } from '../config/env'
import { getSpeechProvider } from '../providers/speech'
import { AzureVoiceProvider } from '../providers/voice/AzureVoiceProvider'
import { isSupportedVoiceAudioMimeType } from '../schemas/voice.schema'
import { guidedResponseAccepted } from '../curriculum/spoken-v2/guided-response'
import { teachingFeedback,adaptiveTeachingFeedback,teachingSpeechLocale } from '../curriculum/spoken-v2/teaching-feedback'
import { spokenTeachingRegistry,teachingNarrationLine } from '../curriculum/spoken-v2/teaching-registry'
import { spokenPreviewCoach } from '../services/spoken-v2-preview-coach'
import { readSpokenNarration } from '../services/spoken-v2-fixed-narration'

import { resolveTeachingAccess,recordTeachingPractice } from '../services/spoken-v2-teaching-access'
const router=Router()
const request=z.object({sessionId:z.string().regex(/^spoken-v2-g01-l\d{2}-s\d{2}$/),locale:z.enum(['en','mr','hi'])}).strict()
function parse(body:unknown){
 const parsed=request.safeParse(body)
 if(!parsed.success)throw ApiError.badRequest('Invalid story preview request')
 const session=spokenTeachingRegistry.getSession(parsed.data.sessionId)
 if(!session)throw ApiError.notFound()
 return {...parsed.data,session}
}
function checkProvider(){
 if(env.speechProvider!=='sarvam'||env.sarvamSttModel!=='saaras:v4'||!env.sarvamApiKey.trim()||!process.env.AZURE_SPEECH_KEY?.trim())throw ApiError.serviceUnavailable('Sarvam v4 and Azure must be configured for the preview')
}
async function azure(text:string,language:string,signal:AbortSignal,englishReturn?:string){
 const stream=await new AzureVoiceProvider().synthesizeStream(text,{conversation:true,class1Lesson:true,language,persistent:true,signal,...(englishReturn?{englishReturn}:{})})
 const reader=stream.body.getReader()
 const chunks:Uint8Array[]=[]
 let total=0
 try{
  while(true){const part=await reader.read();if(part.done)break;total+=part.value.byteLength;if(total>2*1024*1024)throw ApiError.provider('Preview audio too large');chunks.push(part.value)}
 }finally{await reader.cancel().catch(()=>undefined);reader.releaseLock()}
 if(!total||!['audio/mpeg','audio/wav'].includes(stream.contentType))throw ApiError.provider('Invalid preview audio')
 return {audioBase64:Buffer.concat(chunks).toString('base64'),contentType:stream.contentType,provider:stream.provider}
}
router.get('/availability',catchAsync(async(_req,res)=>{checkProvider();res.setHeader('Cache-Control','no-store');ok(res,{available:true})}))
router.post('/prompt',voiceMediaLimiter,catchAsync(async(req,res)=>{
 const {session}=parse(req.body)
 const access=await resolveTeachingAccess(session,req.auth)
 if(res.destroyed)return
 checkProvider()
 const abort=new AbortController()
 res.once('close',()=>{if(!res.writableEnded)abort.abort()})
 const line=teachingNarrationLine(session,access.audience)
 if(!line)throw ApiError.serviceUnavailable('Fixed Priya narration is not ready')
 const audio=await readSpokenNarration(line)
 if(!res.destroyed&&!abort.signal.aborted){res.setHeader('Cache-Control','no-store');ok(res,audio)}
}))
// Silence is handled without uploading empty audio or writing practice.
router.post('/retry',voiceMediaLimiter,catchAsync(async(req,res)=>{
 const {session}=parse(req.body)
 const access=await resolveTeachingAccess(session,req.auth)
 if(access.audience!=='published')throw ApiError.forbidden('Student retry only')
 if(res.destroyed)return
 checkProvider()
 const abort=new AbortController()
 res.once('close',()=>{if(!res.writableEnded)abort.abort()})
 const message='Take your time. Try saying it again.'
 const audio=await azure(message,'en-IN',abort.signal)
 if(!res.destroyed&&!abort.signal.aborted){res.setHeader('Cache-Control','no-store');ok(res,{message,language:'en-IN',heard:false,retry:true,...audio})}
}))
router.post('/turn',voiceMediaLimiter,parseVoiceUpload,catchAsync(async(req,res)=>{
 const upload=req as VoiceUploadRequest
 const fields=upload.voiceFields||{}
 const {sessionId,locale,session}=parse({sessionId:fields.sessionId,locale:fields.locale})
 const access=await resolveTeachingAccess(session,req.auth)
 if(res.destroyed)return
 checkProvider()
 const file=upload.voiceFile
 const durationMs=Number(fields.durationMs)
 if(!file||!file.size||file.size>4*1024*1024||!isSupportedVoiceAudioMimeType(file.mimetype)||!Number.isFinite(durationMs)||durationMs<250||durationMs>12000)throw ApiError.badRequest('Invalid preview recording')
 const abort=new AbortController()
 res.once('close',()=>{if(!res.writableEnded)abort.abort()})
 const provider=getSpeechProvider()
 if(provider.name!=='sarvam')throw ApiError.serviceUnavailable('Sarvam is required')
 const published=access.audience==='published'
 const result=await provider.transcribe({audioBase64:file.buffer.toString('base64'),mimeType:file.mimetype,durationMs,...(published?{detectLanguage:true}:{})})
 if(res.destroyed||abort.signal.aborted)return
 if(!result.available)throw ApiError.provider('Speech recognition unavailable')
 const baseFeedback=published?adaptiveTeachingFeedback(session.prompt,result.transcript,result.languageCode):{...teachingFeedback(session.prompt,result.transcript,locale),coachingLocale:locale,englishReturn:''}
 const guided=published&&fields.guided==='1'
 const accepted=guided&&baseFeedback.heard&&baseFeedback.coachingLocale==='en'&&guidedResponseAccepted(session.prompt,result.transcript)
 const feedback=guided?{...baseFeedback,retry:!accepted,message:accepted?'Well done!':baseFeedback.coachingLocale!=='en'?baseFeedback.message:session.prompt.independent?'Take your time. Try once more.':"Let's try again. "+(session.prompt.model??session.prompt.question)}:baseFeedback
 const coachingLocale=feedback.retry?feedback.coachingLocale:'en'
 // Student practice never awards mastery; independent tasks receive no model help.
 const coached=feedback.heard?await spokenPreviewCoach(sessionId,coachingLocale,feedback.retry,abort.signal,access.audience):null
 if(res.destroyed||abort.signal.aborted)return
 // Native-language coaching must retain an authored lesson bridge even if Qwen is offline or returns the wrong script.
 const nativeBridge=published&&!!feedback.englishReturn
 const usableCoach=coached&&(!nativeBridge||teachingSpeechLocale(coached,undefined)===coachingLocale)?coached:null
 const message=nativeBridge?(usableCoach?usableCoach+' '+feedback.message:feedback.message):guided?(accepted?feedback.message:usableCoach?usableCoach+' '+feedback.message:feedback.message):usableCoach||feedback.message
 const audio=await azure(message,feedback.language,abort.signal,feedback.englishReturn||undefined)
 const practice=published&&feedback.heard&&(!guided||accepted)&&!abort.signal.aborted&&!res.destroyed?await recordTeachingPractice(access):undefined
 if(!res.destroyed){res.setHeader('Cache-Control','no-store');ok(res,{...feedback,...(guided?{advance:accepted&&!!practice}:{}),message,teachingSource:usableCoach?'QWEN':'AUTHORED',...audio,...(practice?{practice}: {})})}
}))
export default router
