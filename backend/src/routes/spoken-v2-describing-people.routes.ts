import { Router } from 'express'
import { z } from 'zod'
import {
  DESCRIBING_PEOPLE_DATA,
  DESCRIBING_PEOPLE_LEVEL_ID,
  DESCRIBING_PEOPLE_REVISION,
  buildDescribingPeopleAudioKey,
  evaluateDescribingPeopleDeterministic,
  getDescribingPeopleSession,
  getListeningBudget,
  type DescribingPeopleLocale,
  type DescribingPeopleTurnProfile,
} from '../curriculum/spoken-v2/describing-people'
import { describingPeoplePractice } from '../services/describing-people-practice'
import { S3Service } from '../services/S3Service'
import { hasExpectedAudioHeader } from '../services/voice-audio-format'
import { scopedMeaningQuestion } from '../services/semantic-intelligence'
import { issueTeacherContext, readTeacherContext } from '../services/teacher-turn-context'
import { checkProvider, azure } from './spoken-v2-voice-handlers'
import { spokenLanguage } from '../curriculum/spoken-v2/spoken-language-support'
import { voiceMediaLimiter } from '../middleware/rateLimit'
import { parseVoiceUpload, type VoiceUploadRequest } from '../middleware/voice-upload'
import { isSupportedVoiceAudioMimeType } from '../schemas/voice.schema'
import { getSpeechProvider } from '../providers/speech'
import { getAIProvider } from '../providers/ai'
import { env } from '../config/env'
import { CANONICAL_QWEN_MODEL, CANONICAL_QWEN_CONTEXT } from '../config/qwen-runtime'
import { brainOrigin } from '../config/voice-service-origins'
import { logger } from '../utils/logger'
import { catchAsync } from '../utils/catchAsync'
import { ApiError } from '../utils/ApiError'
import { ok } from '../utils/ApiResponse'

const sessionIdSchema = z.string().regex(/^spoken-v2-g05-l01-s(?:0[1-9]|1[0-6])$/)
const localeSchema = z.enum(['en', 'hi', 'mr']).default('en')
const runModeSchema = z.enum(['learning', 'replay']).default('learning')

const promptSchema = z.object({
  sessionId: sessionIdSchema,
  locale: localeSchema,
  hintLevel: z.number().int().min(0).max(3).optional(),
  mode: runModeSchema.optional(),
}).strict()

const ackSchema = z.object({
  sessionId: sessionIdSchema,
  ticket: z.string().min(10).max(4096),
  mode: runModeSchema.optional(),
  rubric: z.object({
    vocabulary: z.number().int().min(1).max(4),
    grammar: z.number().int().min(1).max(4),
    fluency: z.number().int().min(1).max(4).nullable(),
    decisionSource: z.string().min(1).max(60),
  }).optional(),
}).strict()

const textTurnSchema = z.object({
  sessionId: sessionIdSchema,
  locale: localeSchema,
  transcript: z.string().trim().min(1).max(1200),
  ticket: z.string().min(10).max(4096),
  teacherContext: z.string().max(2048).optional(),
  durationMs: z.number().finite().min(250).max(12000).optional(),
  mode: runModeSchema.optional(),
  inputMode: z.enum(['text-accessible']).default('text-accessible'),
}).strict()

type QwenEvalMetadata = {
  provider: string
  model: string
  latencyMs: number
  contextTokens?: number
}

const VALID_VERDICTS = new Set(['correct', 'partial', 'grammar_improvable', 'retry', 'unclear'])

function parseSemanticJson(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim()
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed)
  const candidate = fenced ? fenced[1].trim() : trimmed
  const start = candidate.indexOf('{')
  const end = candidate.lastIndexOf('}')
  if (start === -1 || end <= start) return null
  try {
    const parsed = JSON.parse(candidate.slice(start, end + 1))
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : null
  } catch {
    return null
  }
}

