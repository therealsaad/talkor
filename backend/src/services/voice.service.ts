// TALKORA_CLASS1_STUDENT_DEMO_ROUTE_V1
import { createHmac } from 'node:crypto'
import { VoiceSession, type IVoiceSession } from '../models/VoiceSession'
import { validatedAudioHandoff } from './validated-audio-handoff'
import { prepareProgressiveSupport, takeProgressiveSupport, cancelProgressiveSupport, progressiveSupportEnabled } from './progressive-support-handoff'
import { Conversation } from '../models/Conversation'
import { getSpeechProvider } from '../providers/speech'
import { getVoiceProvider } from '../providers/voice'
import { getPronunciationProvider } from '../providers/pronunciation'
import { ApiError } from '../utils/ApiError'
import { Types } from 'mongoose'
import { env } from '../config/env'
import { Activity } from '../models/Activity'
import { ProgressService } from './progress.service'
import { ActivityAttempt } from '../models/ActivityAttempt'
import { MissJulieService } from './missJulie.service'
import { CurriculumAccessService } from './curriculum-access.service'
import { universalVoiceTransport, matchesVoiceTransport, type UniversalVoiceTransport } from './universal-voice-policy'
import { logger } from '../utils/logger'
import type { VoiceStreamResult } from '../providers/voice/VoiceProvider'
import { GroqVoiceProvider } from '../providers/voice/GroqVoiceProvider'
import { AzureVoiceProvider } from '../providers/voice/AzureVoiceProvider'
import { PythonVoiceProvider } from '../providers/voice/PythonVoiceProvider'
import { S3Service } from './S3Service'
import { canonicalDetectedLanguage, configuredAutoLanguage } from './realtime-stt-protocol'
import { class1SupportFromSarvam } from '../providers/ai/class1-stt-language'
import { CLASS2_L01_ACTIVITY_PREFIX, assertApprovedClass2VoiceActivity } from './class2-voice-authorization'
import { class2ExplanationLanguage, validateTeacherResponseForSynthesis } from './grade-teaching-profile'
import { buildClass2DeterministicResponse, class2EvidenceKindForTranscript } from './class2-deterministic-teaching'
import type { Class2LessonContract } from '../schemas/class2-lesson.schema'
import { issueClass1FeedbackReceipt, verifyClass1FeedbackReceipt, type Class1AudioVisit } from './class1-feedback-receipt'
import { issueLessonAudioReceipt, verifyLessonAudioReceipt } from './lesson-audio-receipt'
import class1VoiceManifest from '../scripts/class1-level1-ai4bharat-lines.json'
import firstDayVoices from '../scripts/class1-first-day-voice-v3.json'



export type VoicePurpose = 'PAGE_GUIDANCE' | 'LESSON' | 'CONVERSATION' | 'FEEDBACK'

// A lesson's reviewed S3 key must use the immutable class/level/version layout.
// Never accept arbitrary bucket paths from a curriculum activity.
const APPROVED_LESSON_AUDIO_KEY = /^class-(?:0[1-9]|10)\/level-(?:0[1-9]|10)\/v[1-9]\d*\/[a-z0-9][a-z0-9_-]*\.(?:mp3|wav)$/

// Only these immutable, human-reviewed Class 1 narration keys can be shared
// across students. A browser-provided activityId or purpose is never sufficient.
const CLASS1_STATIC_LINES = new Map(
  [...class1VoiceManifest.lines, ...firstDayVoices.lines].map((line) => [line.s3Key, line.text] as const),
)
const STATIC_AUDIO_MAX_ITEMS = 16
const STATIC_AUDIO_MAX_ITEM_BYTES = 2 * 1024 * 1024
const STATIC_AUDIO_TTL_MS = 5 * 60 * 1000
type StaticAudio = { audio: Buffer; contentType: string; provider: string }

function teacherFeedbackText(response: unknown): string {
  const ai = response as { message?: string; followUpQuestion?: string } | undefined
  if (typeof ai?.message !== 'string' || (ai.followUpQuestion != null && typeof ai.followUpQuestion !== 'string')) {
    throw ApiError.conflict('The saved teacher response is unavailable')
  }
  const text = [ai?.message, ai?.followUpQuestion].filter(Boolean).join(' ').trim().slice(0, 1800)
  if (!text) throw ApiError.conflict('The saved teacher response is unavailable')
  return text
}
// This pilot applies only to a validated grounded Qwen support response.
function validatedSupportTurn(session: Pick<IVoiceSession, 'status' | 'metadata' | 'aiResponse'>): boolean {
  if (process.env.TALKORA_VALIDATED_AZURE_HANDOFF_ENABLED !== 'true' ||
      process.env.CLASS2_SHARED_BRAIN_ENABLED !== 'true' ||
      session.status !== 'completed' || session.metadata?.responseKind !== 'ai-generated' ||
      typeof session.metadata?.class2DraftAcceptance !== 'boolean') return false
  const ai = session.aiResponse as { message?: unknown; followUpQuestion?: unknown; activityComplete?: unknown;
    teachingSource?: unknown; conversation?: { id?: string; complete?: boolean } } | undefined
  if (!ai || ai.teachingSource !== 'AI' || ai.activityComplete !== false ||
      !ai.conversation?.id || ai.conversation.complete !== false || typeof ai.message !== 'string' ||
      ai.message.length > 240 || ai.followUpQuestion != null) return false
  return validateTeacherResponseForSynthesis({ message: ai.message, activityComplete: false }, 2)
}

function savedTeacherLanguage(session: Pick<IVoiceSession, 'metadata'>): string {
  return ['en-IN', 'hi-IN', 'mr-IN'].includes(String(session.metadata?.detectedLanguage))
    ? String(session.metadata?.detectedLanguage) : 'en-IN'
}

const staticAudioCache = new Map<string, { value: StaticAudio; expiresAt: number }>()
const staticAudioInFlight = new Map<string, Promise<StaticAudio | null>>()

function sameNarration(left: string, right: string): boolean {
  return left.normalize('NFC').replace(/\s+/g, ' ').trim() ===
    right.normalize('NFC').replace(/\s+/g, ' ').trim()
}

