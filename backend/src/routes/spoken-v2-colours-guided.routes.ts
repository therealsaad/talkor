import {intelligenceEnabled,scopedMeaningQuestion} from '../services/semantic-intelligence'
import {createTurnTimer,serverTimingHeader} from '../services/kg-turn-timing'
import {logger} from '../utils/logger'
import {Router} from 'express'
import {once} from 'node:events'
import {guidedProgressiveEnabled,guidedProgressiveReplies,withGuidedProgressiveReply} from '../services/guided-progressive-reply'
import {guidedRealtimeEnabled,issueGuidedRealtimeTicket} from '../services/realtime-stt.service'
import {guidedRecognitionReceipts} from '../services/guided-recognition-receipts'
import {acceptedVoiceTimingId} from '../services/voice-latency-context'
import {z} from 'zod'
import {voiceMediaLimiter,guidedSchoolVoiceLimiter} from '../middleware/rateLimit'
import {guidedTurnAdmission} from '../services/guided-turn-admission'
import {parseVoiceUpload,type VoiceUploadRequest} from '../middleware/voice-upload'
import {catchAsync} from '../utils/catchAsync'
import {ApiError} from '../utils/ApiError'
import {ok} from '../utils/ApiResponse'
import {getSpeechProvider} from '../providers/speech'
import {isSupportedVoiceAudioMimeType} from '../schemas/voice.schema'
import {personalizedPractice,explicitPracticeHelp,practiceHelp,practiceRetry,practiceAcknowledgement} from '../services/personalized-practice'
import {semanticSchoolRolloutAllowed} from '../services/semantic-school-rollout'
import {rememberAcknowledgedStep} from '../services/guided-learning-memory'
import {adaptiveSemanticRetry,semanticHelpIntent,semanticTaskHelp} from '../services/semantic-adaptive-retry'
import {evaluateUniversalAnswer,universalSemanticEnabled,registeredLessonWideRubric,registeredValidationRubric,semanticDecisionPath} from '../services/universal-semantic-answer'
import {qwenFirstApplies,evaluateQwenFirstAnswer,resolveQwenFirstDecision} from '../services/qwen-first-validation'
import {semanticMode} from '../services/semantic-answer-evaluator'
import {classifyColoursAttempt,coloursDraft,COLOURS_LEVEL} from '../curriculum/spoken-v2/colours-authoring'
import {automaticSpokenLocale,spokenLanguage,spokenPraise,spokenRetry,independentRecallRetry} from '../curriculum/spoken-v2/spoken-language-support'
import {coloursBrainEncouragement} from '../services/colours-brain-encouragement'
import {guidedSocialReply} from '../services/guided-classroom-conversation'
import {classroomGreeting} from '../curriculum/spoken-v2/classroom-greetings'
import {fastSemanticFeedback} from '../services/guided-fast-semantic-feedback'
import {coloursPublicState,coloursSteps,coloursStudentAccess,requireColoursStep,verifyColoursAudio,acknowledgeColours} from '../services/colours-guided-progress'
import {guidedTicket,verifyGuidedTicket,guidedPilotEligible} from '../services/guided-classroom-access'
import {acknowledgeGuidedReplay,deriveRunMode,isReplayMode,issueModeTicket,readGuidedReplay,startGuidedReplay,verifyModeTicket} from '../services/guided-replay-progress'
import {readSpokenNarration} from '../services/spoken-v2-fixed-narration'
import {azure,checkProvider} from './spoken-v2-voice-handlers'
const router=Router()
// Separate, development-only pilot: existing consent, media and cursor gates still run.
const coloursProgressiveEnabled=(actor:Parameters<typeof guidedPilotEligible>[0])=>
 process.env.TALKORA_COLOURS_GUIDED_PROGRESSIVE_ENABLED==='true'&&guidedProgressiveEnabled()&&guidedPilotEligible(actor)
