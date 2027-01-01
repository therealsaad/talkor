import {Router} from 'express'
import {z} from 'zod'
import {HEALTH_DOCTOR_DATA,HEALTH_DOCTOR_LEVEL_ID,HEALTH_DOCTOR_REVISION,evaluateHealthDoctorDeterministic,getHealthDoctorListeningBudget,getHealthDoctorSession,isHealthAnswerHidden,type HealthDoctorLocale,type HealthDoctorSession,type HealthDoctorTurnProfile} from '../curriculum/spoken-v2/health-and-doctor'
import {HEALTH_ASSESSMENT_STAGE,HEALTH_TOTAL_STAGES,healthPracticeStep,healthStageTopics,healthCheckPractice,healthPracticeMessage,healthClarification,healthInterruptionHelp} from '../curriculum/spoken-v2/health-and-doctor-practice-steps'
import {healthDoctorPractice} from '../services/health-doctor-practice'
import {issueTeacherContext,readTeacherContext,type TeacherContextScope} from '../services/teacher-turn-context'
import {recordSpokenReportEvent} from '../services/spoken-report-event'
import {getTeacherPortalContext} from '../services/teacher-portal.service'
import {School} from '../models/School'
import {checkProvider,azure} from './spoken-v2-voice-handlers'
import {spokenLanguage} from '../curriculum/spoken-v2/spoken-language-support'
import {voiceMediaLimiter} from '../middleware/rateLimit'
import {parseVoiceUpload,type VoiceUploadRequest} from '../middleware/voice-upload'
import {isSupportedVoiceAudioMimeType} from '../schemas/voice.schema'
import {getSpeechProvider} from '../providers/speech'
import {getAIProvider} from '../providers/ai'
import {env} from '../config/env'
import {catchAsync} from '../utils/catchAsync'
import {ApiError} from '../utils/ApiError'
import {ok} from '../utils/ApiResponse'

const sessionIdSchema=z.string().regex(/^spoken-v2-g05-l02-s(?:0[1-9]|1[0-6])$/)
const localeSchema=z.enum(['en','hi','mr']).default('en')
const modeSchema=z.enum(['learning','replay']).default('learning')
const teacherToken=z.string().min(10).max(2048)
const promptSchema=z.object({sessionId:sessionIdSchema,locale:localeSchema,mode:modeSchema,hintLevel:z.number().int().min(0).max(3).optional()}).strict()
const answerSchema=z.object({sessionId:sessionIdSchema,locale:localeSchema,mode:modeSchema,ticket:teacherToken,teacherContext:teacherToken.optional(),transcript:z.string().trim().min(1).max(1200),inputMode:z.literal('text-accessible').optional(),intent:z.enum(['answer','clarify']).default('answer')}).strict()
const ackSchema=z.object({sessionId:sessionIdSchema,ticket:z.string().min(10).max(4096),mode:modeSchema}).strict()
type Actor=Parameters<typeof healthDoctorPractice.checkTurn>[0]
const budget=(session:HealthDoctorSession,stage:number)=>getHealthDoctorListeningBudget(stage===HEALTH_ASSESSMENT_STAGE?session.turnProfile as HealthDoctorTurnProfile:'short-sentence')
const issue=(scope:TeacherContextScope,sessionId:string,stage:number,attempts:number)=>{
  const topics=healthStageTopics(sessionId)
  const token=issueTeacherContext(scope,{kind:'practice',topic:topics[stage],attempts},topics)
  if(!token)throw ApiError.forbidden()
  return token
}
async function authorizeScope(isStudent:boolean,actor:Actor,authorization:string,sessionId:string,locale:HealthDoctorLocale,mode:'learning'|'replay'){
  const attempt=isStudent?await healthDoctorPractice.checkTurn(actor,sessionId,mode):null
  return {activity:HEALTH_DOCTOR_LEVEL_ID,step:sessionId,authorization,promptTicket:JSON.stringify(['clinic-v2',locale,mode,attempt?.id??'staff'])}
}
function verifyStages(scope:TeacherContextScope,sessionId:string,ticket:unknown,continuedToken:unknown){
  const topics=healthStageTopics(sessionId)
  const initial=readTeacherContext(scope,ticket,topics)
  const continued=continuedToken?readTeacherContext(scope,continuedToken,topics):initial
  if(!initial||initial.topic!==topics[0]||initial.attempts!==0||initial.kind!=='practice'||!continued||continued.kind!=='practice'||continued.attempts>=4)throw ApiError.forbidden()
  return {stage:topics.indexOf(continued.topic),attempts:continued.attempts}
}
async function speak(text:string,locale:HealthDoctorLocale,signal:AbortSignal){
  checkProvider()
  const audio=await azure(text,spokenLanguage(locale),signal)
  if(!audio.audioBase64||signal.aborted)throw ApiError.serviceUnavailable('Classroom narration is unavailable')
  return audio
}
const canCallAI=()=> (env.aiProvider==='qwen'&&Boolean(env.qwenApiKey||env.qwenApiBase))||(env.aiProvider==='groq'&&Boolean(env.groqApiKey))||(env.aiProvider==='openai'&&Boolean(env.openaiApiKey))||(env.aiProvider==='python'&&Boolean(env.aiServiceUrl))

