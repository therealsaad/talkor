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
import { helloPreviewPrompt,helloPreviewFeedback,helloAdaptiveFeedback,helloSpeechLocale } from '../curriculum/spoken-v2/hello-preview'
import { spokenPreviewCoach } from '../services/spoken-v2-preview-coach'
import { readHelloNarration } from '../services/spoken-v2-fixed-narration'

import { publishedHelloForStudent,recordHelloPractice } from '../services/spoken-v2-release'
const router=Router()
const request=z.object({sessionId:z.string().regex(/^spoken-v2-g01-l01-s(?:0[1-9]|1[0-6])$/),locale:z.enum(['en','mr','hi'])}).strict()
function parse(body:unknown){
 const parsed=request.safeParse(body)
 if(!parsed.success)throw ApiError.badRequest('Invalid story preview request')
 const prompt=helloPreviewPrompt(parsed.data.sessionId)
 if(!prompt)throw ApiError.notFound()
 return {...parsed.data,prompt}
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
 checkProvider()
 const {prompt}=parse(req.body)
 const abort=new AbortController()
 res.once('close',()=>{if(!res.writableEnded)abort.abort()})
 const audio=await readHelloNarration(prompt.id,req.auth?.role==='STUDENT'?'v2':undefined)
 if(!res.destroyed&&!abort.signal.aborted){res.setHeader('Cache-Control','no-store');ok(res,audio)}
}))
router.post('/turn',voiceMediaLimiter,parseVoiceUpload,catchAsync(async(req,res)=>{
 checkProvider()
 const upload=req as VoiceUploadRequest
 const fields=upload.voiceFields||{}
 const {sessionId,locale}=parse({sessionId:fields.sessionId,locale:fields.locale})
 const file=upload.voiceFile
 const durationMs=Number(fields.durationMs)
 if(!file||!file.size||file.size>4*1024*1024||!isSupportedVoiceAudioMimeType(file.mimetype)||!Number.isFinite(durationMs)||durationMs<250||durationMs>12000)throw ApiError.badRequest('Invalid preview recording')
 const abort=new AbortController()
 res.once('close',()=>{if(!res.writableEnded)abort.abort()})
 const provider=getSpeechProvider()
 if(provider.name!=='sarvam')throw ApiError.serviceUnavailable('Sarvam is required')
 const published=req.auth?.role==='STUDENT'
 const result=await provider.transcribe({audioBase64:file.buffer.toString('base64'),mimeType:file.mimetype,durationMs,...(published?{detectLanguage:true}:{})})
 if(res.destroyed||abort.signal.aborted)return
 if(!result.available)throw ApiError.provider('Speech recognition unavailable')
 const feedback=published?helloAdaptiveFeedback(sessionId,result.transcript,result.languageCode):{...helloPreviewFeedback(sessionId,result.transcript,locale),coachingLocale:locale,englishReturn:''}
 const coachingLocale=feedback.retry?feedback.coachingLocale:'en'
 // Student practice never awards mastery; independent tasks receive no model help.
 const coached=feedback.heard?await spokenPreviewCoach(sessionId,coachingLocale,feedback.retry,abort.signal,req.auth?.role==='STUDENT'?'published':'staff'):null
 if(res.destroyed||abort.signal.aborted)return
 // Native-language coaching must retain an authored lesson bridge even if Qwen is offline or returns the wrong script.
 const nativeBridge=published&&!!feedback.englishReturn
 const usableCoach=coached&&(!nativeBridge||helloSpeechLocale(coached,undefined)===coachingLocale)?coached:null
 const message=nativeBridge?(usableCoach?usableCoach+' '+feedback.message:feedback.message):usableCoach||feedback.message
 const audio=await azure(message,feedback.language,abort.signal,feedback.englishReturn||undefined)
 let practice:Awaited<ReturnType<typeof recordHelloPractice>>|undefined
 if(req.auth?.role==='STUDENT'&&feedback.heard&&!abort.signal.aborted&&!res.destroyed){
  const release=await publishedHelloForStudent(req.auth.id,req.auth.schoolId)
  if(!release)throw ApiError.forbidden('Lesson is no longer published')
  practice=await recordHelloPractice(req.auth.id,release,sessionId)
 }
 if(!res.destroyed){res.setHeader('Cache-Control','no-store');ok(res,{...feedback,message,teachingSource:usableCoach?'QWEN':'AUTHORED',...audio,...(practice?{practice}: {})})}
}))
export default router