const schema=z.object({sessionId:z.string().max(80),locale:z.enum(['en','hi','mr']),ticket:z.string().max(4096).optional(),mode:z.enum(['learning','resume','replay']).optional()}).strict()
function input(body:unknown){const p=schema.safeParse(body);if(!p.success)throw ApiError.badRequest('Invalid teaching request');return p.data}
async function resolveColoursRun(access:Awaited<ReturnType<typeof coloursStudentAccess>>,requestedMode:unknown){
 if(!isReplayMode(requestedMode))return {active:access,mode:deriveRunMode(requestedMode,access.cursor,coloursSteps.length),replayCount:0}
 const replay=await readGuidedReplay(access.id,coloursSteps.length)
 const step=coloursSteps[replay.cursor]
 return {active:{...access,cursor:replay.cursor,step,state:coloursPublicState(replay.cursor)},mode:'replay' as const,replayCount:replay.replayCount}
}
router.use((_req,res,next)=>{res.setHeader('Cache-Control','no-store');next()})
router.get('/availability',catchAsync(async(req,res)=>{
 const access=await coloursStudentAccess(req.auth);checkProvider()
 const run=await resolveColoursRun(access,req.query.mode)
 ok(res,{available:true,classroomMode:'guided',mode:run.mode,guidedState:run.active.state,replayCount:run.replayCount,canonicalProgress:{cursor:access.cursor,total:access.state.total,complete:access.state.step===null,practisedSessionIds:access.state.practisedSessionIds},conversationConfigured:process.env.TALKORA_COLOURS_QWEN_ENABLED==='true'&&process.env.TALKORA_TEACHER_CONTRACT_V2==='true',guidedRealtime:guidedRealtimeEnabled('colours')&&guidedPilotEligible(req.auth),guidedProgressive:coloursProgressiveEnabled(req.auth)})
}))
router.post('/guided/replay/start',catchAsync(async(req,res)=>{
 const access=await coloursStudentAccess(req.auth);checkProvider()
 const replay=await startGuidedReplay({canonicalId:access.id,schoolId:access.actor.schoolId!,studentId:access.actor.id,lessonId:access.lessonId,revision:coloursDraft.revision},coloursSteps.length)
 ok(res,{available:true,classroomMode:'guided',mode:'replay',guidedState:coloursPublicState(replay.cursor),replayCount:replay.replayCount,canonicalProgress:{cursor:access.cursor,total:access.state.total,complete:access.state.step===null,practisedSessionIds:access.state.practisedSessionIds}})
}))
router.post('/guided/prompt',voiceMediaLimiter,guidedSchoolVoiceLimiter,catchAsync(async(req,res)=>{
 const p=input(req.body),access=await coloursStudentAccess(req.auth)
 const {active,mode}=await resolveColoursRun(access,p.mode)
 const step=requireColoursStep(active,p.sessionId)
 checkProvider()
 const abort=new AbortController();res.once('close',()=>{if(!res.writableEnded)abort.abort()})
 const audio=await readSpokenNarration(step.line)
 verifyColoursAudio(active,audio.audioBase64)
 const supportText=p.locale==='en'?null:step.localized[p.locale]
 const support=supportText?await azure(supportText,spokenLanguage(p.locale),abort.signal):null
 if(!res.destroyed&&!abort.signal.aborted)ok(res,{...audio,listenAfter:step.listenAfter,mode,ticket:issueModeTicket(active,step.listenAfter?'prompt':'taught',mode),...(support&&supportText?{support:{...support,text:supportText,language:spokenLanguage(p.locale)}}:{})})
}))
router.post('/guided/ack',catchAsync(async(req,res)=>{
 const p=input(req.body),access=await coloursStudentAccess(req.auth)
 if(isReplayMode(p.mode)){
  const state=await acknowledgeGuidedReplay(coloursSteps,access.id,p.sessionId,p.ticket,coloursPublicState)
  ok(res,state)
  return
 }
 const state=await acknowledgeColours(access,p.sessionId,p.ticket)
 await rememberAcknowledgedStep(access,state.cursor,p.sessionId,COLOURS_LEVEL,coloursDraft.revision,process.env.TALKORA_COLOURS_REVIEW_HASH||'','colours')
 ok(res,state)
}))
router.post('/guided/retry',voiceMediaLimiter,guidedSchoolVoiceLimiter,catchAsync(async(req,res)=>{
 const p=input(req.body),access=await coloursStudentAccess(req.auth)
 const {active,mode}=await resolveColoursRun(access,p.mode)
 const step=requireColoursStep(active,p.sessionId)
 if(!step.listenAfter)throw ApiError.badRequest('No speaking task')
 verifyModeTicket(active,p.ticket,['prompt'],mode);checkProvider()
 const abort=new AbortController();res.once('close',()=>{if(!res.writableEnded)abort.abort()})
 const recall=step.independent?independentRecallRetry(step,p.locale):null
 const message=recall?.message??spokenRetry(p.locale),language=spokenLanguage(p.locale),englishReturn=recall?.englishReturn??'',audio=await azure(message,language,abort.signal,englishReturn||undefined)
 if(!res.destroyed&&!abort.signal.aborted)ok(res,{...audio,message,language,englishReturn,heard:false,retry:true,advance:false})
}))
router.post('/guided/realtime-ticket',voiceMediaLimiter,guidedSchoolVoiceLimiter,catchAsync(async(req,res)=>{
 const p=input(req.body),authorization=req.headers.authorization||''
 if(!req.auth||req.auth.role!=='STUDENT'||!authorization.startsWith('Bearer ')||!p.ticket)throw ApiError.forbidden()
 const ticket=await issueGuidedRealtimeTicket(req.auth.id,p.sessionId,authorization.slice(7),p.ticket,'colours',req.headers['x-talkora-latency-id'])
 ok(res,ticket)
}))
router.post('/guided/progressive-reply',voiceMediaLimiter,guidedSchoolVoiceLimiter,guidedTurnAdmission,catchAsync(async(req,res)=>{
 const parsed=schema.extend({streamTicket:z.string().regex(/^[a-f0-9]{48}$/)}).safeParse(req.body)
 if(!parsed.success||!coloursProgressiveEnabled(req.auth))throw ApiError.forbidden()
 const p=parsed.data,access=await coloursStudentAccess(req.auth)
 const {active,mode}=await resolveColoursRun(access,p.mode)
 const step=requireColoursStep(active,p.sessionId)
 if(!step.listenAfter||step.independent)throw ApiError.forbidden()
 verifyModeTicket(active,p.ticket,['prompt'],mode);checkProvider()
 const scope={activity:active.id,step:step.id,authorization:req.headers.authorization||'',promptTicket:p.ticket||''}
 const abort=new AbortController()
 res.once('close',()=>{if(!res.writableEnded)abort.abort()})
 await withGuidedProgressiveReply(scope,p.streamTicket,abort.signal,async body=>{
  const reader=body.getReader()
  try{
   res.setHeader('Cache-Control','no-store')
   res.setHeader('Content-Type','application/x-ndjson')
   res.setHeader('X-Accel-Buffering','no')
   while(!abort.signal.aborted&&!res.destroyed){
    const chunk=await reader.read();if(chunk.done){if(!res.destroyed)res.end();return}
    if(abort.signal.aborted||res.destroyed)return
    if(!res.write(chunk.value))await once(res,'drain',{signal:abort.signal})
   }
  }catch(error){if(res.headersSent)res.destroy();else throw error}
  finally{await reader.cancel().catch(()=>undefined);reader.releaseLock()}
 })
}))
router.post('/guided/turn',voiceMediaLimiter,guidedSchoolVoiceLimiter,guidedTurnAdmission,parseVoiceUpload,catchAsync(async(req,res)=>{
 const timer=createTurnTimer()
 const upload=req as VoiceUploadRequest,fields=upload.voiceFields||{}
 const p=input({sessionId:fields.sessionId,locale:fields.locale,ticket:fields.ticket,mode:fields.mode})
 const canonicalAccess=await coloursStudentAccess(req.auth)
 const {active:access,mode}=await resolveColoursRun(canonicalAccess,p.mode)
 const step=requireColoursStep(access,p.sessionId)
 if(!step.listenAfter)throw ApiError.badRequest('No speaking task')
 verifyModeTicket(access,p.ticket,['prompt'],mode);checkProvider()
 const turnTeacherContext=mode==='replay'&&access.cursor===0?undefined:fields.teacherContext
 const file=upload.voiceFile,durationMs=Number(fields.durationMs)
 if(!file||!file.size||file.size>4*1024*1024||!isSupportedVoiceAudioMimeType(file.mimetype)||!Number.isFinite(durationMs)||durationMs<250||durationMs>12000)throw ApiError.badRequest('Invalid recording')
 const abort=new AbortController();res.once('close',()=>{if(!res.writableEnded)abort.abort()})
 const provider=getSpeechProvider()
 if(provider.name!=='sarvam')throw ApiError.serviceUnavailable('Sarvam is required')
 const scope={activity:access.id,step:step.id,authorization:req.headers.authorization||'',promptTicket:p.ticket||''}
 // Same bounded recording is always available for REST fallback. Only the
 // server-issued, exact-scope final receipt can skip the duplicate STT call.
 const realtime=guidedRealtimeEnabled('colours')&&guidedPilotEligible(req.auth)?await guidedRecognitionReceipts.consume(scope,fields.recognitionReceipt):null
 const result=await timer.time('stt',async():Promise<Awaited<ReturnType<typeof provider.transcribe>>>=>realtime?{...realtime,available:true}:provider.transcribe({audioBase64:file.buffer.toString('base64'),mimeType:file.mimetype,durationMs,detectLanguage:true,signal:abort.signal}))
 if(res.destroyed||abort.signal.aborted)return
 if(!result.available)throw ApiError.provider('Speech recognition unavailable')
 const timingId=acceptedVoiceTimingId(req.headers['x-talkora-latency-id'])
 if(process.env.TALKORA_GUIDED_TURN_TIMING==='true')logger.info('Guided recognition transport',{unit:'colours',transport:realtime?'REALTIME':'REST',...(timingId?{timingId}:{})})
 const category=classifyColoursAttempt(step,result.transcript)
 // Access and prompt receipt were verified above. School-wide AI still requires an exact revision opt-in.
 const semanticEligible=guidedPilotEligible(req.auth)||semanticSchoolRolloutAllowed(req.auth?.schoolId,COLOURS_LEVEL,coloursDraft.revision)
 const activeRubric=semanticEligible?registeredValidationRubric(COLOURS_LEVEL,coloursDraft.revision,step):undefined
 const singleRubric=activeRubric&&(!('targets' in activeRubric)||(Array.isArray(activeRubric.targets)&&activeRubric.targets.length===1))?activeRubric:undefined
 const practice=personalizedPractice(singleRubric,scope,turnTeacherContext,semanticEligible,step.independent)
 const observed=automaticSpokenLocale(result.transcript,result.languageCode,p.locale)
 const greeting=process.env.TALKORA_COLOURS_SOCIAL_ENABLED==='true'&&guidedPilotEligible(req.auth)?classroomGreeting(result.transcript,observed):null
 if(greeting){
  // Only canonical, closed social intents can cross the brain boundary.
  // Independent recall never receives generated coaching or the target.
  const social=step.independent?{reply:greeting.fallback,source:'AUTHORED_GREETING'}:
   await timer.time('llm',()=>guidedSocialReply(step,greeting,abort.signal,{lessonId:COLOURS_LEVEL,revision:coloursDraft.revision}))
  if(res.destroyed||abort.signal.aborted)return
  const recall=step.independent?independentRecallRetry(step,greeting.locale,social.reply):null
  const message=recall?.message??(social.reply+' '+step.localized[greeting.locale]),language=spokenLanguage(greeting.locale),englishReturn=recall?.englishReturn??''
  const audio=await timer.time('tts',()=>azure(message,language,abort.signal,englishReturn||undefined))
  if(!res.destroyed&&!abort.signal.aborted)ok(res,{...audio,message,language,englishReturn,heard:true,retry:true,advance:false,teachingSource:social.source})
  return
 }
 const meaning=intelligenceEnabled()&&activeRubric?scopedMeaningQuestion(result.transcript,{targets:step.targets,grammar:activeRubric.grammar,independent:step.independent},observed):null
 const semanticHelp=meaning?'REPEAT_QUESTION':semanticHelpIntent(result.transcript)
 if(process.env.TALKORA_ADAPTIVE_RETRY_ENABLED==='true'&&semanticMode()==='approve'&&universalSemanticEnabled()&&activeRubric&&!practice&&semanticHelp){
  const reply=meaning?.kind==='DEFINE_TERM'?{message:meaning.message+' '+step.localized[observed],englishReturn:''}:semanticTaskHelp(semanticHelp,observed,step.text,step.localized[observed],step.independent,activeRubric.grammar)
  const language=spokenLanguage(observed),audio=await timer.time('tts',()=>azure(reply.message,language,abort.signal,reply.englishReturn||undefined))
  if(!res.destroyed&&!abort.signal.aborted)ok(res,{...audio,...reply,language,heard:true,retry:true,advance:false,teachingSource:'AUTHORED',retryStrategy:meaning?.kind??(step.independent?'REPEAT_QUESTION':semanticHelp)})
  return
 }
 const help=category==='accepted'?null:explicitPracticeHelp(practice,result.transcript,observed)
 if(practice&&help){
  const reply=practiceHelp(practice,help.intent,help.locale,step.localized[help.locale])
  const acknowledgement=await practiceAcknowledgement(practice,help.locale,abort.signal)
  if(res.destroyed||abort.signal.aborted)return
  const message=[acknowledgement,reply.message].filter(Boolean).join(' '),language=spokenLanguage(reply.locale)
  const audio=await azure(message,language,abort.signal,reply.englishReturn||undefined)
  if(!res.destroyed&&!abort.signal.aborted)ok(res,{...audio,message,language,englishReturn:reply.englishReturn,heard:true,retry:true,advance:false,teachingSource:acknowledgement?'QWEN_GROUNDED_PRACTICE':'AUTHORED',coachingStage:reply.stage,teacherContext:reply.teacherContext})
  return
 }
 const primary=qwenFirstApplies(COLOURS_LEVEL,coloursDraft.revision,step,semanticEligible,category!=='silence')
 const semantic=primary
  ?await timer.time('llm',()=>evaluateQwenFirstAnswer(COLOURS_LEVEL,coloursDraft.revision,step,result.transcript,abort.signal))
  :category==='retry'&&universalSemanticEnabled()&&semanticEligible&&!step.independent
   ?await timer.time('llm',()=>evaluateUniversalAnswer(COLOURS_LEVEL,coloursDraft.revision,step,result.transcript,abort.signal)):null
 if(res.destroyed||abort.signal.aborted)return
 const hybrid=primary?resolveQwenFirstDecision(category==='accepted',semantic):null
 const accepted=hybrid?hybrid.accepted:category==='accepted'||(semanticMode()==='approve'&&semantic?.verdict==='match')
 const evaluationSource=hybrid?hybrid.evaluationSource:category==='accepted'?'RULE':accepted?semantic?.source:'RETRY'
 if(hybrid&&process.env.TALKORA_GUIDED_TURN_TIMING==='true')logger.info('Qwen-first authority',{lessonId:COLOURS_LEVEL,stepId:step.id,mode:semanticMode(),accepted,source:semantic?.source??'NONE',semanticPath:semanticDecisionPath(semantic),disagreement:hybrid.disagreement})
 if(process.env.TALKORA_GUIDED_TURN_TIMING==='true')logger.info('Guided validation decision',{lessonId:COLOURS_LEVEL,stepId:step.id,mode:semanticMode(),semanticEligible,primary,independent:step.independent,validationScope:primary?'QWEN_ELIGIBLE':registeredLessonWideRubric(COLOURS_LEVEL,coloursDraft.revision,step)?'LESSON_WIDE_NOT_ACTIVE':'LEGACY_OR_LOCAL',ruleAccepted:category==='accepted',semanticSource:semantic?.source??'NONE',semanticVerdict:semantic?.verdict??null,semanticPath:semanticDecisionPath(semantic)})
 const locale=accepted?'en':observed
 const personalized=accepted?null:practiceRetry(practice,semantic?.verdict,locale,step.localized[locale])
 const adaptive=personalized?null:adaptiveSemanticRetry(activeRubric,semantic?.verdict,locale,accepted,step.independent)
 const fastRecall=process.env.TALKORA_GUIDED_FAST_RECALL_FEEDBACK==='true'&&step.independent&&semantic?.source==='QWEN_SEMANTIC'
 const fastSemantic=fastSemanticFeedback(primary,semantic)
 const coached=personalized||adaptive||category==='silence'||fastRecall||fastSemantic?null:await timer.time('feedback',()=>coloursBrainEncouragement(step.id,accepted,locale,abort.signal))
 if(res.destroyed||abort.signal.aborted)return
 const recall=!accepted&&step.independent?independentRecallRetry(step,locale,coached??spokenRetry(locale)):null
 const message=recall?.message??(personalized?personalized.message:adaptive?adaptive.message+' '+step.localized[locale]:(coached??(accepted?spokenPraise(locale):spokenRetry(locale)))+(!accepted&&category!=='silence'?' '+step.localized[locale]:''))
 const englishReturn=recall?.englishReturn??personalized?.englishReturn??''
 const language=spokenLanguage(locale)
 // Only optional nonfinal feedback may be interrupted. Never stream an
 // accepted answer, independent recall, silence, or required narration.
 if(!accepted&&!step.independent&&category!=='silence'&&fields.progressive==='1'&&coloursProgressiveEnabled(req.auth)){
  const current=await coloursStudentAccess(req.auth)
  const currentRun=await resolveColoursRun(current,p.mode)
  if(currentRun.active.id!==access.id||currentRun.active.cursor!==access.cursor)throw ApiError.conflict('Teaching step changed')
  if(res.destroyed||abort.signal.aborted)return
  const streamTicket=await guidedProgressiveReplies.issue(scope,{text:message,language,englishReturn})
  if(streamTicket){
   res.setHeader('Server-Timing',serverTimingHeader(timer.finish().steps))
   ok(res,{message,language,englishReturn,heard:true,retry:true,advance:false,teachingSource:coached?'QWEN':'AUTHORED',streamTicket,provider:'azure',contentType:'application/x-ndjson',audioBase64:'',evaluationSource,
    ...(primary?{semanticSource:semantic?.source??'NONE',semanticVerdict:semantic?.verdict??null,semanticPath:semanticDecisionPath(semantic)}:{}),
    ...(adaptive?{retryStrategy:adaptive.strategy}:{}),...(personalized?{coachingStage:personalized.stage,teacherContext:personalized.teacherContext}:{})})
   return
  }
 }
 const audio=await timer.time('tts',()=>azure(message,language,abort.signal,englishReturn||undefined))
 if(res.destroyed||abort.signal.aborted)return
 // Recheck grant and exact cursor before issuing evidence; only playback ACK advances.
 const current=await coloursStudentAccess(req.auth)
 const currentRun=await resolveColoursRun(current,p.mode)
 if(currentRun.active.id!==access.id||currentRun.active.cursor!==access.cursor)throw ApiError.conflict('Teaching step changed')
 const timing=timer.finish().steps
 if(!res.destroyed&&!abort.signal.aborted){
 res.setHeader('Server-Timing',serverTimingHeader(timing))
 if(process.env.TALKORA_GUIDED_TURN_TIMING==='true')logger.info('Colours guided turn timing',{...timing,accepted,mode,fastRecall,fastSemantic,semanticSource:semantic?.source??'NONE'})
 ok(res,{...audio,message,language,mode,heard:category!=='silence',retry:!accepted,advance:accepted,evaluationSource,englishReturn,...(primary||semantic?{semanticSource:semantic?.source??'NONE',semanticVerdict:semantic?.verdict??null,semanticPath:semanticDecisionPath(semantic)}:{}),...(adaptive?{retryStrategy:adaptive.strategy}:{}),...(personalized?{coachingStage:personalized.stage,teacherContext:personalized.teacherContext,englishReturn:personalized.englishReturn}:{}),teachingSource:coached?'QWEN':'AUTHORED',...(accepted?{ticket:issueModeTicket(access,'accepted',mode)}:{})})
 }
}))
export default router