async function evaluateWithQwenOrFallback(
  session: NonNullable<ReturnType<typeof getDescribingPeopleSession>>,
  transcript: string,
  locale: DescribingPeopleLocale,
  signal: AbortSignal,
  timingEvidence?: { durationMs?: number },
  attempts = 0,
  adaptiveContext?: { struggledWords: string[]; comparativeIssues: number; totalHintsUsed: number },
): Promise<ReturnType<typeof evaluateDescribingPeopleDeterministic> & { aiMeta?: QwenEvalMetadata }> {
  const deterministic = evaluateDescribingPeopleDeterministic(session, transcript, locale, timingEvidence)
  if (!transcript.trim()) return deterministic

  const recentMistakes = [
    ...(adaptiveContext?.struggledWords?.slice(-4).map(w => `Needs extra practice with "${w}"`) ?? []),
    ...(adaptiveContext && adaptiveContext.comparativeIssues > 0 ? ['Sometimes omits "than" or comparative form'] : []),
  ]
  const memoryFacts = [
    'CEFR A2 Class 5 Describing People adventure',
    ...(adaptiveContext && adaptiveContext.totalHintsUsed >= 2 ? ['Prefers concise sentence starters when stuck'] : []),
  ]

  const systemPrompt = [
    'You are Miss Julie, a warm, encouraging Indian English speaking teacher for Class 5 (CEFR A2).',
    'Evaluate the student answer for the lesson "Describing People".',
    'Accept paraphrases, synonyms, multiple connected sentences, Hindi/Marathi/Hinglish conceptual answers (encourage English wording kindly), and harmless regional phrasing.',
    'React specifically to what the student actually said — praise a strong word they used, gently model a grammar fix if needed, and ask one brief, friendly follow-up question when appropriate (e.g., "Excellent! Can you tell me another quality that makes someone a good friend?").',
    'Keep physical descriptors strictly neutral and respectful. Never judge appearance or ask for private personal details.',
    'Never claim phoneme-level pronunciation accuracy from text alone.',
    'Return ONLY a valid JSON object matching this exact schema:',
    '{"verdict":"correct|partial|grammar_improvable|retry|unclear","accepted":boolean,"feedbackMessage":string,"focusSkill":string,"strengths":string[]}',
  ].join(' ')

  const userPayload = JSON.stringify({
    levelId: DESCRIBING_PEOPLE_LEVEL_ID,
    sessionId: session.id,
    sessionTitle: session.title,
    objective: session.objective,
    grammarTarget: session.grammarTarget,
    coreWords: session.coreWords,
    extendedWords: session.extendedWords,
    characters: session.characters,
    locale,
    independent: session.acceptance.independent,
    recentMistakes,
    memoryFacts,
    hintLevel: Math.min(3, attempts),
    studentTranscript: transcript.slice(0, 1000),
    baselineEvidence: {
      wordCount: deterministic.wordCount,
      sentenceCount: deterministic.sentenceCount,
      coreWordsUsed: deterministic.coreWordsUsed,
      grammarSignals: deterministic.grammarSignals,
    },
  })

  // 1. Non-production canonical local Ollama Qwen 3 4B Instruct (16K context)
  if (!env.isProd && process.env.TALKORA_GUIDED_QWEN_ENABLED !== 'false') {
    const t0 = Date.now()
    try {
      const response = await fetch('http://127.0.0.1:11434/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
        body: JSON.stringify({
          model: CANONICAL_QWEN_MODEL,
          stream: false,
          think: false,
          format: 'json',
          options: { temperature: 0.2, num_predict: 320, num_ctx: CANONICAL_QWEN_CONTEXT },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPayload },
          ],
        }),
      })
      if (response.ok) {
        const body = await response.json() as { message?: { content?: string } }
        const parsed = parseSemanticJson(body.message?.content || '')
        if (parsed) {
          const latencyMs = Date.now() - t0
          const verdict = typeof parsed.verdict === 'string' && VALID_VERDICTS.has(parsed.verdict)
            ? parsed.verdict as typeof deterministic.verdict
            : deterministic.verdict
          const accepted = typeof parsed.accepted === 'boolean' ? parsed.accepted : deterministic.accepted
          const feedbackMessage = typeof parsed.feedbackMessage === 'string' && parsed.feedbackMessage.trim()
            ? parsed.feedbackMessage.trim().slice(0, 320)
            : deterministic.feedbackMessage
          const focusSkill = typeof parsed.focusSkill === 'string' && parsed.focusSkill.trim()
            ? parsed.focusSkill.trim().slice(0, 180)
            : deterministic.focusSkill
          const strengths = Array.isArray(parsed.strengths)
            ? parsed.strengths.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 4)
            : deterministic.strengths

          logger.info('Class 5 Qwen semantic evaluation completed', {
            levelId: DESCRIBING_PEOPLE_LEVEL_ID,
            sessionId: session.id,
            decisionSource: 'QWEN_SEMANTIC',
            provider: 'ollama',
            model: CANONICAL_QWEN_MODEL,
            contextTokens: CANONICAL_QWEN_CONTEXT,
            verdict,
            accepted,
            latencyMs,
          })
          return {
            ...deterministic,
            verdict,
            accepted,
            decisionSource: 'QWEN_SEMANTIC' as const,
            feedbackMessage,
            focusSkill,
            strengths,
            aiMeta: { provider: 'ollama', model: CANONICAL_QWEN_MODEL, latencyMs, contextTokens: CANONICAL_QWEN_CONTEXT },
          }
        }
      }
    } catch (error) {
      logger.warn('Class 5 local Qwen unavailable, trying universal brain / cloud provider', {
        sessionId: session.id,
        reason: error instanceof Error ? error.message : 'unknown',
      })
    }
  }

  // 2. Authenticated universal Talkora brain service (Railway / local 8002)
  const serviceKey = process.env.TALKORA_SERVICE_KEY || env.talkoraServiceKey
  if (serviceKey.length >= 32) {
    const t1 = Date.now()
    try {
      const origin = brainOrigin()
      const res = await fetch(`${origin}/v1/brain/respond`, {
        method: 'POST',
        redirect: 'error',
        headers: {
          'Content-Type': 'application/json',
          'X-Talkora-Service-Key': serviceKey,
        },
        signal: AbortSignal.any([signal, AbortSignal.timeout(7000)]),
        body: JSON.stringify({
          grade: 5,
          levelId: DESCRIBING_PEOPLE_LEVEL_ID,
          studentMessage: transcript.slice(0, 1000),
          preferredExplanationLanguage: locale === 'mr' ? 'Marathi' : locale === 'hi' ? 'Hindi' : 'English',
        }),
      })
      if (res.ok) {
        const data = await res.json() as { message?: unknown }
        if (typeof data.message === 'string' && data.message.trim()) {
          const latencyMs = Date.now() - t1
          logger.info('Class 5 universal brain evaluation completed', {
            levelId: DESCRIBING_PEOPLE_LEVEL_ID,
            sessionId: session.id,
            decisionSource: 'QWEN_SEMANTIC',
            provider: 'talkora-brain',
            model: CANONICAL_QWEN_MODEL,
            latencyMs,
          })
          return {
            ...deterministic,
            decisionSource: 'QWEN_SEMANTIC' as const,
            feedbackMessage: data.message.trim().slice(0, 320),
            aiMeta: { provider: 'talkora-brain', model: CANONICAL_QWEN_MODEL, latencyMs },
          }
        }
      }
    } catch (error) {
      logger.warn('Class 5 universal brain unavailable, trying configured cloud AI provider', {
        sessionId: session.id,
        reason: error instanceof Error ? error.message : 'unknown',
      })
    }
  }

  // 3. Configured cloud provider fallback (Qwen direct / Groq / OpenAI)
  const canCallAI =
    (env.aiProvider === 'qwen' && Boolean(env.qwenApiKey || env.qwenApiBase)) ||
    (env.aiProvider === 'groq' && Boolean(env.groqApiKey)) ||
    (env.aiProvider === 'openai' && Boolean(env.openaiApiKey)) ||
    (env.aiProvider === 'python' && Boolean(env.aiServiceUrl))
  if (!canCallAI) {
    logger.info('Class 5 deterministic fallback used', {
      levelId: DESCRIBING_PEOPLE_LEVEL_ID,
      sessionId: session.id,
      decisionSource: 'DETERMINISTIC_FALLBACK',
    })
    return deterministic
  }

  const t2 = Date.now()
  try {
    const provider = getAIProvider({ grade: 5, levelId: DESCRIBING_PEOPLE_LEVEL_ID })
    if (provider.name === 'mock') return deterministic

    const response = await provider.generate({
      studentName: 'Class 5 Learner',
      grade: 5,
      levelId: DESCRIBING_PEOPLE_LEVEL_ID,
      levelTitle: 'Describing People',
      lessonTitle: session.title,
      activityTitle: session.title,
      sceneKey: session.scene,
      activityTarget: session.grammarTarget,
      recentMistakes,
      memoryFacts,
      promptContext: session.objective,
      studentMessage: transcript.slice(0, 1000),
      preferredExplanationLanguage: locale === 'mr' ? 'Marathi' : locale === 'hi' ? 'Hindi' : 'English',
      unitNumber: 1,
      stage: session.phase,
      allowedVocabulary: [...session.coreWords, ...session.extendedWords],
      learningObjectives: [session.objective, session.grammarTarget, session.pronunciationFocus],
      requiredConcepts: session.acceptance.requiredAnyVocab.slice(0, 5),
      achievedConcepts: [...deterministic.coreWordsUsed, ...deterministic.extendedWordsUsed],
      hintLevel: Math.min(3, attempts),
      waitingForRetry: !deterministic.accepted,
      retryTargetSkill: deterministic.focusSkill,
    })

    const aiMessage = response.message?.trim()
    const aiAccepted = typeof response.evaluation?.correct === 'boolean'
      ? response.evaluation.correct
      : deterministic.accepted
    if (!aiMessage) return deterministic

    const latencyMs = Date.now() - t2
    logger.info('Class 5 cloud AI provider evaluation completed', {
      levelId: DESCRIBING_PEOPLE_LEVEL_ID,
      sessionId: session.id,
      decisionSource: 'QWEN_SEMANTIC',
      provider: provider.name,
      model: env.qwenModel || env.conversationGroqModel || env.groqModel,
      latencyMs,
    })
    return {
      ...deterministic,
      accepted: aiAccepted,
      verdict: aiAccepted ? 'correct' : deterministic.verdict === 'correct' ? 'partial' : deterministic.verdict,
      decisionSource: 'QWEN_SEMANTIC' as const,
      feedbackMessage: aiMessage.slice(0, 320),
      aiMeta: { provider: provider.name, model: env.qwenModel || env.conversationGroqModel || env.groqModel, latencyMs },
    }
  } catch (error) {
    logger.warn('Describing People AI evaluation fell back to deterministic', {
      sessionId: session.id,
      decisionSource: 'DETERMINISTIC_FALLBACK',
      reason: error instanceof Error ? error.message : 'unknown',
    })
    return deterministic
  }
}