function getStaticAudio(key: string, text: string): Promise<StaticAudio | null> {
  const cacheKey = [key, process.env.TALKORA_CLASS1_STATIC_AUDIO_APPROVED === 'true' ? 'reviewed' : 'pending',
    process.env.AZURE_VOICE_PROFILE_VERSION || 'v2-mp3',
    process.env.AZURE_SPEECH_VOICE || 'en-IN-NeerjaNeural'].join(':')
  const existing = staticAudioCache.get(cacheKey)
  if (existing && existing.expiresAt > Date.now()) return Promise.resolve(existing.value)
  if (existing) staticAudioCache.delete(cacheKey)
  const pending = staticAudioInFlight.get(cacheKey)
  if (pending) return pending

  const loader = (async (): Promise<StaticAudio | null> => {
    let saved: Buffer | null = null
    // Uploading a WAV is not the same as educator approval. Pilot defaults to
    // Azure fixed-line fallback until the S3 narration is explicitly reviewed.
    if (process.env.TALKORA_CLASS1_STATIC_AUDIO_APPROVED === 'true') {
      try {
        saved = await S3Service.getAudio(key)
      } catch (error) {
        logger.warn('Class 1 static audio lookup unavailable', { key, error })
      }
    }
    if (saved?.length) {
      return { audio: saved, provider: 'ai4bharat-s3', contentType: key.endsWith('.mp3') ? 'audio/mpeg' : 'audio/wav' }
    }
    if (key.startsWith('class-01/level-01/v3/')) {
      // Never spend a surprise Azure credit when a promised reviewed S3
      // First Day clip is missing or not approved. Fail explicitly instead.
      throw ApiError.provider('CLASS1_FIRST_DAY_APPROVED_AUDIO_MISSING')
    }
    // Fixed, manifest-verified line only. Never cache student transcripts, names,
    // personalised feedback, or free-form LLM replies.
    try {
      const voice = await new AzureVoiceProvider().synthesize(text)
      if (!voice.audioBase64) return null
      return {
        audio: Buffer.from(voice.audioBase64, 'base64'),
        provider: voice.provider || 'azure-neerja',
        contentType: voice.contentType || 'audio/mpeg',
      }
    } catch (error) {
      logger.warn('Class 1 fixed narration Azure fallback unavailable', { key, error })
      return null
    }
  })().then((result) => {
    if (result && result.audio.length && result.audio.length <= STATIC_AUDIO_MAX_ITEM_BYTES) {
      if (staticAudioCache.size >= STATIC_AUDIO_MAX_ITEMS) {
        const oldest = staticAudioCache.keys().next().value
        if (oldest) staticAudioCache.delete(oldest)
      }
      staticAudioCache.set(cacheKey, { value: result, expiresAt: Date.now() + STATIC_AUDIO_TTL_MS })
    }
    return result
  }).finally(() => staticAudioInFlight.delete(cacheKey))

  staticAudioInFlight.set(cacheKey, loader)
  return loader
}

function streamFromBuffer(audio: Buffer): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(audio)
      controller.close()
    },
  })
}

async function tryStream(
  provider: { name: string; synthesizeStream?: (text: string, options?: { conversation?: boolean; class1Lesson?: boolean; language?: string; poemRecitation?: boolean; progressive?: boolean; signal?: AbortSignal }) => Promise<VoiceStreamResult> },
  text: string,
  options?: { conversation?: boolean; class1Lesson?: boolean; language?: string; poemRecitation?: boolean; progressive?: boolean; signal?: AbortSignal },
): Promise<VoiceStreamResult | null> {
  if (!provider.synthesizeStream) return null
  try {
    return await provider.synthesizeStream(text, options)
  } catch (error) {
    logger.warn('Voice provider failed; trying fallback', { provider: provider.name, error })
    return null
  }
}