/** AI only adjudicates curriculum-language evidence. In a medical vocabulary
 * lesson, no generated response is rendered or synthesized and no real
 * health concern is sent to the conversational model. Required evidence may
 * never be overridden by a positive AI verdict. */
async function evaluateFinal(session:HealthDoctorSession,transcript:string,locale:HealthDoctorLocale,signal:AbortSignal){
  const result=evaluateHealthDoctorDeterministic(session,transcript,locale)
  if(!result.accepted||result.safetyRedirect||!canCallAI()||signal.aborted)return result
  try{
    const provider=getAIProvider({grade:5,levelId:HEALTH_DOCTOR_LEVEL_ID})
    if(provider.name==='mock')return result
    // Supply only closed-set curriculum evidence, not a child's health transcript.
    const response=await provider.generate({
      studentName:'Class 5 Learner',grade:5,levelId:HEALTH_DOCTOR_LEVEL_ID,levelTitle:'Health and the Doctor',lessonTitle:session.title,activityTitle:session.title,sceneKey:session.scene,
      activityTarget:session.grammarTarget,recentMistakes:[],memoryFacts:['Fictional English exercise only. No health advice. Do not ask for personal health information.'],
      promptContext:'Review the already verified English-language evidence, not a medical situation. Never provide health guidance. Confirm the linguistic target only.',
      studentMessage:JSON.stringify({usedVocabulary:[...result.coreWordsUsed,...result.extendedWordsUsed],grammar:result.grammarSignals,sentences:result.sentenceCount,words:result.wordCount}),
      preferredExplanationLanguage:locale==='mr'?'Marathi':locale==='hi'?'Hindi':'English',unitNumber:2,stage:session.phase,
      allowedVocabulary:[...session.coreWords,...session.extendedWords],learningObjectives:[session.objective,session.grammarTarget],requiredConcepts:session.acceptance.requiredAnyVocab.slice(0,5),achievedConcepts:[...result.coreWordsUsed,...result.extendedWordsUsed],
      hintLevel:0,waitingForRetry:false,retryTargetSkill:result.focusSkill,
    })
    // This is advisory review of evidence, not open-ended semantic speech certification.
    // A provider may corroborate it, but never replace curated feedback or grant a receipt.
    // Provider output is deliberately not used to claim a semantic verdict.
    void response.evaluation
  }catch{/* Deterministic evidence is still authoritative. No child speech is logged. */}
  return result
}

