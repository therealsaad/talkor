import { directionsId, directionsFeedback } from '../curriculum/spoken-v2/directions'
import { retellingId, retellingFeedback, retellingNarration } from '../curriculum/spoken-v2/retelling'
import { marketId, marketFeedback, marketNarration } from '../curriculum/spoken-v2/market'
import marketCards from '../curriculum/spoken-v2/market.json'
import {authorizeReviewVoice,reviewVoiceRuntimeEnabled,reviewRealtimeEnabled,reviewProgressiveEnabled} from '../services/review-voice-transport'
import {intelligenceEnabled,scopedMeaningQuestion} from '../services/semantic-intelligence'
import { directionsPractice, likesPractice, retellingPractice, marketPractice } from '../services/likes-practice'
import { likesId, likesFeedback, LIKES_SEMANTIC_REVISION } from '../curriculum/spoken-v2/likes'
import { toysId, toyFeedback } from '../curriculum/spoken-v2/toys-and-play'
import {homePractice,toysPractice,homeReplayPractice,toysReplayPractice} from '../services/my-home-practice'
import { homeFeedback, homeId, homeNarration, sentenceFeedback } from '../curriculum/spoken-v2/my-home'
import {checkReviewTurn,reviewReceipt,retryGreeting} from '../services/greetings-review'
import { Router } from 'express'
import {once} from 'node:events'
import {personalizedPractice,explicitPracticeHelp,practiceHelp,practiceRetry,practiceAcknowledgement} from '../services/personalized-practice'
import {semanticSchoolRolloutAllowed} from '../services/semantic-school-rollout'
import {rememberAcknowledgedStep} from '../services/guided-learning-memory'
import {adaptiveSemanticRetry,semanticHelpIntent,semanticTaskHelp} from '../services/semantic-adaptive-retry'
import {fastSemanticFeedback} from '../services/guided-fast-semantic-feedback'
import {evaluateUniversalAnswer,universalSemanticEnabled,registeredRubric,registeredLessonWideRubric,registeredValidationRubric,semanticDecisionPath} from '../services/universal-semantic-answer'
import {reviewedStaffSemanticDecision,reviewedStudentSemanticDecision,reviewedStaffSemanticStep} from '../services/class2-semantic-staff'
import {reviewedStaffEncouragement} from '../services/reviewed-staff-encouragement'
import {qwenFirstApplies,evaluateQwenFirstAnswer,resolveQwenFirstDecision} from '../services/qwen-first-validation'
import {requestSemanticVerdict,semanticMode} from '../services/semantic-answer-evaluator'
import {guidedTurnAdmission} from '../services/guided-turn-admission'
import {guidedProgressiveEnabled,guidedProgressiveReplies,withGuidedProgressiveReply} from '../services/guided-progressive-reply'
import { z } from 'zod'
import { voiceMediaLimiter,guidedSchoolVoiceLimiter } from '../middleware/rateLimit'
import { parseVoiceUpload, type VoiceUploadRequest } from '../middleware/voice-upload'
import { catchAsync } from '../utils/catchAsync'
import { ApiError } from '../utils/ApiError'
import { ok } from '../utils/ApiResponse'
import { env } from '../config/env'
import { getSpeechProvider } from '../providers/speech'
import { AzureVoiceProvider } from '../providers/voice/AzureVoiceProvider'
import { isSupportedVoiceAudioMimeType } from '../schemas/voice.schema'
import { guidedSpokenSupport,legacySpokenSupport,spokenLanguage,spokenPraise,spokenRetry,spokenSupportLocale,automaticSpokenLocale,localizedCheckpointFeedback,independentRecallRetry } from '../curriculum/spoken-v2/spoken-language-support'
import { guidedConversation,conversationEnabled,guidedSocialReply } from '../services/guided-classroom-conversation'
import { chooseGuidedCoachAction } from '../services/guided-classroom-coach'
import {teacherIdentityQuestion,teacherIdentityReply,matchesTeacherIdentity,directTeachingDoubt} from '../curriculum/spoken-v2/teacher-doubt-intent'
import { classroomGreeting } from '../curriculum/spoken-v2/classroom-greetings'
import {guidedRealtimeEnabled,issueGuidedRealtimeTicket,issueReviewRealtimeTicket} from '../services/realtime-stt.service'
import {acceptedVoiceTimingId} from '../services/voice-latency-context'
import {guidedRecognitionReceipts} from '../services/guided-recognition-receipts'
import {issueTeacherContext,readTeacherContext} from '../services/teacher-turn-context'
import {classTwoTeachingHelp} from '../curriculum/spoken-v2/class-two-teaching-help'
import { vocabularyQuestion,deferVocabularyQuestion,vocabularyFollowUp,classroomVocabularyTopics } from '../curriculum/spoken-v2/vocabulary-questions'
import { guidedTranslation } from '../curriculum/spoken-v2/guided-teaching-bridge'
import { createTurnTimer,serverTimingHeader } from '../services/kg-turn-timing'
import { logger } from '../utils/logger'
import { hasExpectedAudioHeader } from '../services/voice-audio-format'
import { classifyGuidedAnswer,guidedAnswerEvidence,guidedPictureRetryHint,guidedPublicState,guidedSteps,GUIDED_LEVEL,GUIDED_REVISION } from '../curriculum/spoken-v2/guided-classroom'
import { guidedAccess,guidedClassroomEligible,guidedPilotEligible,requireGuidedStep,guidedTicket,verifyGuidedTicket,acknowledgeGuided,verifyGuidedAudio } from '../services/guided-classroom-access'
import { acknowledgeGuidedReplay,deriveRunMode,isReplayMode,issueModeTicket,readGuidedReplay,startGuidedReplay,verifyModeTicket } from '../services/guided-replay-progress'
import { guidedResponseAccepted } from '../curriculum/spoken-v2/guided-response'
import { teachingFeedback,adaptiveTeachingFeedback,teachingSpeechLocale } from '../curriculum/spoken-v2/teaching-feedback'
import { spokenTeachingRegistry,teachingNarrationLine } from '../curriculum/spoken-v2/teaching-registry'
import { spokenPreviewCoach } from '../services/spoken-v2-preview-coach'
import { readSpokenNarration,prefetchSpokenNarration } from '../services/spoken-v2-fixed-narration'

import { resolveTeachingAccess,recordTeachingPractice } from '../services/spoken-v2-teaching-access'
import { greetingsId, greetingTurn, greetingFeedback } from '../curriculum/spoken-v2/greetings'
const router=Router()
const isReplayRequest=(req: {baseUrl?:string})=>req.baseUrl?.endsWith('/replay')===true
const request=z.object({sessionId:z.string().regex(/^spoken-v2-(?:g01-l\d{2}-s\d{2}|g06-l0[12]-s\d{2}|g04-l01-s\d{2}|g04-l02-s\d{2}(?:-t[1-3])?|g02-l0[23]-s\d{2}|g02-l01-s\d{2}(?:-t[1-5])?)$/),locale:z.enum(['en','mr','hi'])}).strict()
function parse(body:unknown){
 const parsed=request.safeParse(body)
 if(!parsed.success)throw ApiError.badRequest('Invalid story preview request')
 const [id,part] = parsed.data.sessionId.split('-t')
 const session=part ? spokenTeachingRegistry.getSession(id) : spokenTeachingRegistry.getSession(parsed.data.sessionId)
 if(!session || (session.unit.levelId===directionsId && session.prompt.independent))throw ApiError.notFound()
 const greeting = session.unit.levelId===greetingsId ? greetingTurn(id,Number(part??0)) : null
 if(session.unit.levelId===greetingsId && !greeting)throw ApiError.notFound()
 const market=session.unit.levelId===marketId ? marketCards.find(card=>card.id===parsed.data.sessionId) : undefined
 if(session.unit.levelId===marketId && !market)throw ApiError.notFound()
 return {...parsed.data,session,greeting,market}
}
function providerConfigured(){
 if(env.speechProvider!=='sarvam'||env.sarvamSttModel!=='saaras:v4'||!env.sarvamApiKey.trim()||!process.env.AZURE_SPEECH_KEY?.trim())return false
 return true
}
export function checkProvider(){
 if(!providerConfigured())throw ApiError.serviceUnavailable('Sarvam v4 and Azure must be configured for the preview')
}
export async function azure(text:string,language:string,signal:AbortSignal,englishReturn?:string){
 const stream=await new AzureVoiceProvider().synthesizeStream(text,{conversation:true,class1Lesson:true,language,persistent:true,signal,...(englishReturn?{englishReturn}:{})})
 const reader=stream.body.getReader()
 const chunks:Uint8Array[]=[]
 let total=0
 try{
  while(true){const part=await reader.read();if(part.done)break;total+=part.value.byteLength;if(total>2*1024*1024)throw ApiError.provider('Preview audio too large');chunks.push(part.value)}
 }finally{await reader.cancel().catch(()=>undefined);reader.releaseLock()}
 if(!total||!['audio/mpeg','audio/wav'].includes(stream.contentType))throw ApiError.provider('Invalid preview audio')
 const bytes=Buffer.concat(chunks)
 if(!hasExpectedAudioHeader(bytes,stream.contentType))throw ApiError.provider('Invalid synthesized audio bytes')
 return {audioBase64:bytes.toString('base64'),contentType:stream.contentType,provider:stream.provider}
}
// Only fixed curriculum narration enters this bounded cache. Never store feedback,
// transcripts, credentials or signed tickets. Authorization runs before each lookup.
const authoredAudio=new Map<string,Awaited<ReturnType<typeof azure>>>()
let cachedBytes=0
async function classroomPrompt(text:string,language:string,signal:AbortSignal,englishReturn?:string){
 const key=JSON.stringify([language,text,englishReturn])
 const cached=authoredAudio.get(key)
 if(cached)return cached
 const audio=await azure(text,language,signal,englishReturn)
 if(audio.audioBase64.length<=8*1024*1024&&!signal.aborted&&!authoredAudio.has(key)){
  while(cachedBytes+audio.audioBase64.length>8*1024*1024){
   const oldest=authoredAudio.keys().next().value
   if(oldest===undefined)break
   cachedBytes-=authoredAudio.get(oldest)!.audioBase64.length
   authoredAudio.delete(oldest)
  }
  authoredAudio.set(key,audio)
  cachedBytes+=audio.audioBase64.length
 }
 return audio
}