function evaluateOpenResponse(transcript: string) {
  const words = transcript.toLowerCase().match(/[a-z']+/g) || []
  const completeThought = words.length >= 3
  return {
    score: completeThought ? 85 : 55,
    feedback: completeThought
      ? 'I heard a complete response. Miss Julie will continue the conversation.'
      : 'I heard you. Try adding a few more words to make a complete answer.',
    correctWords: words,
    wrongWords: [],
    missingWords: [],
    extraWords: [],
    wordOrderMatched: true,
    sentenceSimilarity: completeThought ? 85 : 55,
    isAcousticPronunciationScore: false as const,
  }
}

export const VoiceService = {
  async startSession(studentId: string, input: { lessonId?: string; activityId?: string; expectedPhrase?: string }, requestUniversal = false) {
    let authoritativeExpectedPhrase: string | undefined
    let voiceTransport: UniversalVoiceTransport | undefined
    if (input.activityId) {
      // assertActivity is the authority for both ordinary published activities
      // and explicitly allowlisted KG pilot drafts. Re-fetching and requiring
      // global "active" status here incorrectly rejected every valid KG draft.
      const access = await CurriculumAccessService.assertActivity(studentId, input.activityId)
      voiceTransport = requestUniversal ? universalVoiceTransport(access) : undefined
      const expectedStatus = access.isKGPilot || access.isClass1Demo || access.isClass2DraftAcceptance ? 'draft' : 'active'
      if (access.activity.status !== expectedStatus) throw ApiError.notFound('Activity not found')
      const accessLessonId = access.lesson?._id == null ? undefined : String(access.lesson._id)
      if (input.lessonId && accessLessonId && input.lessonId !== accessLessonId) throw ApiError.curriculumAccess()
      if (voiceTransport && accessLessonId) input.lessonId = accessLessonId
      if (access.activity.activityKey?.startsWith(CLASS2_L01_ACTIVITY_PREFIX)) {
        if (!access.lesson || !accessLessonId) throw ApiError.curriculumAccess()
        if (access.isClass2DraftAcceptance) {
          if (!access.class2DraftContract) throw ApiError.activityUnavailable('The local Class 2 draft contract is unavailable')
        } else {
          assertApprovedClass2VoiceActivity({
            studentGrade: access.studentGrade,
            classGrade: access.classGrade,
            levelNumber: access.level.number,
            activityKey: access.activity.activityKey,
            lessonSettings: access.lesson.settings,
            activityType: access.activity.type,
            aiEnabled: access.activity.aiEnabled,
            conversationMode: access.activity.metadata?.conversationMode,
          })
        }
        input.lessonId = accessLessonId
      }
      // A Class 1 student may speak with an accent, but must not pick their
      // own marking target through an API payload. Use the lesson's server
      // target for controlled speech, keeping open conversations flexible.
      if (access.isClass1Demo && access.activity.type !== 'CONVERSATION') {
        authoritativeExpectedPhrase = access.activity.target?.trim()
        if (!authoritativeExpectedPhrase) throw ApiError.badRequest('This activity is missing its approved speaking target')
      }
    }
    const expectedPhrase = authoritativeExpectedPhrase ?? input.expectedPhrase
    return VoiceSession.create({
      studentId,
      lessonId: input.lessonId,
      activityId: input.activityId,
      startedAt: new Date(),
      provider: getSpeechProvider().name,
      status: 'active',
      metadata: voiceTransport ? { ...(expectedPhrase ? {expectedPhrase} : {}), voiceTransport } : expectedPhrase ? { expectedPhrase } : undefined,
    })
  },

  async submitTranscript(studentId: string, sessionId: string, input: {
    transcript: string
    expected?: string
    inputMode?: 'MIC' | 'TEXT' | 'OPTION'
    detectedLanguage?: 'en-IN' | 'hi-IN' | 'mr-IN'
  }) {
    const session = await VoiceSession.findOne({ _id: sessionId, studentId })
    if (!session) throw ApiError.notFound('Voice session not found')
    if (session.status === 'completed') {
      if (!session.aiResponse && session.activityId) {
        const completedActivity = await Activity.findById(session.activityId).select('aiEnabled')
        if (completedActivity?.aiEnabled) throw ApiError.conflict('This voice session has no teacher reply. Please try a new response.')
      }
      return session
    }
    if (session.status !== 'active') throw ApiError.conflict('Voice session is no longer active')

    const activity = session.activityId ? await Activity.findById(session.activityId).select('target prompt type aiEnabled activityKey metadata lessonId') : null
    let isAuthorizedClass2TeachingTurn = false
    let class2Contract: Class2LessonContract | undefined
    let class2DraftAcceptance = false
    if (activity?.activityKey?.startsWith(CLASS2_L01_ACTIVITY_PREFIX)) {
      const access = await CurriculumAccessService.assertActivity(studentId, String(session.activityId))
      class2DraftAcceptance = access.isClass2DraftAcceptance
      class2Contract = class2DraftAcceptance
        ? access.class2DraftContract
        : assertApprovedClass2VoiceActivity({
          studentGrade: access.studentGrade,
          classGrade: access.classGrade,
          levelNumber: access.level.number,
          activityKey: access.activity.activityKey,
          lessonSettings: access.lesson.settings,
          activityType: access.activity.type,
          aiEnabled: access.activity.aiEnabled,
          conversationMode: access.activity.metadata?.conversationMode,
        })
      if (!class2Contract) throw ApiError.activityUnavailable('The local Class 2 draft contract is unavailable')
      isAuthorizedClass2TeachingTurn = true
    }
    const sessionExpected = typeof session.metadata?.expectedPhrase === 'string' ? session.metadata.expectedPhrase : undefined
    const conversationMode = activity?.metadata?.conversationMode === 'OPEN' || activity?.type === 'CONVERSATION'
    const inputMode = input.inputMode || 'MIC'
    if (session.metadata?.voiceTransport) {
      if (!session.activityId || !matchesVoiceTransport(session.metadata.voiceTransport, universalVoiceTransport(await CurriculumAccessService.assertActivity(studentId, String(session.activityId))))) throw ApiError.conflict('Voice transport approval changed. Please start a new answer.')
      if (inputMode === 'MIC' && (session.metadata.recognizedTranscript !== input.transcript.trim() || session.metadata.recognitionProvider !== 'sarvam')) throw ApiError.conflict('Record your answer in this voice session before submitting it')
    }
    if (isAuthorizedClass2TeachingTurn && inputMode === 'MIC') {
      if (session.metadata?.recognizedTranscript !== input.transcript.trim() ||
          !(class2DraftAcceptance ? ['sarvam', 'python-faster-whisper'] : ['sarvam']).includes(String(session.metadata?.recognitionProvider))) {
        throw ApiError.conflict('Record your answer in this voice session before submitting it')
      }
      // Universal realtime sessions use Sarvam auto detection. A missing
      // provider language stays unknown; never trust a browser-supplied guess.
      input.detectedLanguage=canonicalDetectedLanguage(
        session.metadata?.recognitionLanguage,
        Boolean(session.metadata?.voiceTransport||session.metadata?.recognitionAutoLanguage),
        env.sarvamSttLanguage)
    }
    const class1DemoTurn=activity?.activityKey?.startsWith('class1-l01-')===true
    if(class1DemoTurn){
      if(inputMode==='MIC'){
        // Historical/incomplete sessions may not contain STT metadata. Fail closed
        // before reading language or accepting any recording evidence.
        if(!session.metadata) throw ApiError.conflict(activity?.activityKey==='class1-l01-v4-poem-full'
          ? 'Record all five poem sections in order before submitting the finale.'
          : 'Record your answer in this voice session before submitting it')
        if(activity?.activityKey==='class1-l01-v4-poem-full'){
          const submittedSections=input.transcript.split('\n').map(part=>part.replace(/\s+/g,' ').trim())
          const storedSections=session.metadata?.poemSections as Array<{digest?:unknown;provider?:unknown}>|undefined
          const exactEvidence=Array.isArray(storedSections)&&storedSections.length===5&&
            submittedSections.length===5&&submittedSections.every((part,index)=>
              typeof storedSections[index]?.digest==='string'&&
              storedSections[index]?.provider==='sarvam'&&
              storedSections[index].digest===createHmac('sha256',env.jwtSecret).update(part,'utf8').digest('hex'))
          if(!exactEvidence)throw ApiError.conflict('Record all five poem sections in order before submitting the finale.')
        }else if(session.metadata?.recognizedTranscript!==input.transcript.trim()||
                 session.metadata.recognitionProvider!=='sarvam'){
          throw ApiError.conflict('Record your answer in this voice session before submitting it')
        }
        // The language hint is read from authenticated server-side STT metadata,
        // never from a browser-supplied field.
        input.detectedLanguage=canonicalDetectedLanguage(
          session.metadata.recognitionLanguage,
          Boolean(session.metadata.voiceTransport||session.metadata.recognitionAutoLanguage),
          env.sarvamSttLanguage)
      }else{
        input.detectedLanguage=undefined
      }
    }
    // The code comes from Sarvam's single existing STT request. A missing or
    // ambiguous code leaves explicit spoken requests and conversation history
    // in charge. Only canonical Class 1 demo tutoring uses this preference.
    const class1Language = class1SupportFromSarvam(activity?.activityKey, input.detectedLanguage)
    const expected = sessionExpected || (typeof activity?.metadata?.expectedPhrase === 'string' ? activity.metadata.expectedPhrase : activity?.target)
    if (!conversationMode && !expected) throw ApiError.badRequest('This voice activity has no pronunciation target')
    let evaluation
    if (conversationMode) {
      evaluation = isAuthorizedClass2TeachingTurn
        ? { score: 0, feedback: 'Speech was transcribed for teaching context. Pronunciation and independent English mastery were not scored.', correctWords: [], wrongWords: [], missingWords: [], extraWords: [], wordOrderMatched: false, sentenceSimilarity: 0, isAcousticPronunciationScore: false as const }
        : evaluateOpenResponse(input.transcript)
    } else {
      const pronunciationProvider = getPronunciationProvider()
      const result = await pronunciationProvider.evaluate({ word: expected as string, transcript: input.transcript })
      evaluation = {
        score: result.score ?? 0,
        feedback: result.feedback,
        correctWords: result.correctWords,
        wrongWords: result.wrongWords,
        missingWords: result.missingWords,
        extraWords: result.extraWords,
        wordOrderMatched: result.wordOrderMatched,
        sentenceSimilarity: result.sentenceSimilarity,
        isAcousticPronunciationScore: false as const,
      }
    }

    session.transcript = input.transcript
    session.evaluation = evaluation
    session.endedAt = new Date()
    session.duration = session.endedAt.getTime() - session.startedAt.getTime()

    // Speaking progress is recorded only after the server-side pronunciation evaluation;
    // the browser never gets to choose a score or award itself XP.
    let progressResult: Awaited<ReturnType<typeof ProgressService.submitAttempt>> | undefined
    const priorSuccessfulAttempt = session.activityId
      ? await ActivityAttempt.exists({ studentId, activityId: session.activityId, correct: true })
      : null
    if (!class2DraftAcceptance && session.activityId && evaluation && !priorSuccessfulAttempt && !(conversationMode && activity?.aiEnabled)) {
      progressResult = await ProgressService.submitAttempt({
        studentId,
        activityId: session.activityId.toString(),
        answer: input.transcript,
        startedAt: session.startedAt,
        hintsUsed: 0,
        idempotencyKey: `voice:${session._id.toString()}`,
        evaluation: { score: evaluation.score, feedback: evaluation.feedback },
      })
    }

    const class2EvidenceKind = class2Contract && activity?.activityKey
      ? class2EvidenceKindForTranscript(class2Contract, activity.activityKey, input.transcript, inputMode)
      : undefined
    // Local typed rehearsal can traverse the draft, but cannot establish spoken
    // independence or create a scored attempt. Keep this separate from evidence.
    const class2DraftPracticeOnly = class2DraftAcceptance && inputMode === 'TEXT' &&
      activity?.activityKey === 'class2-l01-v1-independent-feeling' &&
      /\b(?:I feel|I am|school is)\b/i.test(input.transcript) &&
      /\b(?:happy|glad|excited|nervous|sad|fun|good|lovely|great|fine)\b/i.test(input.transcript)
    const deterministicResponse = class2Contract && activity?.activityKey
      ? buildClass2DeterministicResponse({
        contract: class2Contract,
        activityKey: activity.activityKey,
        transcript: input.transcript,
        language: class2ExplanationLanguage(input.detectedLanguage),
      })
      : undefined
    const aiResponse = activity?.aiEnabled && conversationMode
      ? await MissJulieService.converse(studentId, {
          message: input.transcript,
          lessonId: (session.lessonId || activity.lessonId)?.toString(),
          activityId: activity._id.toString(),
          context: conversationMode ? 'speaking' : 'pronunciation',
          inputMode,
          currentTarget: expected || activity.prompt || undefined,
          preferredExplanationLanguage: isAuthorizedClass2TeachingTurn
            ? class2ExplanationLanguage(input.detectedLanguage)
            : class1Language,
          ...(class2EvidenceKind ? { class2EvidenceKind } : {}),
          ...(class2DraftAcceptance ? { deterministicResponse, class2DraftAcceptance, class2DraftPracticeOnly } : {}),
        })
      : undefined

    session.aiResponse = aiResponse
    if (/^class1-l01-v(?:3|4)-/.test(activity?.activityKey || '') || isAuthorizedClass2TeachingTurn) {
      session.metadata = { ...(session.metadata || {}), detectedLanguage: input.detectedLanguage || 'en-IN' }
      if (isAuthorizedClass2TeachingTurn) {
        session.metadata.class2DraftAcceptance = class2DraftAcceptance
        session.metadata.class2DraftPracticeOnly = class2DraftPracticeOnly
        session.metadata.responseKind = aiResponse?.teachingSource === 'DETERMINISTIC' ? 'deterministic' : 'ai-generated'
        if (class2EvidenceKind) session.metadata.class2EvidenceKind = class2EvidenceKind
        else delete session.metadata.class2EvidenceKind
      }
      session.markModified('metadata')
    }
    session.xpAwarded = class2DraftAcceptance ? 0 : progressResult?.xpAwarded ?? 0
    session.conversationMode = conversationMode ? 'OPEN' : 'CONTROLLED'
    session.status = 'completed'
    await session.save()

    return session
  },

  async prepareValidatedTeacherAudio(studentId: string, session: IVoiceSession, visit: Class1AudioVisit, progressive = false): Promise<boolean> {
    if (!validatedSupportTurn(session) || !session.activityId || !session.transcript ||
        String(session.studentId) !== studentId) return false
    const access = await CurriculumAccessService.assertActivity(studentId, String(session.activityId))
    if (access.studentGrade !== 2 || !access.activity.activityKey?.startsWith(CLASS2_L01_ACTIVITY_PREFIX)) return false
    const draft = access.isClass2DraftAcceptance === true
    if (draft !== session.metadata?.class2DraftAcceptance || (draft &&
        !(process.env.NODE_ENV === 'development' && process.env.CLASS2_LOCAL_REAL_VOICE === 'true'))) return false
    const scope = { ...visit, studentId, sessionId: String(session._id),
      activityId: String(session.activityId), text: teacherFeedbackText(session.aiResponse), language: savedTeacherLanguage(session) }
    if (progressive && progressiveSupportEnabled()) prepareProgressiveSupport(scope)
    else validatedAudioHandoff.prepare(scope)
    // Even if the bounded prefetch queue is full, use the authoritative saved-turn route.
    return true
  },

  async pendingTeacherAudio(studentId: string, activityId: string) {
    if (!Types.ObjectId.isValid(activityId)) throw ApiError.badRequest('Invalid activity ID')
    const access = await CurriculumAccessService.assertActivity(studentId, activityId)
    if (!/^class1-l01-v(?:3|4)-/.test(access.activity.activityKey || '') &&
        !(access.activity.activityKey?.startsWith(CLASS2_L01_ACTIVITY_PREFIX) && !access.isClass2DraftAcceptance)) throw ApiError.forbidden()
    const session = await VoiceSession.findOne({
      studentId, activityId, status: 'completed',
      'aiResponse.activityComplete': true,
      'metadata.teacherAudioAcknowledgedAt': { $exists: false },
    }).sort({ createdAt: -1 })
    if (!session) return { pending: false }
    const ai = session.aiResponse as { message?: string; followUpQuestion?: string; activityComplete?: boolean } | undefined
    if (!ai?.activityComplete || !ai.message?.trim()) return { pending: false }
    return {
      pending: true, sessionId: session._id.toString(),
      text: [ai.message, ai.followUpQuestion].filter(Boolean).join(' ').slice(0, 1800),
      language: session.metadata?.detectedLanguage || 'en-IN',
    }
  },

  async acknowledgeTeacherAudio(studentId: string, sessionId: string, feedbackReceipt?: unknown, visit?: Class1AudioVisit) {
    if (!Types.ObjectId.isValid(sessionId)) throw ApiError.badRequest('Invalid session ID')
    const session = await VoiceSession.findOne({ _id: sessionId, studentId })
    if (!session || !session.activityId || !session.lessonId || session.status !== 'completed') {
      throw ApiError.conflict('No completed First Day teacher turn to acknowledge')
    }
    const access = await CurriculumAccessService.assertActivity(studentId, session.activityId.toString())
    const class2 = access.activity.activityKey?.startsWith(CLASS2_L01_ACTIVITY_PREFIX) === true
    if (class2 ? access.isClass2DraftAcceptance : !/^class1-l01-v(?:3|4)-/.test(access.activity.activityKey || '')) throw ApiError.forbidden()
    const ai = session.aiResponse as {
      activityComplete?: boolean
      conversation?: { id?: string; masteryStatus?: string }
    } | undefined
    if (!ai?.activityComplete || !ai.conversation?.id || !session.transcript) {
      throw ApiError.conflict('This scene still needs an English speaking attempt')
    }
    const text = teacherFeedbackText(session.aiResponse)
    const validReceipt = visit && (class2 ? verifyLessonAudioReceipt(feedbackReceipt, {
      grade: 2, studentId, sessionId, activityId: String(session.activityId), text, ...visit,
    }) : verifyClass1FeedbackReceipt(feedbackReceipt, {
      studentId, sessionId, activityId: String(session.activityId), text, ...visit,
    }))
    if (!validReceipt) throw ApiError.conflict('Listen to the complete teacher audio before continuing')
    if (class2 && !['TRANSCRIPT_MATCH', 'INDEPENDENT_ENGLISH_RESPONSE'].includes(String(session.metadata?.class2EvidenceKind))) {
      throw ApiError.conflict('This activity still needs learning evidence')
    }
    if (session.metadata?.teacherAudioAcknowledgedAt) return { complete: true, acknowledged: true }
    const score = class2 ? session.metadata?.class2EvidenceKind === 'INDEPENDENT_ENGLISH_RESPONSE' ? 90 : 75
      : ai.conversation.masteryStatus === 'MASTERED' ? 90 : 75
    await ProgressService.submitAttempt({
      studentId,
      activityId: session.activityId.toString(),
      answer: session.transcript,
      startedAt: session.startedAt,
      hintsUsed: 0,
      idempotencyKey: `conversation:${ai.conversation.id}`,
      evaluation: { score, feedback: class2 ? 'Class 2 transcript evidence recorded after teacher audio ended; this is not a pronunciation score.' : 'First Day learning attempt recorded after teacher audio ended.' },
    })
    await Conversation.updateOne(
      { _id: ai.conversation.id, studentId, activityId: session.activityId, status: 'ACTIVE' },
      { $set: { status: 'COMPLETED', completedAt: new Date() } },
    )
    await VoiceSession.updateOne(
      { _id: session._id, studentId },
      { $set: { 'metadata.teacherAudioAcknowledgedAt': new Date() } },
    )
    // This authenticated media-ended acknowledgement cannot prove that a
    // child heard/understood sound. It's a delivery checkpoint, not a grade.
    return { complete: true, acknowledged: true }
  },

  async cancelSession(studentId: string, sessionId: string) {
    const session = await VoiceSession.findOne({ _id: sessionId, studentId })
    if (!session) throw ApiError.notFound('Voice session not found')
    validatedAudioHandoff.cancelSession(studentId, sessionId)
    cancelProgressiveSupport(studentId, sessionId)
    if (session.status === 'active') {
      session.status = 'cancelled'
      session.endedAt = new Date()
      session.duration = session.endedAt.getTime() - session.startedAt.getTime()
      await session.save()
    }
    return session
  },

  async synthesize(text: string, options: { purpose?: VoicePurpose } = {}) {
    const provider = options.purpose === 'CONVERSATION' || options.purpose === 'FEEDBACK'
      ? new AzureVoiceProvider() : getVoiceProvider()
    return provider.synthesize(text)
  },

  async streamSynthesize(
    text: string,
    options: { studentId?: string; purpose?: VoicePurpose; language?: string; activityId?: string;
      teacherSessionId?: string; schoolId?: string; authVisitHash?: string; signal?: AbortSignal; progressiveSupport?: boolean } = {},
  ) {
    // Real voice rehearsals are opt-in, authenticated and limited to the
    // existing disposable, allowlisted Class 2 draft. Never publish or award XP.
    const localVoiceEnabled = process.env.NODE_ENV === 'development' &&
      process.env.CLASS2_LOCAL_REAL_VOICE === 'true'
    if (options.teacherSessionId) {
      if (!options.studentId || !options.schoolId || !options.authVisitHash ||
          !Types.ObjectId.isValid(options.teacherSessionId)) throw ApiError.badRequest('Invalid teacher audio scope')
      const session = await VoiceSession.findOne({ _id: options.teacherSessionId, studentId: options.studentId })
      const ai = session?.aiResponse as { activityComplete?: boolean; conversation?: { id?: string } } | undefined
      if (!session?.activityId || session.status !== 'completed' || !ai?.conversation?.id || !session.transcript) {
        throw ApiError.conflict('No completed teacher turn to play')
      }
      const access = await CurriculumAccessService.assertActivity(options.studentId, String(session.activityId))
      const class2 = access.activity.activityKey?.startsWith(CLASS2_L01_ACTIVITY_PREFIX) === true
      const draftVoice = class2 && access.isClass2DraftAcceptance && localVoiceEnabled &&
        session.metadata?.class2DraftAcceptance === true
      if ((class2 ? access.isClass2DraftAcceptance && !draftVoice : !/^class1-l01-v(?:3|4)-/.test(access.activity.activityKey || '')) ||
          (options.activityId && options.activityId !== String(session.activityId))) throw ApiError.forbidden()
      const supportVoice = class2 && access.studentGrade === 2 && validatedSupportTurn(session) &&
        session.metadata?.class2DraftAcceptance === (access.isClass2DraftAcceptance === true)
      if (!draftVoice && !supportVoice && !ai.activityComplete) throw ApiError.conflict('No completed First Day teacher turn to play')
      // The saved turn, rather than client-provided text/language, is spoken.
      const text = teacherFeedbackText(session.aiResponse)
      const language = savedTeacherLanguage(session)
      const scope = { studentId: options.studentId, schoolId: options.schoolId, authVisitHash: options.authVisitHash,
        sessionId: options.teacherSessionId, activityId: String(session.activityId), text, language }
      if (supportVoice && options.progressiveSupport && progressiveSupportEnabled()) {
        return takeProgressiveSupport(scope, options.signal)
      }
      const prepared = supportVoice ? await validatedAudioHandoff.take(scope, options.signal) : null
      if (options.signal?.aborted) throw ApiError.conflict('Teacher audio request cancelled')
      const stream = prepared ? { body: streamFromBuffer(prepared.bytes), provider: prepared.provider,
        contentType: prepared.contentType, metadata: prepared.metadata } : await new AzureVoiceProvider().synthesizeStream(text, {
        conversation: true, class1Lesson: true, language,
        poemRecitation: access.activity.activityKey?.startsWith('class1-l01-v4-poem-') === true,
        ...(supportVoice || (!class2 && access.studentGrade === 1 && process.env.TALKORA_CLASS1_PERSISTENT_TTS_ENABLED === 'true') ? { persistent: true } : {}),
        ...(options.signal ? { signal: options.signal } : {}),
      })
      const reader = stream.body.getReader()
      const chunks: Buffer[] = []
      let bytes = 0
      try {
        while (true) {
          const next = await reader.read()
          if (next.done) break
          bytes += next.value.byteLength
          if (bytes > 8 * 1024 * 1024) { await reader.cancel(); throw ApiError.provider('Teacher audio is too large') }
          chunks.push(Buffer.from(next.value))
        }
      } finally { reader.releaseLock() }
      if (bytes < 256 || !/^audio\/(mpeg|wav|x-wav|ogg)$/.test(stream.contentType)) throw ApiError.provider('Teacher audio is unavailable')
      const receiptScope = { studentId: options.studentId,
        schoolId: options.schoolId, authVisitHash: options.authVisitHash,
        sessionId: options.teacherSessionId, activityId: String(session.activityId), text }
      const receipt = class2 ? issueLessonAudioReceipt({ ...receiptScope, grade: 2 }) : issueClass1FeedbackReceipt(receiptScope)
      return { ...stream, body: streamFromBuffer(Buffer.concat(chunks)), metadata: {
        ...stream.metadata, [class2 ? 'X-Lesson-Audio-Receipt' : 'X-Class1-Feedback-Receipt']: receipt,
      } }
    }
    const purpose = options.purpose ?? 'LESSON'
    const liveStream = process.env.TALKORA_AZURE_AUDIO_STREAM_ENABLED === 'true' &&
      (purpose === 'CONVERSATION' || purpose === 'FEEDBACK')
      ? { progressive: true, ...(options.signal ? { signal: options.signal } : {}) } : {}

    // Only serve a Class 1 static clip if its approved script is exactly the
    // requested line. This prevents a child's dynamic teacher feedback being
    // replaced with an unrelated activity clip.
    let azureAlreadyTried = false
    if (purpose === 'LESSON' && options.studentId && options.activityId) {
      const access = await CurriculumAccessService.assertActivity(options.studentId, options.activityId)
      const key = typeof access.activity.content?.audioKey === 'string'
        ? access.activity.content.audioKey.trim()
        : ''
      const class2FixedNarration = access.activity.activityKey?.startsWith(CLASS2_L01_ACTIVITY_PREFIX) === true
      if (class2FixedNarration && access.isClass2DraftAcceptance && localVoiceEnabled) {
        const contract = access.class2DraftContract
        const index = contract?.activities.findIndex(item => item.key === access.activity.activityKey) ?? -1
        const item = index >= 0 ? contract?.activities[index] : undefined
        // Authoritative draft script only: no arbitrary browser text or learner data.
        const fixed = item && [index === 0 ? contract?.chapterIntroduction : undefined,
          item.teachingIntroduction, item.listeningInput, item.prompt].filter(Boolean).join(' ')
        const url = new URL(env.aiServiceUrl)
        if (!fixed || !sameNarration(text, fixed) || url.protocol !== 'http:' ||
            url.hostname !== '127.0.0.1' || url.port !== '8001' || env.ttsVoiceId !== 'talkora-priya-v7-female-teacher') {
          throw ApiError.forbidden()
        }
        const audio = await new PythonVoiceProvider().synthesizeStream(fixed)
        if (audio.metadata?.['x-talkora-voice-id'] !== env.ttsVoiceId) {
          await audio.body.cancel()
          throw ApiError.provider('CLASS2_PRIYA_VOICE_NOT_VERIFIED')
        }
        return audio
      }
      if (class2FixedNarration &&
          (access.isClass2DraftAcceptance || access.activity.metadata?.narrationReviewStatus !== 'approved' ||
            access.activity.metadata?.reviewedNarrationText !== text ||
            !key.startsWith('class-02/level-01/') || !APPROVED_LESSON_AUDIO_KEY.test(key))) {
        throw ApiError.provider('CLASS2_REVIEWED_FIXED_NARRATION_REQUIRED')
      }
      if (APPROVED_LESSON_AUDIO_KEY.test(key)) {
        const class1Text = CLASS1_STATIC_LINES.get(key)
        if (key.startsWith('class-01/level-01/')) {
          if (class1Text && sameNarration(text, class1Text)) {
            // The shared fallback may itself call Azure once; do not retry a
            // failed charge through the generic Azure provider below.
            azureAlreadyTried = true
            const fixed = await getStaticAudio(key, class1Text)
            if (fixed) return {
              body: streamFromBuffer(fixed.audio),
              contentType: fixed.contentType,
              provider: fixed.provider,
              metadata: { 'X-Talkora-Cache': fixed.provider === 'ai4bharat-s3' ? 'STATIC-HIT' : 'FIXED-FALLBACK' },
            }
          } else {
            logger.warn('Class 1 narration text mismatch; ignoring static key', { activityId: options.activityId })
          }
        } else {
          // Other grades retain their existing immutable S3 lesson lookup.
          try {
            const audio = await S3Service.getAudio(key)
            if (audio?.length) return {
              body: streamFromBuffer(audio),
              contentType: key.endsWith('.mp3') ? 'audio/mpeg' : 'audio/wav',
              provider: 'ai4bharat-s3',
              metadata: { 'X-Talkora-Cache': 'STATIC-HIT' },
            }
          } catch (error) {
            if (class2FixedNarration) {
              logger.warn('Class 2 reviewed fixed audio lookup failed', { activityId: options.activityId })
            } else {
              logger.warn('Static lesson audio lookup failed; using dynamic voice fallback', { activityId: options.activityId })
            }
          }
          // Reviewed Class 2 fixed narration must use its immutable Priya clip.
          // A missing clip must not silently become a different voice or paid call.
          if (class2FixedNarration) throw ApiError.provider('CLASS2_REVIEWED_FIXED_AUDIO_MISSING')
        }
      }
    }

    // Class 1 v3 fixed narration may never silently switch from an approved
    // exact Priya/S3 script to unreviewed dynamic TTS.
    if (purpose === 'LESSON' && options.studentId && options.activityId) {
      const current = await CurriculumAccessService.assertActivity(options.studentId, options.activityId)
      if (current.activity.activityKey?.startsWith('class1-l01-v3-')) {
        throw ApiError.provider('CLASS1_FIRST_DAY_APPROVED_AUDIO_MISSING_OR_MISMATCHED')
      }
    }

    // Azure is the sole voice for dynamic First Day teacher feedback, and
    // for the v4 poem's *intro and every practice recitation* (LESSON purpose).
    // A generic Groq/Python voice fallback could read a completely different
    // cached word instead of the two poem lines on the child's screen.
    const currentVoiceAccess = options.studentId && options.activityId
      ? await CurriculumAccessService.assertActivity(options.studentId, options.activityId)
      : null
    const currentClass1Activity = currentVoiceAccess?.activity ?? null
    const isClass1Lesson = Boolean(currentClass1Activity?.activityKey?.startsWith('class1-l01-'))
    const isFirstDayPoem = Boolean(currentClass1Activity?.activityKey?.startsWith('class1-l01-v4-poem-'))
    if (currentClass1Activity?.activityKey?.startsWith(CLASS2_L01_ACTIVITY_PREFIX)) {
      if (currentVoiceAccess?.isClass2DraftAcceptance) throw ApiError.forbidden()
      // All live Class 2 feedback uses Azure. Reviewed fixed narration may
      // use the existing private S3 contract above; no cross-provider fallback.
      const azure = await tryStream(new AzureVoiceProvider(), text, { conversation: true, class1Lesson: true, language: options.language, ...liveStream })
      if (!azure) throw ApiError.provider('CLASS2_AZURE_DYNAMIC_VOICE_UNAVAILABLE')
      return azure
    }
    const dynamicFirstDay = isClass1Lesson &&
      (purpose === 'CONVERSATION' || purpose === 'FEEDBACK' || isFirstDayPoem)
    if (dynamicFirstDay) {
      const azure = await tryStream(new AzureVoiceProvider(), text, {
        conversation: true, class1Lesson: true,
        language: options.language, poemRecitation: isFirstDayPoem, ...liveStream,
      })
      if (!azure) throw ApiError.provider('CLASS1_AZURE_DYNAMIC_VOICE_UNAVAILABLE')
      return azure
    }

    // Every live teacher reply uses Azure, regardless of grade or LLM.
    // Never route personalized speech into a fixed narration/cache provider.
    if (purpose === 'CONVERSATION' || purpose === 'FEEDBACK') {
      return new AzureVoiceProvider().synthesizeStream(text, {
        conversation: true, class1Lesson: true, language: options.language, ...liveStream,
        ...(currentVoiceAccess && universalVoiceTransport(currentVoiceAccess) ? { persistent: true } : {}),
      })
    }

    const azure = azureAlreadyTried ? null : await tryStream(new AzureVoiceProvider(), text, { class1Lesson: isClass1Lesson })
    if (azure) return azure

    const groq = await tryStream(new GroqVoiceProvider(), text)
    if (groq) return groq

    const python = await tryStream(new PythonVoiceProvider(), text)
    if (python) return python

    throw ApiError.provider('Lesson voice is unavailable. Check Azure Speech, Groq TTS, and the cached Python voice service.')
  },

  getProvider() {
    return getVoiceProvider()
  },

  async transcribeAudio(
    input: { audioBase64: string; mimeType?: string; durationMs?: number; mode?: 'fast' | 'accurate'; sessionId?: string; sectionIndex?: number },
    studentId?: string,
  ) {
    if (studentId) {
      await CurriculumAccessService.context(studentId)
    }
    const session = input.sessionId && studentId
      ? await VoiceSession.findOne({ _id: input.sessionId, studentId, status: 'active' }) : null
    if (input.sessionId && !session) throw ApiError.conflict('This recording session is no longer active')
    if (input.sectionIndex !== undefined &&
        (!Number.isInteger(input.sectionIndex) || input.sectionIndex < 0 || input.sectionIndex > 4 || !session || !studentId)) {
      throw ApiError.badRequest('Invalid Class 1 finale section request')
    }
    let activityKey: string | undefined
    if (session?.activityId) {
      const access = await CurriculumAccessService.assertActivity(studentId!, String(session.activityId))
      activityKey = access.activity?.activityKey
      if (session.metadata?.voiceTransport && !matchesVoiceTransport(session.metadata.voiceTransport, universalVoiceTransport(access))) {
        throw ApiError.conflict('Voice transport approval changed. Please start a new answer.')
      }
    }
    const sectionIndex = input.sectionIndex
    if (sectionIndex !== undefined && activityKey !== 'class1-l01-v4-poem-full') {
      throw ApiError.forbidden('Finale section recognition is limited to its authenticated activity.')
    }
    const provider = getSpeechProvider()
    if (sectionIndex !== undefined && provider.name !== 'sarvam') {
      throw ApiError.serviceUnavailable('Sarvam is required for the Class 1 finale.')
    }
    const autoLanguage=Boolean(session&&(session.metadata?.voiceTransport||configuredAutoLanguage(env.sarvamSttLanguage)))
    const result = await provider.transcribe({...input,...(session?{detectLanguage:autoLanguage}:{})})
    let responseResult=result
    if (session && result.available && result.transcript?.trim()) {
      const rawLanguage=(result as {languageCode?:string}).languageCode
      const recognizedLanguage=canonicalDetectedLanguage(rawLanguage,autoLanguage,env.sarvamSttLanguage)
      if (sectionIndex !== undefined) {
        // The finale's five independent short clips remain attached to one
        // authenticated voice session. Persist only opaque transcript evidence,
        // no audio, and accept each index once in strict order.
        const recognizedTranscript=result.transcript.trim().replace(/\s+/g,' ')
        if (!recognizedTranscript || recognizedTranscript.length > 240) {
          throw ApiError.badRequest('Please keep each poem section short and try again.')
        }
        responseResult={...result,transcript:recognizedTranscript}
        const sectionOrderFilter=sectionIndex===0
          ? {$or:[{'metadata.poemSections':{$exists:false}},{'metadata.poemSections':{$size:0}}]}
          : {'metadata.poemSections':{$size:sectionIndex}}
        const saved=await VoiceSession.updateOne({
          _id:session._id,studentId,status:'active',
          'metadata.recognizedTranscript':{$exists:false},
          ...sectionOrderFilter,
        },{
          $push:{'metadata.poemSections':{
            digest:createHmac('sha256',env.jwtSecret).update(recognizedTranscript,'utf8').digest('hex'),
            length:recognizedTranscript.length,provider:provider.name,
            ...(recognizedLanguage?{languageCode:recognizedLanguage}:{})
          }},
          $set:{
            'metadata.recognitionProvider':provider.name,
            ...(autoLanguage?{'metadata.recognitionAutoLanguage':true}:{}),
            ...(recognizedLanguage?{'metadata.recognitionLanguage':recognizedLanguage}:{})
          },
          ...(!autoLanguage?{$unset:{'metadata.recognitionAutoLanguage':1}}:{}),
          ...(autoLanguage&&!recognizedLanguage?{$unset:{'metadata.recognitionLanguage':1}}:{})
        })
        if(!saved.matchedCount)throw ApiError.conflict('This poem section was already recorded or is out of order. Please restart the finale.')
      } else {
        // Keep the authenticated STT evidence within the submit-transcript API's
        // exact 2,000-character contract so the browser and session metadata match.
        const recognizedTranscript=result.transcript.trim().slice(0,2000)
        responseResult={...result,transcript:recognizedTranscript}
        const saved=await VoiceSession.updateOne({_id:session._id,studentId,status:'active'},{
          $set:{
            'metadata.recognizedTranscript':recognizedTranscript,
            'metadata.recognitionProvider':provider.name,
            ...(autoLanguage?{'metadata.recognitionAutoLanguage':true}:{}),
            ...(recognizedLanguage?{'metadata.recognitionLanguage':recognizedLanguage}:{})
          },
          ...(!autoLanguage?{$unset:{'metadata.recognitionAutoLanguage':1}}:{}),
          ...(autoLanguage&&!recognizedLanguage?{$unset:{'metadata.recognitionLanguage':1}}:{})
        })
        if(!saved.matchedCount)throw ApiError.conflict('The recording was cancelled. Please record again.')
      }
    }
    return responseResult
  },
}