export function createDescribingPeopleRouter(audience: 'staff' | 'student' = 'staff') {
  const router = Router()
  const isStudent = audience === 'student'

  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store')
    next()
  })

  if (isStudent) {
    router.get('/', catchAsync(async (req, res) => {
      try {
        const state = await describingPeoplePractice.readState(req.auth, 'read')
        ok(res, { eligible: true, ...state })
      } catch (error) {
        if (!(error instanceof ApiError) || error.code !== 'FORBIDDEN') throw error
        ok(res, { eligible: false })
      }
    }))

    router.post('/start', catchAsync(async (req, res) => {
      ok(res, await describingPeoplePractice.readState(req.auth, 'start'))
    }))

    router.post('/replay/start', catchAsync(async (req, res) => {
      ok(res, await describingPeoplePractice.readState(req.auth, 'replay'))
    }))

    router.post('/ack', catchAsync(async (req, res) => {
      const parsed = ackSchema.safeParse(req.body)
      if (!parsed.success) throw ApiError.badRequest('Invalid acknowledgement payload')
      const state = await describingPeoplePractice.acknowledge(
        req.auth,
        parsed.data.sessionId,
        parsed.data.ticket,
        parsed.data.mode ?? 'learning',
        parsed.data.rubric,
      )
      ok(res, state)
    }))
  }

  router.get('/plan', (_req, res) => {
    ok(res, {
      levelId: DESCRIBING_PEOPLE_LEVEL_ID,
      revision: DESCRIBING_PEOPLE_REVISION,
      totalSessions: DESCRIBING_PEOPLE_DATA.totalSessions,
      cefr: DESCRIBING_PEOPLE_DATA.cefr,
      marathiSupport: DESCRIBING_PEOPLE_DATA.marathiSupport,
      audience,
      sessions: DESCRIBING_PEOPLE_DATA.sessions.map(s => ({
        id: s.id,
        order: s.order,
        week: s.week,
        phase: s.phase,
        title: s.title,
        scene: s.scene,
        turnProfile: s.turnProfile,
        listeningBudget: getListeningBudget(s.turnProfile as DescribingPeopleTurnProfile),
        independent: s.acceptance.independent,
      })),
    })
  })

  router.get('/availability', catchAsync(async (req, res) => {
    if (isStudent) await describingPeoplePractice.readState(req.auth, 'read')
    const voiceReady = Boolean(env.sarvamApiKey?.trim() && process.env.AZURE_SPEECH_KEY?.trim())
    const qwenConfigured = Boolean(
      (env.aiProvider === 'qwen' && (env.qwenApiKey || env.qwenApiBase)) ||
      (env.aiProvider === 'groq' && env.groqApiKey) ||
      (env.aiProvider === 'openai' && env.openaiApiKey),
    )
    ok(res, {
      available: voiceReady,
      voiceReady,
      qwenConfigured,
      sarvamModel: env.sarvamSttModel,
      azureVoice: process.env.AZURE_SPEECH_VOICE || env.azureSpeechVoice,
      levelId: DESCRIBING_PEOPLE_LEVEL_ID,
      revision: DESCRIBING_PEOPLE_REVISION,
      audience,
    })
  }))

  router.post('/prompt', voiceMediaLimiter, catchAsync(async (req, res) => {
    const parsed = promptSchema.safeParse(req.body)
    if (!parsed.success) throw ApiError.badRequest('Invalid Class 5 prompt request')
    const { sessionId, locale, hintLevel = 0, mode = 'learning' } = parsed.data
    const session = getDescribingPeopleSession(sessionId)
    if (!session) throw ApiError.notFound()
    if (isStudent) await describingPeoplePractice.checkTurn(req.auth, sessionId, mode)

    const scope = { activity: DESCRIBING_PEOPLE_LEVEL_ID, step: sessionId, authorization: req.headers.authorization || '', promptTicket: locale }
    const ticket = issueTeacherContext(scope, { kind: 'practice', topic: sessionId, attempts: 0 }, [sessionId])
    if (!ticket) throw ApiError.forbidden()

    const text = hintLevel > 0 && session.hints[hintLevel - 1]
      ? session.hints[hintLevel - 1]
      : session.teacherPrompt[locale]

    const listeningBudget = getListeningBudget(session.turnProfile as DescribingPeopleTurnProfile)
    const abort = new AbortController()
    res.once('close', () => { if (!res.writableEnded) abort.abort() })

    // 1. S3-first Priya v7 narration for canonical English un-hinted prompts
    if (locale === 'en' && hintLevel === 0 && (process.env.AWS_S3_BUCKET?.trim() || process.env.S3_BUCKET?.trim())) {
      try {
        const { s3Key } = buildDescribingPeopleAudioKey(session.id, text)
        const cached = await S3Service.getAudio(s3Key)
        if (cached && cached.length <= 4 * 1024 * 1024 && hasExpectedAudioHeader(cached, 'audio/wav')) {
          if (!res.destroyed && !abort.signal.aborted) {
            ok(res, {
              audioBase64: cached.toString('base64'),
              contentType: 'audio/wav',
              provider: 'priya-v7-s3',
              text,
              ticket,
              listenAfter: true,
              listeningBudget,
              sentenceMode: session.sentenceMode,
              sentenceTemplate: session.sentenceTemplate,
            })
          }
          return
        }
      } catch (error) {
        logger.debug('Describing People S3 Priya prompt miss, falling back to Azure', {
          sessionId,
          reason: error instanceof Error ? error.message : 'unknown',
        })
      }
    }

    // 2. Azure Neural TTS fallback (and default for HI/MR explanations & hints)
    if (process.env.AZURE_SPEECH_KEY?.trim()) {
      try {
        checkProvider()
        const audio = await azure(text, spokenLanguage(locale), abort.signal)
        if (!res.destroyed && !abort.signal.aborted) {
          ok(res, { ...audio, text, ticket, listenAfter: true, listeningBudget, sentenceMode: session.sentenceMode, sentenceTemplate: session.sentenceTemplate })
        }
        return
      } catch (error) {
        logger.warn('Describing People Azure prompt synthesis unavailable', {
          sessionId,
          reason: error instanceof Error ? error.message : 'unknown',
        })
      }
    }

    ok(res, {
      audioBase64: '',
      contentType: 'audio/mpeg',
      provider: 'unavailable',
      text,
      ticket,
      listenAfter: true,
      listeningBudget,
      sentenceMode: session.sentenceMode,
      sentenceTemplate: session.sentenceTemplate,
    })
  }))

  router.post('/turn', voiceMediaLimiter, parseVoiceUpload, catchAsync(async (req, res) => {
    const upload = req as VoiceUploadRequest
    const fields = upload.voiceFields || {}
    const sessionIdParsed = sessionIdSchema.safeParse(fields.sessionId)
    const localeParsed = localeSchema.safeParse(fields.locale ?? 'en')
    const modeParsed = runModeSchema.safeParse(fields.mode ?? 'learning')
    if (!sessionIdParsed.success || !localeParsed.success || !modeParsed.success) {
      throw ApiError.badRequest('Invalid Class 5 turn request')
    }
    const sessionId = sessionIdParsed.data
    const locale = localeParsed.data
    const mode = modeParsed.data
    const session = getDescribingPeopleSession(sessionId)
    if (!session) throw ApiError.notFound()
    if (isStudent) await describingPeoplePractice.checkTurn(req.auth, sessionId, mode)

    const scope = { activity: DESCRIBING_PEOPLE_LEVEL_ID, step: sessionId, authorization: req.headers.authorization || '', promptTicket: locale }
    const initial = readTeacherContext(scope, fields.ticket, [sessionId])
    const continued = fields.teacherContext ? readTeacherContext(scope, fields.teacherContext, [sessionId]) : initial
    if (!initial || initial.attempts !== 0 || !continued || continued.attempts >= 4) throw ApiError.forbidden()

    checkProvider()
    const file = upload.voiceFile
    const durationMs = Number(fields.durationMs)
    if (!file || !file.size || file.size > 4 * 1024 * 1024 || !isSupportedVoiceAudioMimeType(file.mimetype) || !Number.isFinite(durationMs) || durationMs < 250 || durationMs > 12000) {
      throw ApiError.badRequest('Invalid recording payload')
    }

    const abort = new AbortController()
    res.once('close', () => { if (!res.writableEnded) abort.abort() })
    const provider = getSpeechProvider()
    if (provider.name !== 'sarvam') throw ApiError.serviceUnavailable('Sarvam STT is required')

    const stt = await provider.transcribe({
      audioBase64: file.buffer.toString('base64'),
      mimeType: file.mimetype,
      durationMs,
      signal: abort.signal,
      detectLanguage: true,
    })
    if (res.destroyed || abort.signal.aborted) return
    if (!stt.available) throw ApiError.provider('Speech recognition unavailable')

    const transcript = stt.transcript?.trim() || ''
    const heard = Boolean(transcript)

    const meaning = heard
      ? scopedMeaningQuestion(transcript, {
          targets: [...session.coreWords, ...session.extendedWords, 'than'],
          grammar: session.grammarTarget,
          independent: session.acceptance.independent,
        }, locale)
      : null

    const attempts = continued.attempts + 1
    if (meaning && meaning.kind === 'DEFINE_TERM') {
      const audio = await azure(meaning.message, spokenLanguage(locale), abort.signal)
      const teacherContext = issueTeacherContext(scope, { kind: 'practice', topic: sessionId, attempts: continued.attempts }, [sessionId])
      ok(res, {
        ...audio,
        transcript,
        heard: true,
        retry: true,
        advance: false,
        verdict: 'help',
        decisionSource: 'LOCAL_MEANING_HELP',
        message: meaning.message,
        language: spokenLanguage(locale),
        teacherContext,
        failedAttempts: continued.attempts,
      })
      return
    }

    const adaptiveContext = isStudent
      ? (await describingPeoplePractice.readState(req.auth, 'read').catch(() => null))?.adaptiveSignals
      : undefined
    const evaluation = await evaluateWithQwenOrFallback(session, transcript, locale, abort.signal, { durationMs }, continued.attempts, adaptiveContext)
    if (res.destroyed || abort.signal.aborted) return

    if (isStudent && !evaluation.accepted) {
      const missingCore = session.coreWords.filter(w => !evaluation.coreWordsUsed.includes(w)).slice(0, 2)
      const comparativeIssue = session.acceptance.preferredGrammar.includes('than') && !evaluation.grammarSignals.hasThan
      await describingPeoplePractice.recordAdaptiveSignal(req.auth, mode, {
        struggledWords: missingCore,
        comparativeIssue,
        hintUsed: continued.attempts > 0,
      }).catch(() => undefined)
    }

    const audio = await azure(evaluation.feedbackMessage, spokenLanguage(locale), abort.signal)
    const retry = !evaluation.accepted && attempts < 4
    const teacherContext = retry
      ? issueTeacherContext(scope, { kind: 'practice', topic: sessionId, attempts }, [sessionId])
      : undefined
    const ackTicket = isStudent && evaluation.accepted
      ? await describingPeoplePractice.receipt(req.auth, sessionId, mode)
      : undefined

    if (!res.destroyed && !abort.signal.aborted) {
      ok(res, {
        ...audio,
        transcript,
        heard,
        retry,
        advance: evaluation.accepted,
        verdict: evaluation.verdict,
        decisionSource: evaluation.decisionSource,
        aiMeta: evaluation.aiMeta,
        message: evaluation.feedbackMessage,
        language: spokenLanguage(locale),
        evaluation,
        teacherContext,
        ackTicket,
        failedAttempts: evaluation.accepted ? 0 : attempts,
      })
    }
  }))

  router.post('/accessible-turn', voiceMediaLimiter, catchAsync(async (req, res) => {
    const parsed = textTurnSchema.safeParse(req.body)
    if (!parsed.success) throw ApiError.badRequest('Invalid accessible text turn')
    const { sessionId, locale, transcript, ticket, teacherContext, mode = 'learning' } = parsed.data
    const session = getDescribingPeopleSession(sessionId)
    if (!session) throw ApiError.notFound()
    if (isStudent) await describingPeoplePractice.checkTurn(req.auth, sessionId, mode)

    const scope = { activity: DESCRIBING_PEOPLE_LEVEL_ID, step: sessionId, authorization: req.headers.authorization || '', promptTicket: locale }
    const initial = readTeacherContext(scope, ticket, [sessionId])
    const continued = teacherContext ? readTeacherContext(scope, teacherContext, [sessionId]) : initial
    if (!initial || initial.attempts !== 0 || !continued || continued.attempts >= 4) throw ApiError.forbidden()

    const abort = new AbortController()
    res.once('close', () => { if (!res.writableEnded) abort.abort() })
    const evaluation = await evaluateWithQwenOrFallback(session, transcript, locale, abort.signal, undefined, continued.attempts)
    evaluation.rubric.fluency = { score: null, status: 'unverified' }
    evaluation.rubric.pronunciation = {
      score: null,
      status: 'unverified',
      note: 'Typed accessibility input cannot count as spoken pronunciation or fluency evidence.',
    }

    const attempts = continued.attempts + 1
    const retry = !evaluation.accepted && attempts < 4
    const nextContext = retry
      ? issueTeacherContext(scope, { kind: 'practice', topic: sessionId, attempts }, [sessionId])
      : undefined
    const ackTicket = isStudent && evaluation.accepted
      ? await describingPeoplePractice.receipt(req.auth, sessionId, mode)
      : undefined

    ok(res, {
      transcript,
      heard: true,
      retry,
      advance: evaluation.accepted,
      verdict: evaluation.verdict,
      decisionSource: evaluation.decisionSource,
      aiMeta: evaluation.aiMeta,
      message: evaluation.feedbackMessage,
      language: spokenLanguage(locale),
      evaluation,
      teacherContext: nextContext,
      ackTicket,
      failedAttempts: evaluation.accepted ? 0 : attempts,
      inputMode: 'text-accessible',
    })
  }))

  return router
}

export default createDescribingPeopleRouter('staff')