router.get('/availability',catchAsync(async(req,res)=>{
 if((req.query.lesson==='directions'||req.query.lesson==='retelling'||req.query.lesson==='market'||req.query.lesson==='likes'||req.query.lesson==='greetings'||req.query.lesson==='home'||req.query.lesson==='toys')&&!providerConfigured()){
  res.setHeader('Cache-Control','no-store');ok(res,{available:false,providerMissing:true});return
 }
 checkProvider()
 const classTwo = ['greetings','home','toys','likes'].includes(String(req.query.lesson))
 async function resolveHelloRun(access:Awaited<ReturnType<typeof guidedAccess>>,requestedMode:unknown){
  if(!isReplayMode(requestedMode))return {active:access,mode:deriveRunMode(requestedMode,access.cursor,guidedSteps.length),replayCount:0}
  const replay=await readGuidedReplay(access.id,guidedSteps.length)
  return {active:{...access,cursor:replay.cursor,step:guidedSteps[replay.cursor],state:guidedPublicState(replay.cursor)},mode:'replay' as const,replayCount:replay.replayCount}
 }
 const canonicalHelloAccess=!classTwo && await guidedClassroomEligible(req.auth)?await guidedAccess(req.auth):undefined
 const helloRun=canonicalHelloAccess?await resolveHelloRun(canonicalHelloAccess,req.query.mode):undefined
 const guidedState=helloRun?.active.state
 res.setHeader('Cache-Control','no-store');ok(res,{available:true,classroomMode:guidedState?'guided':'legacy',conversationConfigured:!!guidedState&&conversationEnabled(),guidedRealtime:!!guidedState&&guidedRealtimeEnabled()&&guidedPilotEligible(req.auth),guidedProgressive:!!guidedState&&guidedProgressiveEnabled()&&guidedPilotEligible(req.auth),reviewVoiceRuntime:classTwo&&req.auth?.role==='STUDENT'&&reviewVoiceRuntimeEnabled(),reviewRealtime:classTwo&&req.auth?.role==='STUDENT'&&reviewRealtimeEnabled(),reviewProgressive:classTwo&&req.auth?.role==='STUDENT'&&reviewProgressiveEnabled(),...(helloRun&&canonicalHelloAccess?{mode:helloRun.mode,replayCount:helloRun.replayCount,canonicalProgress:{cursor:canonicalHelloAccess.cursor,total:canonicalHelloAccess.state.total,complete:canonicalHelloAccess.state.step===null,practisedSessionIds:canonicalHelloAccess.state.practisedSessionIds},guidedState}:{})})
}))
router.post('/prompt',voiceMediaLimiter,catchAsync(async(req,res)=>{
 const {session,locale,sessionId,greeting,market}=parse(req.body)
 const replay=isReplayRequest(req)
 const classTwoPractice=session.unit.levelId===toysId?(replay?toysReplayPractice:toysPractice):session.unit.levelId===homeId?(replay?homeReplayPractice:homePractice):null
 const likesStudent=session.unit.levelId===likesId && req.auth?.role==='STUDENT'
 const storyStudent=req.auth?.role==='STUDENT' ? (session.unit.levelId===directionsId?directionsPractice:market?marketPractice:session.unit.levelId===retellingId?retellingPractice:null) : null
 const review=storyStudent || likesStudent || (greeting || classTwoPractice) && req.auth?.role==='STUDENT'
 if(storyStudent)await storyStudent.checkTurn(req.auth,sessionId)
 else if(likesStudent)await likesPractice.checkTurn(req.auth,sessionId)
 else if(!replay){
  if(review)await (greeting ? checkReviewTurn : classTwoPractice!.checkTurn)(req.auth,sessionId)
 }else if(review){
  if(greeting)await checkReviewTurn(req.auth,sessionId,true)
  else await classTwoPractice!.checkTurn(req.auth,sessionId)
 }
 const access=review?null:await resolveTeachingAccess(session,req.auth)
 if(await guidedClassroomEligible(req.auth))throw ApiError.conflict('Resume the guided classroom')
 if(res.destroyed)return
 checkProvider()
 const abort=new AbortController()
 res.once('close',()=>{if(!res.writableEnded)abort.abort()})
 if(session.unit.levelId===directionsId || session.unit.levelId===retellingId || market || greeting || classTwoPractice || session.unit.levelId===likesId){
  if(!review&&access?.audience!=='staff')throw ApiError.forbidden()
  const {text,englishReturn}=greeting
   ? {text:locale==='en'?greeting.text:greeting[locale],englishReturn:locale==='en'?'':greeting.text}
   : session.unit.levelId===directionsId || session.unit.levelId===retellingId ? retellingNarration(session.prompt,locale)
   : market ? marketNarration(market,locale) : homeNarration(session.prompt,locale)
  const audio=await classroomPrompt(text,spokenLanguage(locale),abort.signal,englishReturn||undefined)
  const scope={activity:session.unit.levelId,step:sessionId,authorization:req.headers.authorization||'',promptTicket:locale}
  const ticket=issueTeacherContext(scope,{kind:'practice',topic:sessionId,attempts:0},[sessionId])
  if(!ticket)throw ApiError.forbidden()
  if(!res.destroyed&&!abort.signal.aborted){
   res.setHeader('Cache-Control','no-store')
   ok(res,{...audio,text,ticket})
  }
  return
 }
 if(!access)throw ApiError.forbidden()
 const line=teachingNarrationLine(session,access.audience)
 if(!line)throw ApiError.serviceUnavailable('Fixed Priya narration is not ready')
 const audio=await readSpokenNarration(line)
 const supportText=access.audience==='published'&&locale!=='en'?legacySpokenSupport(session.prompt,locale):null
 const supportAudio=supportText?await azure(supportText,spokenLanguage(locale),abort.signal):null
 if(!res.destroyed&&!abort.signal.aborted){res.setHeader('Cache-Control','no-store');ok(res,{...audio,...(supportAudio?{support:{...supportAudio,text:supportText,language:spokenLanguage(locale)}}:{})})}
}))
// Silence is handled without uploading empty audio or writing practice.
router.post('/retry',voiceMediaLimiter,catchAsync(async(req,res)=>{
 const {session,locale}=parse(req.body)
 const access=await resolveTeachingAccess(session,req.auth)
 if(await guidedClassroomEligible(req.auth))throw ApiError.conflict('Resume the guided classroom')
 if(access.audience!=='published')throw ApiError.forbidden('Student retry only')
 if(res.destroyed)return
 checkProvider()
 const abort=new AbortController()
 res.once('close',()=>{if(!res.writableEnded)abort.abort()})
 const message=spokenRetry(locale),language=spokenLanguage(locale)
 const audio=await azure(message,language,abort.signal)
 if(!res.destroyed&&!abort.signal.aborted){res.setHeader('Cache-Control','no-store');ok(res,{message,language,heard:false,retry:true,...audio})}
}))
const reviewTransportRequest=request.extend({ticket:z.string().min(1).max(2048)})
router.post('/review/realtime-ticket',voiceMediaLimiter,guidedSchoolVoiceLimiter,catchAsync(async(req,res)=>{
 const input=reviewTransportRequest.safeParse(req.body)
 const authorization=req.headers.authorization||''
 if(!input.success||req.auth?.role!=='STUDENT'||!authorization.startsWith('Bearer '))throw ApiError.forbidden()
 const {sessionId,locale,ticket}=input.data
 const issued=await issueReviewRealtimeTicket(req.auth.id,sessionId,authorization.slice(7),ticket,locale,req.headers['x-talkora-latency-id'])
 res.setHeader('Cache-Control','no-store');ok(res,issued)
}))
router.post('/review/progressive-reply',voiceMediaLimiter,guidedSchoolVoiceLimiter,guidedTurnAdmission,catchAsync(async(req,res)=>{
 const parsed=reviewTransportRequest.extend({streamTicket:z.string().regex(/^[a-f0-9]{48}$/)}).safeParse(req.body)
 if(!parsed.success||!reviewProgressiveEnabled())throw ApiError.forbidden()
 const {sessionId,locale,ticket,streamTicket}=parsed.data
 const {session,greeting}=parse({sessionId,locale})
 if(greeting?greeting.independent:session.prompt.independent)throw ApiError.forbidden()
 const scope=await authorizeReviewVoice(req.auth,sessionId,req.headers.authorization||'',locale,ticket)
 const abort=new AbortController()
 res.once('close',()=>{if(!res.writableEnded)abort.abort()})
 await withGuidedProgressiveReply(scope,streamTicket,abort.signal,async body=>{
  const reader=body.getReader()
  try{
   res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/x-ndjson');res.setHeader('X-Accel-Buffering','no')
   while(!abort.signal.aborted){const chunk=await reader.read();if(chunk.done){if(!res.destroyed)res.end();return}
    if(!res.write(chunk.value))await once(res,'drain',{signal:abort.signal})}
  }catch(error){if(res.headersSent)res.destroy();else throw error}
  finally{await reader.cancel().catch(()=>undefined);reader.releaseLock()}
 },'review')
}))
router.post('/turn',voiceMediaLimiter,parseVoiceUpload,catchAsync(async(req,res)=>{
 const upload=req as VoiceUploadRequest
 const fields=upload.voiceFields||{}
 const {sessionId,locale,session,greeting,market}=parse({sessionId:fields.sessionId,locale:fields.locale})
 const replay=isReplayRequest(req)
 const classTwoPractice=session.unit.levelId===toysId?(replay?toysReplayPractice:toysPractice):session.unit.levelId===homeId?(replay?homeReplayPractice:homePractice):null
 const likesStudent=session.unit.levelId===likesId && req.auth?.role==='STUDENT'
 const storyStudent=req.auth?.role==='STUDENT' ? (session.unit.levelId===directionsId?directionsPractice:market?marketPractice:session.unit.levelId===retellingId?retellingPractice:null) : null
 const review=storyStudent || likesStudent || (greeting || classTwoPractice) && req.auth?.role==='STUDENT'
 const turnAttemptId=typeof fields.turnAttemptId==='string'?fields.turnAttemptId:''
 if((likesStudent||storyStudent===directionsPractice)&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(turnAttemptId)) {
  throw ApiError.badRequest('A microphone attempt identifier is required')
 }
 if(storyStudent)await storyStudent.checkTurn(req.auth,sessionId)
 else if(likesStudent)await likesPractice.checkTurn(req.auth,sessionId)
 else if(!replay){
  if(review)await (greeting ? checkReviewTurn : classTwoPractice!.checkTurn)(req.auth,sessionId)
 }else if(review){
  if(greeting)await checkReviewTurn(req.auth,sessionId,true)
  else await classTwoPractice!.checkTurn(req.auth,sessionId)
 }
 const access=review?null:await resolveTeachingAccess(session,req.auth)
 if(await guidedClassroomEligible(req.auth))throw ApiError.conflict('Resume the guided classroom')
 if(res.destroyed)return
 checkProvider()
 const file=upload.voiceFile
 const durationMs=Number(fields.durationMs)
 if(!file||!file.size||file.size>4*1024*1024||!isSupportedVoiceAudioMimeType(file.mimetype)||!Number.isFinite(durationMs)||durationMs<250||durationMs>(sessionId===retellingId+'-s12'?28000:12000))throw ApiError.badRequest('Invalid preview recording')
 const abort=new AbortController()
 res.once('close',()=>{if(!res.writableEnded)abort.abort()})
 if(session.unit.levelId===directionsId || session.unit.levelId===retellingId || market || greeting || classTwoPractice || session.unit.levelId===likesId){
  const scope={activity:session.unit.levelId,step:sessionId,authorization:req.headers.authorization||'',promptTicket:locale}
  if((!review&&access?.audience!=='staff')||!readTeacherContext(scope,fields.ticket,[sessionId]))throw ApiError.forbidden()
 }
 const provider=getSpeechProvider()
 if(provider.name!=='sarvam')throw ApiError.serviceUnavailable('Sarvam is required')
 const published=access?.audience==='published'
 const reviewScope=review&&!storyStudent&&(reviewRealtimeEnabled()||reviewProgressiveEnabled())?await authorizeReviewVoice(req.auth,sessionId,req.headers.authorization||'',locale,fields.ticket):null
 const realtime=reviewScope&&reviewRealtimeEnabled()?await guidedRecognitionReceipts.consume(reviewScope,fields.recognitionReceipt):null
 const result=realtime?{...realtime,available:true}:await provider.transcribe({audioBase64:file.buffer.toString('base64'),mimeType:file.mimetype,durationMs,signal:abort.signal,...(published||review?{detectLanguage:true}:{})})
 if(res.destroyed||abort.signal.aborted)return
 if(!result.available)throw ApiError.provider('Speech recognition unavailable')
 // Only optional, non-advancing support may stream. An unavailable/expired
 // ticket returns to ordinary recording and never mints progress evidence.
 const reviewAudio=async(text:string,language:string,englishReturn:string|undefined,optional:boolean)=>{
  if(optional&&reviewScope&&fields.progressive==='1'&&reviewProgressiveEnabled()&&!abort.signal.aborted){
   const streamTicket=await guidedProgressiveReplies.issue(reviewScope,{text,language,englishReturn})
   if(streamTicket)return {streamTicket,provider:'azure',contentType:'application/x-ndjson',audioBase64:''}
  }
  return azure(text,language,abort.signal,englishReturn)
 }
 if(market || session.unit.levelId===retellingId || session.unit.levelId===directionsId){
  const feedback=session.unit.levelId===directionsId ? directionsFeedback(session.prompt,result.transcript??'',locale) : market ? marketFeedback(market,result.transcript??'',locale) : retellingFeedback(session.prompt,result.transcript??'',locale)
  const failedAttempts=storyStudent===directionsPractice && feedback.heard && feedback.retry
    ? (await directionsPractice.recordUnsuccessfulAttempt(req.auth,sessionId,turnAttemptId)).failedAttempts : undefined
  const receipt=storyStudent && feedback.advance && feedback.heard && !feedback.retry ? await storyStudent.receipt(req.auth,sessionId) : undefined
  const language=spokenLanguage(feedback.advance?'en':locale)
  const line=locale==='en'?feedback.message+' '+feedback.englishReturn:feedback.message
  const audio=await azure(line,language,abort.signal,locale==='en'?undefined:feedback.englishReturn||undefined)
  if(!res.destroyed&&!abort.signal.aborted){
   res.setHeader('Cache-Control','no-store')
   ok(res,{...feedback,language,...audio,ticket:receipt,failedAttempts})
  }
  return
 }
 if(session.unit.levelId===likesId){
  const initial=likesFeedback(session.prompt,result.transcript??'',locale)
  const step={id:session.prompt.id,text:session.prompt.question,targets:session.prompt.words,
   listenAfter:true,independent:session.prompt.independent}
  const semanticEligible=qwenFirstApplies(likesId,LIKES_SEMANTIC_REVISION,step,
   likesStudent||access?.audience==='staff',initial.heard)
  const taskLocale=(reviewVoiceRuntimeEnabled()||intelligenceEnabled())?automaticSpokenLocale(result.transcript,result.languageCode,locale):locale
  const rubric=semanticEligible?registeredValidationRubric(likesId,LIKES_SEMANTIC_REVISION,step):undefined
  const meaning=intelligenceEnabled()&&rubric?scopedMeaningQuestion(result.transcript,{targets:step.targets,grammar:rubric.grammar,independent:step.independent},taskLocale):null
  const help=intelligenceEnabled()&&rubric?(meaning?'REPEAT_QUESTION':semanticHelpIntent(result.transcript)):null
  if(help&&rubric){
   const reply=meaning?.kind==='DEFINE_TERM'?{message:meaning.message+' '+(taskLocale==='en'?step.text:session.prompt.locale[taskLocale]),englishReturn:''}:semanticTaskHelp(help,taskLocale,step.text,taskLocale==='en'?step.text:session.prompt.locale[taskLocale],step.independent,rubric.grammar)
   const language=spokenLanguage(taskLocale),audio=await reviewAudio(reply.message,language,reply.englishReturn||undefined,!step.independent)
   if(!res.destroyed&&!abort.signal.aborted){
    res.setHeader('Cache-Control','no-store');ok(res,{...reply,...audio,language,heard:true,retry:true,advance:false,teachingSource:'AUTHORED_CLASSROOM_HELP',retryStrategy:meaning?.kind??(step.independent?'REPEAT_QUESTION':help)})
   }
   return
  }
  const semantic=semanticEligible
   ? await evaluateQwenFirstAnswer(likesId,LIKES_SEMANTIC_REVISION,step,result.transcript,abort.signal)
   : null
  const decision=semanticEligible
   ? resolveQwenFirstDecision(initial.advance,semantic,undefined,true)
   : null
  const feedback=decision?likesFeedback(session.prompt,result.transcript??'',taskLocale,decision.accepted):initial
  const adaptive=intelligenceEnabled()?adaptiveSemanticRetry(rubric,semantic?.verdict,taskLocale,feedback.advance,step.independent):null
  if(adaptive)feedback.message=adaptive.message
  if(!adaptive&&feedback.heard && feedback.retry && !session.prompt.independent){
   const choices=[feedback.message,spokenRetry(taskLocale)]
   const cue=await spokenPreviewCoach(sessionId,taskLocale,true,abort.signal,likesStudent?'published':'staff',{question:session.prompt.question,choices})
   if(cue && choices.includes(cue))feedback.message=cue
  }
  const language=spokenLanguage(feedback.advance?'en':taskLocale)
  const line=taskLocale==='en'?feedback.message+' '+feedback.englishReturn:feedback.message
  const audio=await reviewAudio(line,language,taskLocale==='en'?undefined:feedback.englishReturn||undefined,feedback.heard&&feedback.retry&&!feedback.advance&&!session.prompt.independent)
  if(!res.destroyed&&!abort.signal.aborted){
   res.setHeader('Cache-Control','no-store')
   const ticket=likesStudent && feedback.advance?await likesPractice.receipt(req.auth,sessionId):undefined
   const retryCount=likesStudent&&feedback.heard&&feedback.retry&&
    (!semanticEligible||semantic?.source==='QWEN_SEMANTIC'&&semantic.verdict!=='uncertain')
     ?(await likesPractice.recordUnsuccessfulAttempt(req.auth,sessionId,turnAttemptId)).failedAttempts
     :undefined
   ok(res,{...feedback,language,...audio,ticket,...(retryCount===undefined?{}:{failedAttempts:retryCount}),
    ...(decision?{evaluationSource:decision.evaluationSource,semanticSource:semantic?.source,semanticVerdict:semantic?.verdict}:{}) ,...(adaptive?{retryStrategy:adaptive.strategy}:{})})
  }
  return
 }
 // The review path above has already validated the published student's
 // current turn and the signed teacher context. Staff preview cannot mint
 // this authorization. Both use the same registered Qwen evaluator.
 const classroomLocale=review?automaticSpokenLocale(result.transcript,result.languageCode,locale):locale
 const decideClassroom=(input:{levelId:string;stepId:string;heard:boolean;ruleAccepted:boolean;transcript:string|null;signal:AbortSignal})=>
  review?reviewedStudentSemanticDecision({...input,published:true}):reviewedStaffSemanticDecision({...input,staff:access?.audience==='staff'})
 if(greeting||classTwoPractice){
  const question=greeting?.question??session.prompt.question
  const localizedQuestion=classroomLocale==='en'?question:greeting?.[classroomLocale]??session.prompt.locale[classroomLocale]
  const help=classTwoTeachingHelp(result.transcript,classroomLocale,{question,localizedQuestion,
   model:greeting?greeting.model:session.prompt.model,independent:greeting?greeting.independent:session.prompt.independent})
  if(help){
   const language=spokenLanguage(classroomLocale)
   const audio=await reviewAudio(help.message,language,help.englishReturn||undefined,!(greeting?greeting.independent:session.prompt.independent))
   if(!res.destroyed&&!abort.signal.aborted){
    res.setHeader('Cache-Control','no-store');ok(res,{...help,language,...audio})
   }
   return
  }
 }
 if(classTwoPractice){
  const assess=session.unit.levelId===toysId?toyFeedback:homeFeedback
  const initial=assess(session.prompt,result.transcript??'',classroomLocale)
  const decision=await decideClassroom({levelId:session.unit.levelId,stepId:sessionId,heard:initial.heard,ruleAccepted:initial.advance,transcript:result.transcript,signal:abort.signal})
  if(res.destroyed||abort.signal.aborted)return
  const feedback=decision?assess(session.prompt,result.transcript??'',classroomLocale,decision.accepted):initial
  const sharedCoach=decision&&process.env.TALKORA_GUIDED_FAST_SEMANTIC_FEEDBACK!=='true'
   ?await reviewedStaffEncouragement({levelId:session.unit.levelId,stepId:sessionId,staff:!review&&access?.audience==='staff',heard:feedback.heard,accepted:feedback.advance,locale:classroomLocale,signal:abort.signal}):null
  if(sharedCoach)feedback.message=sharedCoach+' '+feedback.message
  else if(!decision&&feedback.retry&&feedback.heard&&!session.prompt.independent){
   const choices=[feedback.message,spokenRetry(classroomLocale)]
   const cue=await spokenPreviewCoach(sessionId,classroomLocale,true,abort.signal,review?'published':'staff',{question:session.prompt.question,choices})
   if(cue&&choices.includes(cue))feedback.message=cue
  }
  if(abort.signal.aborted)return
  const language=spokenLanguage(feedback.advance?'en':classroomLocale)
  const line=classroomLocale==='en'&&feedback.englishReturn ? feedback.message+' '+feedback.englishReturn : feedback.message
  const audio=await reviewAudio(line,language,classroomLocale==='en'?undefined:feedback.englishReturn||undefined,feedback.heard&&feedback.retry&&!feedback.advance&&!session.prompt.independent)
  if(!res.destroyed&&!abort.signal.aborted){
   res.setHeader('Cache-Control','no-store')
   const ticket=review&&feedback.advance?await classTwoPractice.receiptFor(req.auth,sessionId,req.headers.authorization||''):undefined
   if(res.destroyed||abort.signal.aborted)return
   const failedAttempts=review&&feedback.heard&&feedback.retry&&!session.prompt.independent&&turnAttemptId
     ?await classTwoPractice.retryPractice(req.auth,sessionId,turnAttemptId):undefined
   ok(res,{...feedback,failedAttempts,language,...audio,ticket,teachingSource:sharedCoach?'QWEN':'AUTHORED',...(decision?{evaluationSource:decision.evaluationSource,semanticSource:decision.semanticSource,semanticVerdict:decision.semanticVerdict}:{})})
  }
  return
 }
 if(greeting){
  const initial=greetingFeedback(greeting,result.transcript??'',classroomLocale)
  const decision=await decideClassroom({levelId:greetingsId,stepId:sessionId,heard:initial.heard,ruleAccepted:initial.advance,transcript:result.transcript,signal:abort.signal})
  if(res.destroyed||abort.signal.aborted)return
  const feedback=decision?greetingFeedback(greeting,result.transcript??'',classroomLocale,decision.accepted):initial
  // Only a bounded coaching phrase may vary. Never send the recording or
  // transcript to the coach, or let it choose correctness or reveal recall.
  const allowed={
   en:feedback.retry?['Take your time.','Listen carefully.']:['Great job!','Well done!'],
   hi:feedback.retry?['ध्यान से सुनो।','कोई जल्दी नहीं है।']:['बहुत अच्छे!','शाबाश!'],
   mr:feedback.retry?['लक्ष देऊन ऐक.','घाई नाही.']:['शाबास!','खूप छान!'],
  }
  const sharedCoach=decision&&process.env.TALKORA_GUIDED_FAST_SEMANTIC_FEEDBACK!=='true'
   ?await reviewedStaffEncouragement({levelId:greetingsId,stepId:sessionId,staff:!review&&access?.audience==='staff',heard:feedback.heard,accepted:feedback.advance,locale:classroomLocale,signal:abort.signal}):null
  const coach=!decision&&feedback.heard&&!greeting.independent&&!greeting.opening
   ? await spokenPreviewCoach(session.prompt.id,classroomLocale,feedback.retry,abort.signal,review?'published':'staff',{question:greeting.question,choices:allowed[classroomLocale]}) : null
  if(res.destroyed||abort.signal.aborted)return
  const usable=coach&&allowed[classroomLocale].includes(coach)
  const message=sharedCoach?sharedCoach+' '+feedback.message:usable?coach+' '+feedback.message:feedback.message
  const language=spokenLanguage(classroomLocale)
  const audio=await reviewAudio(message,language,feedback.englishReturn||undefined,feedback.heard&&feedback.retry&&!feedback.advance&&!greeting.independent)
  if(!res.destroyed&&!abort.signal.aborted){
   res.setHeader('Cache-Control','no-store')
   if(review&&feedback.advance)await checkReviewTurn(req.auth,sessionId,replay)
   if(res.destroyed||abort.signal.aborted)return
   const failedAttempts=review&&feedback.heard&&feedback.retry&&!greeting.independent&&turnAttemptId
     ?await retryGreeting(req.auth,sessionId,turnAttemptId,replay):undefined
   ok(res,{...feedback,failedAttempts,message,language,...audio,ticket:review&&feedback.advance?await reviewReceipt(req.auth,sessionId,req.headers.authorization||'',replay):undefined,teachingSource:sharedCoach||usable?'QWEN':'AUTHORED',...(decision?{evaluationSource:decision.evaluationSource,semanticSource:decision.semanticSource,semanticVerdict:decision.semanticVerdict}:{})})
  }
  return
 }
 if(!access)throw ApiError.forbidden()
 // Future explicitly reviewed model-sentence units use the same staff route.
 // No new student release or progression adapter is inferred from a rubric.
 if(access.audience==='staff'&&reviewedStaffSemanticStep(session.unit.levelId,sessionId)&&session.prompt.model&&!session.prompt.independent){
  const assessment=(accepted?:boolean)=>sentenceFeedback(session.prompt,result.transcript??'',locale,()=>false,
   {en:'Try again in English.',hi:'अंग्रेज़ी में फिर कोशिश करो।',mr:'इंग्रजीत पुन्हा प्रयत्न कर.'},accepted)
  const initial=assessment()
  const decision=await reviewedStaffSemanticDecision({levelId:session.unit.levelId,stepId:sessionId,staff:true,heard:initial.heard,ruleAccepted:initial.advance,transcript:result.transcript,signal:abort.signal})
  if(res.destroyed||abort.signal.aborted)return
  const feedback=decision?assessment(decision.accepted):initial
  const coach=decision&&process.env.TALKORA_GUIDED_FAST_SEMANTIC_FEEDBACK!=='true'?await reviewedStaffEncouragement({
   levelId:session.unit.levelId,stepId:sessionId,staff:true,heard:feedback.heard,accepted:feedback.advance,locale,signal:abort.signal}):null
  const message=coach?coach+' '+feedback.message:feedback.message,language=spokenLanguage(locale)
  const audio=await azure(message,language,abort.signal,feedback.englishReturn||undefined)
  if(!res.destroyed&&!abort.signal.aborted){
   res.setHeader('Cache-Control','no-store')
   ok(res,{...feedback,message,language,...audio,teachingSource:coach?'QWEN':'AUTHORED',...(decision?{evaluationSource:decision.evaluationSource,semanticSource:decision.semanticSource,semanticVerdict:decision.semanticVerdict}:{})})
  }
  return
 }
 // The legacy route remains available to non-pilot learners, but never
 // silently presents a generic practice response as an AI greeting.
 const social=published?classroomGreeting(result.transcript,automaticSpokenLocale(result.transcript,result.languageCode,locale)):null
 if(social){
  const socialAccepted=social.locale==='en'&&guidedResponseAccepted(session.prompt,result.transcript)
  const language=spokenLanguage(social.locale)
  const audio=await azure(social.fallback,language,abort.signal)
  const practice=socialAccepted&&!res.destroyed&&!abort.signal.aborted?await recordTeachingPractice(access):undefined
  if(!res.destroyed&&!abort.signal.aborted){res.setHeader('Cache-Control','no-store');ok(res,{message:social.fallback,language,englishReturn:'',coachingLocale:social.locale,heard:true,retry:!practice,advance:!!practice,teachingSource:'AUTHORED_GREETING',...audio,...(practice?{practice}:{})})}
  return
 }
 // A vocabulary question is a teaching opportunity, not an answer to grade.
 const meaning=published?vocabularyQuestion(result.transcript,automaticSpokenLocale(result.transcript,result.languageCode,locale)):null
 if(meaning){
  const example=session.prompt.independent?'':meaning.englishReturn
  const message=session.prompt.independent?deferVocabularyQuestion(meaning.locale):meaning.message+(meaning.locale==='en'?' '+example+' '+session.prompt.question:'')
  const englishReturn=meaning.locale==='en'?'':example
  const language=spokenLanguage(meaning.locale)
  const audio=await azure(message,language,abort.signal,englishReturn||undefined)
  if(!res.destroyed&&!abort.signal.aborted){res.setHeader('Cache-Control','no-store');ok(res,{message,language,englishReturn,coachingLocale:meaning.locale,heard:true,retry:true,advance:false,teachingSource:'AUTHORED_VOCABULARY',...audio})}
  return
 }
 const baseFeedback=published?adaptiveTeachingFeedback(session.prompt,result.transcript,result.languageCode):{...teachingFeedback(session.prompt,result.transcript,locale),coachingLocale:locale,englishReturn:''}
 const guided=published&&fields.guided==='1'
 const accepted=guided&&baseFeedback.heard&&baseFeedback.coachingLocale==='en'&&guidedResponseAccepted(session.prompt,result.transcript)
 const supportLocale=guided?automaticSpokenLocale(result.transcript,result.languageCode,locale):published?spokenSupportLocale(result.transcript,result.languageCode,locale):locale
 const feedback=guided&&supportLocale!=='en'?{...baseFeedback,retry:!accepted,...localizedCheckpointFeedback(supportLocale,accepted,session.prompt.independent,legacySpokenSupport(session.prompt,supportLocale),session.prompt.model??session.prompt.question)}:guided?{...baseFeedback,retry:!accepted,message:accepted?'Well done!':baseFeedback.coachingLocale!=='en'?baseFeedback.message:session.prompt.independent?'Take your time. Try once more.':"Let's try again. "+(session.prompt.model??session.prompt.question)}:baseFeedback
 const coachingLocale=feedback.coachingLocale
 // Student practice never awards mastery; independent tasks receive no model help.
 const coached=feedback.heard&&!(guided&&(accepted||supportLocale!=='en'))?await spokenPreviewCoach(sessionId,coachingLocale,feedback.retry,abort.signal,access.audience):null
 if(res.destroyed||abort.signal.aborted)return
 // Native-language coaching must retain an authored lesson bridge even if Qwen is offline or returns the wrong script.
 const nativeBridge=published&&!!feedback.englishReturn
 const usableCoach=coached&&(!nativeBridge||teachingSpeechLocale(coached,undefined)===coachingLocale)?coached:null
 const message=nativeBridge?(usableCoach?usableCoach+' '+feedback.message:feedback.message):guided?(accepted?feedback.message:usableCoach?usableCoach+' '+feedback.message:feedback.message):usableCoach||feedback.message
 const audio=await azure(message,feedback.language,abort.signal,feedback.englishReturn||undefined)
 const practice=published&&feedback.heard&&(!guided||accepted)&&!abort.signal.aborted&&!res.destroyed?await recordTeachingPractice(access):undefined
 if(!res.destroyed){res.setHeader('Cache-Control','no-store');ok(res,{...feedback,...(guided?{advance:accepted&&!!practice}:{}),message,teachingSource:usableCoach?'QWEN':'AUTHORED',...audio,...(practice?{practice}: {})})}
}))
// Pilot endpoints share the existing authenticated student router and quotas.
const guidedRequest=z.object({sessionId:z.string().max(80),locale:z.enum(['en','mr','hi']),ticket:z.string().max(4096).optional(),mode:z.enum(['learning','resume','replay']).optional()}).strict()
function guidedInput(body:unknown){
 const parsed=guidedRequest.safeParse(body)
 if(!parsed.success)throw ApiError.badRequest('Invalid teaching step request')
 return parsed.data
}
async function resolveHelloRunForRoute(access:Awaited<ReturnType<typeof guidedAccess>>,requestedMode:unknown){
 if(!isReplayMode(requestedMode))return {active:access,mode:deriveRunMode(requestedMode,access.cursor,guidedSteps.length),replayCount:0}
 const replay=await readGuidedReplay(access.id,guidedSteps.length)
 return {active:{...access,cursor:replay.cursor,step:guidedSteps[replay.cursor],state:guidedPublicState(replay.cursor)},mode:'replay' as const,replayCount:replay.replayCount}
}
router.post('/guided/replay/start',catchAsync(async(req,res)=>{
 const access=await guidedAccess(req.auth);checkProvider()
 const parts=access.id.split(':')
 const replay=await startGuidedReplay({canonicalId:access.id,schoolId:parts[0]||access.actor.schoolId||'',studentId:access.actor.id,lessonId:parts[3]||'',revision:GUIDED_REVISION},guidedSteps.length)
 res.setHeader('Cache-Control','no-store')
 ok(res,{available:true,classroomMode:'guided',mode:'replay',guidedState:guidedPublicState(replay.cursor),replayCount:replay.replayCount,canonicalProgress:{cursor:access.cursor,total:access.state.total,complete:access.state.step===null,practisedSessionIds:access.state.practisedSessionIds}})
}))
router.post('/guided/prompt',voiceMediaLimiter,guidedSchoolVoiceLimiter,catchAsync(async(req,res)=>{
 const input=guidedInput(req.body)
 const canonical=await guidedAccess(req.auth)
 const {active:access,mode}=await resolveHelloRunForRoute(canonical,input.mode)
 const step=requireGuidedStep(access,input.sessionId)
 const audio=await readSpokenNarration(step.line)
 verifyGuidedAudio(access,step,audio.audioBase64)
 const next=guidedSteps[access.cursor+1]
 if(next&&!res.destroyed)prefetchSpokenNarration(next.line)
 const abort=new AbortController()
 res.once('close',()=>{if(!res.writableEnded)abort.abort()})
 const supportText=input.locale!=='en'?guidedSpokenSupport(step,input.locale):null
 const supportAudio=supportText?await azure(supportText,spokenLanguage(input.locale),abort.signal):null
 if(!res.destroyed&&!abort.signal.aborted){res.setHeader('Cache-Control','no-store');ok(res,{...audio,...(supportAudio?{support:{...supportAudio,text:supportText,language:spokenLanguage(input.locale)}}:{}),listenAfter:step.listenAfter,mode,ticket:issueModeTicket(access,step.listenAfter?'prompt':'taught',mode)})}
}))
router.post('/guided/ack',catchAsync(async(req,res)=>{
 const input=guidedInput(req.body)
 const access=await guidedAccess(req.auth)
 if(isReplayMode(input.mode)){
  const state=await acknowledgeGuidedReplay(guidedSteps,access.id,input.sessionId,input.ticket,guidedPublicState)
  res.setHeader('Cache-Control','no-store');ok(res,state)
  return
 }
 const state=await acknowledgeGuided(access,input.sessionId,input.ticket)
 await rememberAcknowledgedStep(access,state.cursor,input.sessionId,GUIDED_LEVEL,GUIDED_REVISION,process.env.TALKORA_GUIDED_PILOT_REVIEW_HASH||'','hello')
 res.setHeader('Cache-Control','no-store');ok(res,state)
}))
router.post('/guided/retry',voiceMediaLimiter,guidedSchoolVoiceLimiter,catchAsync(async(req,res)=>{
 const input=guidedInput(req.body)
 const canonical=await guidedAccess(req.auth)
 const {active:access,mode}=await resolveHelloRunForRoute(canonical,input.mode)
 const step=requireGuidedStep(access,input.sessionId)
 if(!step.listenAfter)throw ApiError.badRequest('This teaching step does not request speech')
 verifyModeTicket(access,input.ticket,['prompt'],mode)
 checkProvider()
 const abort=new AbortController()
 res.once('close',()=>{if(!res.writableEnded)abort.abort()})
 const hint=guidedPictureRetryHint(step)
 const recall=step.independent?independentRecallRetry(step,input.locale):null
 const message=recall?.message??(spokenRetry(input.locale)+(hint&&input.locale==='en'?' '+hint:'')),language=spokenLanguage(input.locale),englishReturn=recall?.englishReturn??(input.locale==='en'?'':hint)
 const audio=await azure(message,language,abort.signal,englishReturn||undefined)
 if(!res.destroyed&&!abort.signal.aborted){res.setHeader('Cache-Control','no-store');ok(res,{message,heard:false,retry:true,language,englishReturn,...audio})}
}))
router.post('/guided/realtime-ticket',voiceMediaLimiter,guidedSchoolVoiceLimiter,catchAsync(async(req,res)=>{
 const input=guidedInput(req.body)
 const authorization=req.headers.authorization||''
 if(!req.auth||req.auth.role!=='STUDENT'||!authorization.startsWith('Bearer ')||!input.ticket)throw ApiError.forbidden()
 const ticket=await issueGuidedRealtimeTicket(req.auth.id,input.sessionId,authorization.slice(7),input.ticket,'hello',req.headers['x-talkora-latency-id'])
 res.setHeader('Cache-Control','no-store');ok(res,ticket)
}))
router.post('/guided/progressive-reply',voiceMediaLimiter,guidedSchoolVoiceLimiter,guidedTurnAdmission,catchAsync(async(req,res)=>{
 const parsed=guidedRequest.extend({streamTicket:z.string().regex(/^[a-f0-9]{48}$/)}).safeParse(req.body)
 if(!parsed.success||!guidedProgressiveEnabled()||!guidedPilotEligible(req.auth))throw ApiError.forbidden()
 const input=parsed.data,canonical=await guidedAccess(req.auth)
 const {active:access,mode}=await resolveHelloRunForRoute(canonical,input.mode)
 const step=requireGuidedStep(access,input.sessionId)
 if(!step.listenAfter||step.independent)throw ApiError.forbidden()
 verifyModeTicket(access,input.ticket,['prompt'],mode)
 const scope={activity:access.id,step:step.id,authorization:req.headers.authorization||'',promptTicket:input.ticket||''}
 const abort=new AbortController()
 res.once('close',()=>{if(!res.writableEnded)abort.abort()})
 await withGuidedProgressiveReply(scope,input.streamTicket,abort.signal,async body=>{
  const reader=body.getReader()
  try{
   res.setHeader('Cache-Control','no-store')
   res.setHeader('Content-Type','application/x-ndjson')
   res.setHeader('X-Accel-Buffering','no')
   while(!abort.signal.aborted){
    const chunk=await reader.read();if(chunk.done){if(!res.destroyed)res.end();return}
    if(!res.write(chunk.value))await once(res,'drain',{signal:abort.signal})
   }
  }catch(error){if(res.headersSent)res.destroy();else throw error}
  finally{await reader.cancel().catch(()=>undefined);reader.releaseLock()}
 })
}))
router.post('/guided/turn',voiceMediaLimiter,guidedSchoolVoiceLimiter,guidedTurnAdmission,parseVoiceUpload,catchAsync(async(req,res)=>{
 const timer=createTurnTimer()
 const upload=req as VoiceUploadRequest,fields=upload.voiceFields||{}
 const input=guidedInput({sessionId:fields.sessionId,locale:fields.locale,ticket:fields.ticket,mode:fields.mode})
 const canonical=await guidedAccess(req.auth)
 const {active:access,mode:runMode}=await resolveHelloRunForRoute(canonical,input.mode)
 const step=requireGuidedStep(access,input.sessionId)
 if(!step.listenAfter)throw ApiError.badRequest('This teaching step does not request speech')
 verifyModeTicket(access,input.ticket,['prompt'],runMode)
 const contextScope={activity:access.id,step:step.id,authorization:req.headers.authorization||'',promptTicket:input.ticket||''}
 const turnTeacherContext=runMode==='replay'&&access.cursor===0?undefined:fields.teacherContext
 const context=step.independent?null:readTeacherContext(contextScope,turnTeacherContext,classroomVocabularyTopics)
 const file=upload.voiceFile,durationMs=Number(fields.durationMs)
 if(!file||!file.size||file.size>4*1024*1024||!isSupportedVoiceAudioMimeType(file.mimetype)||!Number.isFinite(durationMs)||durationMs<250||durationMs>12000)throw ApiError.badRequest('Invalid guided recording')
 const realtime=guidedRealtimeEnabled()&&guidedPilotEligible(req.auth)?await guidedRecognitionReceipts.consume(contextScope,fields.recognitionReceipt):null
 checkProvider()
 const abort=new AbortController()
 res.once('close',()=>{if(!res.writableEnded)abort.abort()})
 const provider=getSpeechProvider()
 if(provider.name!=='sarvam')throw ApiError.serviceUnavailable('Sarvam is required')
 const result=await timer.time('stt',async():Promise<Awaited<ReturnType<typeof provider.transcribe>>>=>realtime?{...realtime,available:true}:provider.transcribe({audioBase64:file.buffer.toString('base64'),mimeType:file.mimetype,durationMs,detectLanguage:true,signal:abort.signal}))
 const timingId=acceptedVoiceTimingId(req.headers['x-talkora-latency-id'])
 if(process.env.TALKORA_GUIDED_TURN_TIMING==='true')logger.info('Guided recognition transport',{unit:'hello',transport:realtime?'REALTIME':'REST',...(timingId?{timingId}:{})})
 if(res.destroyed||abort.signal.aborted)return
 if(!result.available)throw ApiError.provider('Speech recognition unavailable')
 const observed=automaticSpokenLocale(result.transcript,result.languageCode,input.locale)
 const {category,accepted:answerMatches}=guidedAnswerEvidence(step,result.transcript)
 // Access and prompt receipt were verified above. School-wide AI still requires an exact revision opt-in.
 const semanticEligible=guidedPilotEligible(req.auth)||semanticSchoolRolloutAllowed(req.auth?.schoolId,GUIDED_LEVEL,GUIDED_REVISION)
 const activeRubric=semanticEligible?registeredValidationRubric(GUIDED_LEVEL,GUIDED_REVISION,step):undefined
 const singleRubric=activeRubric&&(!('targets' in activeRubric)||(Array.isArray(activeRubric.targets)&&activeRubric.targets.length===1))?activeRubric:undefined
 const practice=personalizedPractice(singleRubric,contextScope,fields.teacherContext,semanticEligible,step.independent)
 const offerProgressive=async(message:string,language:string,englishReturn:string,teachingSource:string,teacherContext?:string)=>{
  if(step.independent||res.destroyed||abort.signal.aborted||fields.progressive!=='1'||!guidedProgressiveEnabled()||!guidedPilotEligible(req.auth))return false
  const streamTicket=await guidedProgressiveReplies.issue(contextScope,{text:message,language,englishReturn})
  if(!streamTicket)return false
  res.setHeader('Cache-Control','no-store');res.setHeader('Server-Timing',serverTimingHeader(timer.finish().steps))
  ok(res,{message,language,englishReturn,heard:true,retry:true,advance:false,teachingSource,streamTicket,provider:'azure',contentType:'application/x-ndjson',audioBase64:'',...(teacherContext?{teacherContext}:{})})
  return true
 }
 const social=classroomGreeting(result.transcript,observed)
 if(social){
  const socialRuleAccepted=social.locale==='en'&&classifyGuidedAnswer(step,result.transcript)==='accepted'
  // A greeting is sometimes the curriculum answer, not merely social chat.
  // Keep the social reply, but require the same scoped verdict before progress.
  const socialPrimary=social.locale==='en'&&registeredLessonWideRubric(GUIDED_LEVEL,GUIDED_REVISION,step)?.kind==='polite-expression'&&
   qwenFirstApplies(GUIDED_LEVEL,GUIDED_REVISION,step,semanticEligible,true)
  const socialSemantic=socialPrimary?await timer.time('llm',()=>evaluateQwenFirstAnswer(GUIDED_LEVEL,GUIDED_REVISION,step,result.transcript,abort.signal)):null
  if(res.destroyed||abort.signal.aborted)return
  const socialHybrid=socialPrimary?resolveQwenFirstDecision(socialRuleAccepted,socialSemantic):null
  const socialAccepted=socialHybrid?socialHybrid.accepted:socialRuleAccepted
  if(socialHybrid&&process.env.TALKORA_GUIDED_TURN_TIMING==='true')logger.info('Qwen-first authority',{lessonId:GUIDED_LEVEL,stepId:step.id,mode:semanticMode(),accepted:socialAccepted,source:socialSemantic?.source??'NONE',semanticPath:semanticDecisionPath(socialSemantic),disagreement:socialHybrid.disagreement,independent:step.independent,social:true})
  const spoken=await timer.time('llm',()=>guidedSocialReply(step,social,abort.signal))
  if(res.destroyed||abort.signal.aborted)return
  // A natural social reply stands alone. Reopen the mic after it, without
  // forcing the same English instruction into every greeting.
  const language=spokenLanguage(social.locale)
  const socialRecall=!socialAccepted&&step.independent?independentRecallRetry(step,social.locale,spoken.reply):null
  let message=socialRecall?.message??spoken.reply,teachingSource:string=spoken.source
  const retainedContext=!socialAccepted&&!step.independent&&context&&fields.teacherContext?fields.teacherContext:undefined
  if(!socialAccepted&&await offerProgressive(message,language,'',teachingSource,retainedContext))return
  let audio
  try{audio=await timer.time('tts',()=>azure(message,language,abort.signal,socialRecall?.englishReturn||undefined))}
  catch(error){
   if(teachingSource!=='QWEN_CONVERSATION'||abort.signal.aborted)throw error
   message=socialRecall?independentRecallRetry(step,social.locale,social.fallback).message:social.fallback;teachingSource='AUTHORED_GREETING'
   audio=await timer.time('tts',()=>azure(message,language,abort.signal,socialRecall?.englishReturn||undefined))
  }
  if(!res.destroyed&&!abort.signal.aborted){
   const timing=timer.finish().steps
   res.setHeader('Server-Timing',serverTimingHeader(timing))
   if(process.env.TALKORA_GUIDED_TURN_TIMING==='true')logger.info('Class1 guided turn timing',{...timing,language,teachingSource,accepted:socialAccepted})
   res.setHeader('Cache-Control','no-store')
   ok(res,{message,language,englishReturn:socialRecall?.englishReturn??'',heard:true,retry:!socialAccepted,advance:socialAccepted,teachingSource,mode:runMode,...(socialPrimary?{evaluationSource:socialHybrid?.evaluationSource,semanticSource:socialSemantic?.source??'NONE',semanticVerdict:socialSemantic?.verdict??null,semanticPath:semanticDecisionPath(socialSemantic)}:{}),...audio,...(retainedContext?{teacherContext:retainedContext}:{}),...(socialAccepted?{ticket:issueModeTicket(access,'accepted',runMode)}:{})})
  }
  return
 }
 const identity=teacherIdentityQuestion(result.transcript,observed)
 if(identity&&!step.independent){
  const generated=conversationEnabled()?await timer.time('llm',()=>guidedConversation(step,'What is your name?',identity,abort.signal,false)):null
  if(res.destroyed||abort.signal.aborted)return
  const verified=generated&&matchesTeacherIdentity(generated,identity)?generated:null
  const message=verified||teacherIdentityReply(identity),language=spokenLanguage(identity),teachingSource=verified?'QWEN_CONVERSATION':'AUTHORED_IDENTITY'
  const retainedContext=context&&fields.teacherContext?fields.teacherContext:undefined
  if(await offerProgressive(message,language,'',teachingSource,retainedContext))return
  const audio=await timer.time('tts',()=>azure(message,language,abort.signal))
  if(!res.destroyed&&!abort.signal.aborted){res.setHeader('Cache-Control','no-store');ok(res,{message,language,englishReturn:'',heard:true,retry:true,advance:false,teachingSource,...audio,...(retainedContext?{teacherContext:retainedContext}:{})})}
  return
 }
 const semanticHelp=semanticHelpIntent(result.transcript)
 if(process.env.TALKORA_ADAPTIVE_RETRY_ENABLED==='true'&&semanticMode()==='approve'&&universalSemanticEnabled()&&activeRubric&&!practice&&semanticHelp){
  const reply=semanticTaskHelp(semanticHelp,observed,step.text,observed==='en'?step.text:guidedSpokenSupport(step,observed),step.independent,activeRubric.grammar)
  const language=spokenLanguage(observed),audio=await timer.time('tts',()=>azure(reply.message,language,abort.signal,reply.englishReturn||undefined))
  if(!res.destroyed&&!abort.signal.aborted)ok(res,{...audio,...reply,language,heard:true,retry:true,advance:false,teachingSource:'AUTHORED',retryStrategy:step.independent?'REPEAT_QUESTION':semanticHelp})
  return
 }
 const help=answerMatches?null:explicitPracticeHelp(practice,result.transcript,observed)
 if(practice&&help){
  const reply=practiceHelp(practice,help.intent,help.locale,help.locale==='en'?step.text:guidedSpokenSupport(step,help.locale))
  const acknowledgement=await timer.time('llm',()=>practiceAcknowledgement(practice,help.locale,abort.signal))
  if(res.destroyed||abort.signal.aborted)return
  const message=[acknowledgement,reply.message].filter(Boolean).join(' '),language=spokenLanguage(reply.locale)
  const teachingSource=acknowledgement?'QWEN_GROUNDED_PRACTICE':'AUTHORED'
  if(await offerProgressive(message,language,reply.englishReturn,teachingSource,reply.teacherContext))return
  const audio=await timer.time('tts',()=>azure(message,language,abort.signal,reply.englishReturn||undefined))
  if(!res.destroyed&&!abort.signal.aborted)ok(res,{...audio,message,language,englishReturn:reply.englishReturn,heard:true,retry:true,advance:false,teachingSource,coachingStage:reply.stage,teacherContext:reply.teacherContext})
  return
 }
 // A tentative correct answer (for example, Sarvam's 'bag?') is not a
 // vocabulary question. Explicit questions/requests still receive help.
 const directMeaning=answerMatches?null:vocabularyQuestion(result.transcript,observed)
 const meaning=answerMatches?null:directMeaning??(!step.independent&&context?.kind==='vocabulary'?vocabularyFollowUp(result.transcript,observed,context.topic):null)
 if(meaning){
  // Keep the factual definition authoritative. Qwen may acknowledge a doubt,
  // but cannot replace a known translation with an invented one.
  const generated=conversationEnabled()?await timer.time('llm',()=>guidedConversation(step,directMeaning?result.transcript:'Please explain '+meaning.words.join(' and ')+' again.',meaning.locale,abort.signal,false)):null
  if(res.destroyed||abort.signal.aborted)return
  const allowed=meaning.locale==='hi'?['अच्छा सवाल!','ज़रूर!']:meaning.locale==='mr'?['छान प्रश्न!','नक्की!']:['Good question!','Of course!','Great question!']
  const acknowledgement=!step.independent&&generated&&allowed.includes(generated)?generated:''
  const example=step.independent?'':meaning.englishReturn+' '+(meaning.locale==='en'?step.text:'Now try in English.')
  const recall=step.independent?independentRecallRetry(step,meaning.locale,deferVocabularyQuestion(meaning.locale)):null
  const message=recall?recall.message:[acknowledgement,meaning.message,meaning.locale==='en'?example:''].filter(Boolean).join(' ')
  const englishReturn=recall?.englishReturn??(meaning.locale==='en'?'':example)
  const language=spokenLanguage(meaning.locale)
  const contextToken=!step.independent&&meaning.words.length===1?issueTeacherContext(contextScope,{kind:'vocabulary',topic:meaning.words[0],attempts:Math.min(12,(context?.attempts??0)+1)},classroomVocabularyTopics):undefined
  if(await offerProgressive(message,language,englishReturn,acknowledgement?'QWEN_GROUNDED_VOCABULARY':'AUTHORED_VOCABULARY',contextToken))return
  const audio=await timer.time('tts',()=>azure(message,language,abort.signal,englishReturn||undefined))
  if(!res.destroyed&&!abort.signal.aborted){
   const timing=timer.finish().steps
   const teachingSource=acknowledgement?'QWEN_GROUNDED_VOCABULARY':'AUTHORED_VOCABULARY'
   res.setHeader('Server-Timing',serverTimingHeader(timing))
   if(process.env.TALKORA_GUIDED_TURN_TIMING==='true')logger.info('Class1 guided turn timing',{...timing,language,teachingSource,accepted:false})
   res.setHeader('Cache-Control','no-store')
   const teacherContext=!step.independent&&meaning.words.length===1?issueTeacherContext(contextScope,{kind:'vocabulary',topic:meaning.words[0],attempts:Math.min(12,(context?.attempts??0)+1)},classroomVocabularyTopics):undefined
   ok(res,{message,language,englishReturn,heard:true,retry:true,advance:false,teachingSource,...audio,...(teacherContext?{teacherContext}:{})})
  }
  return
 }
 // Universal semantic approval is opt-in per pilot or exact authorized school revision.
 // Social/help stay protected; independent recall requires separately enabled exact scope.
 const mode=semanticMode()
 const primary=qwenFirstApplies(GUIDED_LEVEL,GUIDED_REVISION,step,semanticEligible,category!=='silence')
 const universal=primary
  ?await timer.time('llm',()=>evaluateQwenFirstAnswer(GUIDED_LEVEL,GUIDED_REVISION,step,result.transcript,abort.signal))
  :category==='partial'&&!answerMatches&&universalSemanticEnabled()&&semanticEligible&&!step.independent&&!!registeredRubric(GUIDED_LEVEL,GUIDED_REVISION,step)
   ?await timer.time('llm',()=>evaluateUniversalAnswer(GUIDED_LEVEL,GUIDED_REVISION,step,result.transcript,abort.signal)):null
 const semantic=!universalSemanticEnabled()&&category==='partial'&&!answerMatches&&mode!=='off'&&guidedPilotEligible(req.auth)
  ?await timer.time('llm',()=>requestSemanticVerdict(step,result.transcript,abort.signal)):null
 if(res.destroyed||abort.signal.aborted)return
 if(semantic)logger.info('Class1 semantic evaluation',{mode,verdict:semantic})
 if(process.env.TALKORA_GUIDED_TURN_TIMING==='true')logger.info('Guided validation decision',{lessonId:GUIDED_LEVEL,stepId:step.id,mode,semanticEligible,ruleAccepted:answerMatches,independent:step.independent,primary,validationScope:primary?'QWEN_ELIGIBLE':registeredLessonWideRubric(GUIDED_LEVEL,GUIDED_REVISION,step)?'LESSON_WIDE_NOT_ACTIVE':registeredRubric(GUIDED_LEVEL,GUIDED_REVISION,step)?'LEGACY_REGISTERED':'LOCAL_ONLY',semanticSource:universal?.source??(semantic?'QWEN_SEMANTIC':'NONE'),semanticVerdict:universal?.verdict??semantic??null,semanticPath:semantic?'QWEN_VERDICT':semanticDecisionPath(universal)})
 const hybrid=primary?resolveQwenFirstDecision(answerMatches,universal,mode):null
 const accepted=hybrid?hybrid.accepted:answerMatches||(mode==='approve'&&(semantic==='match'||universal?.verdict==='match'))
 const evaluationSource=hybrid?hybrid.evaluationSource:answerMatches?'RULE':accepted?(universal?.source??'QWEN_SEMANTIC'):'RETRY'
 if(hybrid&&process.env.TALKORA_GUIDED_TURN_TIMING==='true')logger.info('Qwen-first authority',{lessonId:GUIDED_LEVEL,stepId:step.id,mode,accepted,source:universal?.source??'NONE',semanticPath:semanticDecisionPath(universal),disagreement:hybrid.disagreement})
 const translation=accepted||step.independent?null:guidedTranslation(step,result.transcript,observed)
 const locale=accepted?'en':translation?.locale??observed
 const personalized=accepted||translation?null:practiceRetry(practice,universal?.verdict,locale,locale==='en'?step.text:guidedSpokenSupport(step,locale))
 const adaptive=personalized||translation?null:adaptiveSemanticRetry(activeRubric,universal?.verdict,locale,accepted,step.independent)
 const previous=guidedSteps.slice(0,access.cursor).reverse().find(s=>s.sessionId===step.sessionId&&s.kind==='model'&&s.cue===step.cue)
 // Use only authored content. Independent recall never reveals the answer.
 const model=step.independent?'':previous?.text||''
 // All recognized turns receive Qwen feedback when enabled. Independent and
 // sensitive turns use a categorical observation and exact encouragement choices.
 const fastRecall=process.env.TALKORA_GUIDED_FAST_RECALL_FEEDBACK==='true'&&step.independent&&universal?.source==='QWEN_SEMANTIC'
 const fastSemantic=fastSemanticFeedback(primary,universal)
 const conversational=!personalized&&!adaptive&&!fastRecall&&!fastSemantic&&category!=='silence'&&conversationEnabled()
 const generated=conversational?await timer.time('llm',()=>guidedConversation(step,result.transcript,locale,abort.signal,accepted)):null
 if(res.destroyed||abort.signal.aborted)return
 const naturalReply=generated
 // Do not incur a second Qwen inference after a conversation timeout.
 const action=!personalized&&!adaptive&&!conversational&&!fastRecall&&!fastSemantic&&!accepted&&(category==='partial'||category==='help')?await timer.time('llm',()=>chooseGuidedCoachAction(step,locale,category,!!model,abort.signal)):null
 if(res.destroyed||abort.signal.aborted)return
 const pictureHint=accepted?'':guidedPictureRetryHint(step)
 const hint=step.independent?'':model&&(!action||action==='MODEL')?model+' ':''
 const localized=locale!=='en'?localizedCheckpointFeedback(locale,accepted,step.independent,guidedSpokenSupport(step,locale),pictureHint||((action==='BRIDGE_MODEL'&&model?model+' ':'')+step.text)):null
 const authoredMessage=personalized?.message??(adaptive?adaptive.message+' '+(locale==='en'?step.text:guidedSpokenSupport(step,locale)):null)??translation?.message??localized?.message??(accepted?spokenPraise('en'):category==='silence'?spokenRetry('en')+(pictureHint?' '+pictureHint:''):step.independent?'Take your time. Try again on your own.':(action==='REPEAT'?'':category==='help'?'Let me help you. ':'Good try. ')+(pictureHint||hint+step.text))
 const recall=!accepted&&step.independent?independentRecallRetry(step,locale,naturalReply??spokenRetry(locale)):null
 const message=recall?recall.message:naturalReply?(accepted||(!translation&&directTeachingDoubt(result.transcript))?naturalReply:naturalReply+' '+(translation?.message??(locale==='en'?(pictureHint||step.text):guidedSpokenSupport(step,locale)))):authoredMessage
 const language=spokenLanguage(locale)
 const englishReturn=recall?.englishReturn??(personalized?personalized.englishReturn:adaptive?'':translation?.englishReturn??localized?.englishReturn??'')
 // If Azure rejects generated text, use the reviewed fallback rather than
 // break the lesson. Advancement depends only on server-side accepted evidence.
 if(!accepted&&category!=='silence'&&await offerProgressive(message,language,englishReturn,generated?'QWEN_CONVERSATION':action?'QWEN':'AUTHORED',personalized?.teacherContext))return
 let spokenMessage=message
 let usedGenerated=!!generated
 let audio
 try{audio=await timer.time('tts',()=>azure(message,language,abort.signal,englishReturn||undefined))}
 catch(error){
  if(!naturalReply||abort.signal.aborted)throw error
  spokenMessage=recall?independentRecallRetry(step,locale).message:authoredMessage;usedGenerated=false
  audio=await timer.time('tts',()=>azure(spokenMessage,language,abort.signal,englishReturn||undefined))
 }
 if(!res.destroyed&&!abort.signal.aborted){
  const timing=timer.finish().steps
  const teachingSource=usedGenerated?'QWEN_CONVERSATION':action?'QWEN':'AUTHORED'
  res.setHeader('Server-Timing',serverTimingHeader(timing))
  if(process.env.TALKORA_GUIDED_TURN_TIMING==='true')logger.info('Class1 guided turn timing',{...timing,language,teachingSource,accepted,translation:!!translation})
  res.setHeader('Cache-Control','no-store')
  ok(res,{message:spokenMessage,language,englishReturn,heard:category!=='silence',retry:!accepted,advance:accepted,teachingSource,evaluationSource,mode:runMode,...(primary?{semanticSource:universal?.source??'NONE',semanticVerdict:universal?.verdict??null,semanticPath:semanticDecisionPath(universal)}:{}),...(adaptive?{retryStrategy:adaptive.strategy}:{}),...(personalized?{coachingStage:personalized.stage,teacherContext:personalized.teacherContext}:{}),...audio,...(accepted?{ticket:issueModeTicket(access,'accepted',runMode)}:{})})
 }
}))
export default router