export function createHealthDoctorRouter(audience:'staff'|'student'='staff'){
  const router=Router(),isStudent=audience==='student'
  router.use((_req,res,next)=>{res.setHeader('Cache-Control','no-store');next()})
  if(!isStudent)router.use(catchAsync(async(req,_res,next)=>{
    const actor=req.auth
    if(!actor?.schoolId||!await School.exists({_id:actor.schoolId,status:'active'}))throw ApiError.forbidden()
    if(actor.role==='TEACHER'){
      const context=await getTeacherPortalContext(actor.schoolId,actor.id)
      if(!context.classrooms.some(c=>c.grade===5))throw ApiError.forbidden()
    }else if(actor.role!=='SCHOOL_ADMIN')throw ApiError.forbidden()
    next()
  }))
  if(isStudent){
    router.get('/',catchAsync(async(req,res)=>{
      try{ok(res,{eligible:true,...await healthDoctorPractice.readState(req.auth,'read')})}
      catch(error){if(!(error instanceof ApiError)||error.code!=='FORBIDDEN')throw error;ok(res,{eligible:false})}
    }))
    router.post('/start',catchAsync(async(req,res)=>{ok(res,await healthDoctorPractice.readState(req.auth,'start'))}))
    router.post('/replay/start',catchAsync(async(req,res)=>{ok(res,await healthDoctorPractice.readState(req.auth,'replay'))}))
    router.post('/ack',catchAsync(async(req,res)=>{
      const parsed=ackSchema.safeParse(req.body)
      if(!parsed.success)throw ApiError.badRequest('Invalid acknowledgement')
      const {sessionId,ticket,mode}=parsed.data
      const state=await healthDoctorPractice.acknowledge(req.auth,sessionId,ticket,mode)
      if(mode==='learning')await recordSpokenReportEvent(req.auth,sessionId,ticket)
      ok(res,state)
    }))
  }
  router.get('/plan',catchAsync(async(req,res)=>{
    if(isStudent)await healthDoctorPractice.readState(req.auth)
    ok(res,{levelId:HEALTH_DOCTOR_LEVEL_ID,revision:HEALTH_DOCTOR_REVISION,totalSessions:16,teachingStages:HEALTH_TOTAL_STAGES,audience,
      sessions:HEALTH_DOCTOR_DATA.sessions.map(s=>({id:s.id,order:s.order,title:s.title,scene:s.scene,independent:isHealthAnswerHidden(s),listeningBudget:budget(s,HEALTH_ASSESSMENT_STAGE)}))})
  }))
  router.post('/prompt',voiceMediaLimiter,catchAsync(async(req,res)=>{
    const parsed=promptSchema.safeParse(req.body)
    if(!parsed.success)throw ApiError.badRequest('Invalid clinic prompt')
    const {sessionId,locale,mode}=parsed.data
    const session=getHealthDoctorSession(sessionId)
    if(!session)throw ApiError.notFound()
    const scope=await authorizeScope(isStudent,req.auth,req.headers.authorization||'',sessionId,locale,mode)
    const text=healthPracticeStep(session,0)!.prompt[locale]
    const abort=new AbortController()
    res.once('close',()=>{if(!res.writableEnded)abort.abort()})
    const audio=await speak(text,locale,abort.signal)
    if(!res.destroyed&&!abort.signal.aborted)ok(res,{...audio,text,ticket:issue(scope,sessionId,0,0),stage:0,listenAfter:true,listeningBudget:budget(session,0),sentenceMode:session.sentenceMode,sentenceTemplate:session.sentenceTemplate})
  }))
  router.post('/word',voiceMediaLimiter,catchAsync(async(req,res)=>{
    const parsed=z.object({sessionId:sessionIdSchema,word:z.string().trim().min(1).max(48),mode:modeSchema}).strict().safeParse(req.body)
    if(!parsed.success)throw ApiError.badRequest('Invalid vocabulary request')
    const {sessionId,word,mode}=parsed.data
    const session=getHealthDoctorSession(sessionId)
    if(!session||isHealthAnswerHidden(session))throw ApiError.forbidden()
    if(isStudent)await healthDoctorPractice.checkTurn(req.auth,sessionId,mode)
    const words=[...session.coreWords,...session.extendedWords,...HEALTH_DOCTOR_DATA.characters.filter(c=>session.characters.includes(c.id)).map(c=>c.name),
      ...(session.order===9?HEALTH_DOCTOR_DATA.pronunciationLab.pSounds.words:session.order===10?HEALTH_DOCTOR_DATA.pronunciationLab.tkSounds.words:[])]
    const canonical=words.find(w=>w.toLowerCase()===word.toLowerCase())
    if(!canonical)throw ApiError.forbidden()
    const abort=new AbortController()
    res.once('close',()=>{if(!res.writableEnded)abort.abort()})
    const audio=await speak(canonical,'en',abort.signal)
    if(!res.destroyed&&!abort.signal.aborted)ok(res,audio)
  }))
  async function finishTurn(actor:Actor,session:HealthDoctorSession,mode:'learning'|'replay',scope:TeacherContextScope,stage:number,attempts:number,transcript:string,locale:HealthDoctorLocale,signal:AbortSignal,inputMode?:'text-accessible',intent:'answer'|'clarify'='answer'){
    const sessionId=session.id
    const help=intent==='clarify'?healthInterruptionHelp(session,stage,transcript,locale):healthClarification(session,stage,transcript,locale)
    if(help){
      const audio=await speak(help.message,help.locale,signal)
      return {...audio,transcript,heard:true,message:help.message,stage,retry:true,advance:false,verdict:'clarification',decisionSource:'CURRICULUM_SUPPORT',
        teacherContext:issue(scope,sessionId,stage,attempts),ticket:issue(scope,sessionId,0,0),failedAttempts:attempts,listeningBudget:budget(session,stage),inputMode,language:spokenLanguage(help.locale)}
    }
    if(stage<HEALTH_ASSESSMENT_STAGE){
      const accepted=healthCheckPractice(session,stage,transcript),nextStage=accepted?stage+1:stage
      const failedAttempts=accepted?0:attempts+1,retry=accepted||failedAttempts<4
      const message=healthPracticeMessage(session,stage,accepted,locale,transcript)
      const audio=await speak(message,locale,signal)
      return {...audio,transcript,heard:Boolean(transcript),message,stage:nextStage,retry,advance:false,verdict:accepted?'practice-complete':'retry',decisionSource:'DETERMINISTIC_PRACTICE',
        teacherContext:retry?issue(scope,sessionId,nextStage,failedAttempts):undefined,ticket:retry?issue(scope,sessionId,0,0):undefined,failedAttempts,listeningBudget:budget(session,nextStage),inputMode,language:spokenLanguage(locale)}
    }
    const evaluation=await evaluateFinal(session,transcript,locale,signal)
    // Word-count/timing cannot certify fluency, and typed work never provides acoustic evidence.
    const message=evaluation.feedbackMessage
    const audio=await speak(message,locale,signal)
    if(signal.aborted)throw ApiError.serviceUnavailable('Classroom request cancelled')
    const failedAttempts=evaluation.accepted?0:attempts+1,retry=!evaluation.accepted&&failedAttempts<4
    const ackTicket=isStudent&&evaluation.accepted?await healthDoctorPractice.receipt(actor,sessionId,mode,{vocabulary:evaluation.rubric.vocabulary.score,grammar:evaluation.rubric.grammar.score,fluency:null,decisionSource:evaluation.decisionSource}):undefined
    return {...audio,transcript,heard:Boolean(transcript),message,stage,retry,advance:evaluation.accepted,verdict:evaluation.verdict,decisionSource:evaluation.decisionSource,evaluation,
      teacherContext:retry?issue(scope,sessionId,stage,failedAttempts):undefined,ticket:retry?issue(scope,sessionId,0,0):undefined,ackTicket,failedAttempts,listeningBudget:budget(session,stage),inputMode,language:spokenLanguage(locale)}
  }
  router.post('/accessible-turn',voiceMediaLimiter,catchAsync(async(req,res)=>{
    const parsed=answerSchema.safeParse(req.body)
    if(!parsed.success)throw ApiError.badRequest('Invalid classroom answer')
    const {sessionId,locale,mode,ticket,teacherContext,transcript,intent}=parsed.data
    const session=getHealthDoctorSession(sessionId)
    if(!session)throw ApiError.notFound()
    const scope=await authorizeScope(isStudent,req.auth,req.headers.authorization||'',sessionId,locale,mode)
    const {stage,attempts}=verifyStages(scope,sessionId,ticket,teacherContext)
    const abort=new AbortController()
    res.once('close',()=>{if(!res.writableEnded)abort.abort()})
    const reply=await finishTurn(req.auth,session,mode,scope,stage,attempts,transcript,locale,abort.signal,'text-accessible',intent)
    if(!res.destroyed&&!abort.signal.aborted)ok(res,reply)
  }))
  router.post('/turn',voiceMediaLimiter,parseVoiceUpload,catchAsync(async(req,res)=>{
    const upload=req as VoiceUploadRequest,fields=upload.voiceFields||{}
    const parsed=z.object({sessionId:sessionIdSchema,locale:localeSchema,mode:modeSchema,ticket:teacherToken,teacherContext:teacherToken.optional(),intent:z.enum(['answer','clarify']).default('answer')}).safeParse(fields)
    if(!parsed.success)throw ApiError.badRequest('Invalid voice turn')
    const {sessionId,locale,mode,ticket,teacherContext,intent}=parsed.data
    const session=getHealthDoctorSession(sessionId)
    if(!session)throw ApiError.notFound()
    const scope=await authorizeScope(isStudent,req.auth,req.headers.authorization||'',sessionId,locale,mode)
    const {stage,attempts}=verifyStages(scope,sessionId,ticket,teacherContext)
    const file=upload.voiceFile,durationMs=Number(fields.durationMs)
    if(!file||!file.size||file.size>4*1024*1024||!isSupportedVoiceAudioMimeType(file.mimetype)||!Number.isFinite(durationMs)||durationMs<250||durationMs>budget(session,stage).maxDurationMs)throw ApiError.badRequest('Invalid recording')
    const abort=new AbortController()
    res.once('close',()=>{if(!res.writableEnded)abort.abort()})
    checkProvider()
    const provider=getSpeechProvider()
    if(provider.name!=='sarvam')throw ApiError.serviceUnavailable('Sarvam STT is required')
    const stt=await provider.transcribe({audioBase64:file.buffer.toString('base64'),mimeType:file.mimetype,durationMs,signal:abort.signal,detectLanguage:true})
    if(res.destroyed||abort.signal.aborted)return
    if(!stt.available)throw ApiError.provider('Speech recognition unavailable')
    const transcript=(stt.transcript||'').trim().slice(0,1200)
    const coachingLocale:HealthDoctorLocale=stt.languageCode==='hi-IN'?'hi':stt.languageCode==='mr-IN'?'mr':locale
    // Redirect real health concerns before any model call.
    const reply=await finishTurn(req.auth,session,mode,scope,stage,attempts,transcript,coachingLocale,abort.signal,undefined,intent)
    if(!res.destroyed&&!abort.signal.aborted)ok(res,isStudent?reply:{...reply,recognitionProvider:'sarvam',recognitionLanguage:stt.languageCode??null})
  }))
  return router
}
export default createHealthDoctorRouter('staff')
