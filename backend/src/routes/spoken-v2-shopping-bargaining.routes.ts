import { Router } from 'express'
import { School } from '../models/School'
import { getTeacherPortalContext } from '../services/teacher-portal.service'
import { z } from 'zod'
import {
  SHOPPING_BARGAINING_DATA,
  SHOPPING_BARGAINING_LEVEL_ID,
  SHOPPING_BARGAINING_REVISION,
  buildShoppingAudioKey,
  evaluateShoppingDeterministic,
  getShoppingListeningBudget,
  getShoppingSession,
  type ShoppingLocale,
  type ShoppingTurnProfile,
} from '../curriculum/spoken-v2/shopping-and-bargaining'
import { shoppingBargainingPractice } from '../services/shopping-bargaining-practice'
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
import { logger } from '../utils/logger'
import { catchAsync } from '../utils/catchAsync'
import { ApiError } from '../utils/ApiError'
import { ok } from '../utils/ApiResponse'

const sessionIdSchema = z.string().regex(/^spoken-v2-g05-l03-s(?:0[1-9]|1[0-6])$/)
const interactionIdSchema = z.string().regex(/^s(?:0[1-9]|1[0-6])-t[1-6]$/).optional()
const localeSchema = z.enum(['en', 'hi', 'mr']).default('en')
const runModeSchema = z.enum(['learning', 'replay']).default('learning')

const promptSchema = z.object({
  sessionId: sessionIdSchema,
  interactionId: interactionIdSchema,
  locale: localeSchema,
  hintLevel: z.number().int().min(0).max(3).optional(),
  mode: runModeSchema.optional(),
  stagePermit: z.string().max(2048).optional(),
}).strict()

const ackSchema = z.object({
  sessionId: sessionIdSchema,
  ticket: z.string().min(10).max(4096),
  mode: runModeSchema.optional(),
}).strict()

const textTurnSchema = z.object({
  sessionId: sessionIdSchema,
  interactionId: interactionIdSchema,
  locale: localeSchema,
  transcript: z.string().trim().min(1).max(1200),
  ticket: z.string().min(10).max(4096),
  teacherContext: z.string().max(2048).optional(),
  durationMs: z.number().finite().min(250).max(12000).optional(),
  mode: runModeSchema.optional(),
  inputMode: z.enum(['text-accessible']).default('text-accessible'),
}).strict()

const canCallAI=()=> (env.aiProvider==='qwen'&&Boolean(env.qwenApiKey||env.qwenApiBase))||(env.aiProvider==='groq'&&Boolean(env.groqApiKey))||(env.aiProvider==='openai'&&Boolean(env.openaiApiKey))||(env.aiProvider==='python'&&Boolean(env.aiServiceUrl))

// Only reviewed, closed-set curriculum evidence leaves the backend. Provider review
// is advisory; it cannot certify speech, change the receipt or generate child-facing feedback.
async function evaluateWithQwenOrFallback(
  session: NonNullable<ReturnType<typeof getShoppingSession>>,
  transcript: string, locale: ShoppingLocale, signal: AbortSignal,
  timingEvidence?: { durationMs?: number }, attempts = 0, interactionId?: string,
  _adaptiveContext?: { struggledWords: string[]; grammarIssues: number; totalHintsUsed: number },
): Promise<ReturnType<typeof evaluateShoppingDeterministic> & { aiMeta?: undefined }> {
  const interaction = session.interactions.find(i => i.id === interactionId)
  const result = evaluateShoppingDeterministic(session, transcript, locale, timingEvidence, interaction)
  if (!result.accepted || result.safetyRedirect || !canCallAI() || signal.aborted) return result
  try {
    const provider = getAIProvider({ grade: 5, levelId: SHOPPING_BARGAINING_LEVEL_ID })
    if (provider.name === 'mock') return result
    const response = await provider.generate({
      studentName: 'Class 5 Learner', grade: 5, levelId: SHOPPING_BARGAINING_LEVEL_ID,
      levelTitle: 'Shopping and Bargaining', lessonTitle: session.title, activityTitle: session.title,
      sceneKey: session.scene, activityTarget: session.grammarTarget, recentMistakes: [],
      memoryFacts: ['Fictional classroom role-play only. Never ask for real payment or personal information.'],
      promptContext: 'Review the verified English language evidence only. Confirm the linguistic target.',
      studentMessage: JSON.stringify({ usedVocabulary: [...result.coreWordsUsed, ...result.extendedWordsUsed], grammar: result.grammarSignals, sentences: result.sentenceCount, words: result.wordCount }),
      preferredExplanationLanguage: locale==='mr'?'Marathi':locale==='hi'?'Hindi':'English',
      unitNumber: 3, stage: session.phase, allowedVocabulary: [...session.coreWords,...session.extendedWords],
      learningObjectives: [session.objective, session.grammarTarget],
      requiredConcepts: session.acceptance.requiredAnyVocab.slice(0,5),
      achievedConcepts: [...result.coreWordsUsed,...result.extendedWordsUsed],
      hintLevel: Math.min(3, attempts), waitingForRetry: false, retryTargetSkill: result.focusSkill,
    })
    void response.evaluation
  } catch { /* Deterministic evidence remains authoritative. Never log a child's transcript. */ }
  return result
}

type ShoppingSession = NonNullable<ReturnType<typeof getShoppingSession>>
const interactionTopics = (session: ShoppingSession) => session.interactions.flatMap(i => [i.id, `permit:${i.id}`])
export function shoppingStagePermit(scope: Parameters<typeof issueTeacherContext>[0], session: ShoppingSession, interactionId: string) {
  const i = session.interactions.findIndex(v => v.id === interactionId)
  const next = session.interactions[i + 1]
  if (i < 0 || !next) return undefined
  return issueTeacherContext(scope, { kind: 'practice', topic: `permit:${next.id}`, attempts: 0 }, interactionTopics(session))
}
export function shoppingPromptTicket(scope: Parameters<typeof issueTeacherContext>[0], session: ShoppingSession, interactionId: string, permit?: string) {
  const i = session.interactions.findIndex(v => v.id === interactionId)
  if (i < 0 || (i > 0 && readTeacherContext(scope, permit, interactionTopics(session))?.topic !== `permit:${interactionId}`)) return undefined
  return issueTeacherContext(scope, { kind: 'practice', topic: interactionId, attempts: 0 }, interactionTopics(session))
}
export function shoppingTurnContext(scope: Parameters<typeof issueTeacherContext>[0], session: ShoppingSession, interactionId: string, ticket: unknown, continued: unknown) {
  const topics = interactionTopics(session)
  const initial = readTeacherContext(scope, ticket, topics)
  const current = continued ? readTeacherContext(scope, continued, topics) : initial
  if (!session.interactions.some(i => i.id === interactionId) || initial?.topic !== interactionId || initial.attempts !== 0 || current?.topic !== interactionId || current.attempts >= 4) return null
  return current
}
function shoppingRubric(e: ReturnType<typeof evaluateShoppingDeterministic>) {
  return { vocabulary: e.rubric.vocabulary.score, grammar: e.rubric.grammar.score, fluency: null, decisionSource: e.decisionSource }
}

export function createShoppingBargainingRouter(audience: 'staff' | 'student' = 'staff') {
  const router = Router()
  const isStudent = audience === 'student'

  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store')
    next()
  })

  if (!isStudent) router.use(catchAsync(async (req, _res, next) => {
    const actor = req.auth
    if (!actor?.schoolId || !await School.exists({_id: actor.schoolId, status:'active'})) throw ApiError.forbidden()
    if (actor.role === 'TEACHER') {
      const context = await getTeacherPortalContext(actor.schoolId, actor.id)
      if (!context.classrooms.some(c => c.grade === 5)) throw ApiError.forbidden()
    } else if (actor.role !== 'SCHOOL_ADMIN') throw ApiError.forbidden()
    next()
  }))
  if (isStudent) {
    router.get('/', catchAsync(async (req, res) => {
      try {
        const state = await shoppingBargainingPractice.readState(req.auth, 'read')
        ok(res, { eligible: true, ...state })
      } catch (error) {
        if (!(error instanceof ApiError) || error.code !== 'FORBIDDEN') throw error
        ok(res, { eligible: false, reason: error.message })
      }
    }))

    router.post('/start', catchAsync(async (req, res) => {
      ok(res, await shoppingBargainingPractice.readState(req.auth, 'start'))
    }))

    router.post('/replay/start', catchAsync(async (req, res) => {
      ok(res, await shoppingBargainingPractice.readState(req.auth, 'replay'))
    }))

    router.post('/ack', catchAsync(async (req, res) => {
      const parsed = ackSchema.safeParse(req.body)
      if (!parsed.success) throw ApiError.badRequest('Invalid acknowledgement payload')
      const state = await shoppingBargainingPractice.acknowledge(
        req.auth,
        parsed.data.sessionId,
        parsed.data.ticket,
        parsed.data.mode ?? 'learning',
      )
      ok(res, state)
    }))
  }

  router.get('/plan', (_req, res) => {
    ok(res, {
      levelId: SHOPPING_BARGAINING_LEVEL_ID,
      revision: SHOPPING_BARGAINING_REVISION,
      totalSessions: SHOPPING_BARGAINING_DATA.totalSessions,
      cefr: SHOPPING_BARGAINING_DATA.cefr,
      marathiSupport: SHOPPING_BARGAINING_DATA.marathiSupport,
      audience,
      sessions: SHOPPING_BARGAINING_DATA.sessions.map(s => ({
        id: s.id,
        order: s.order,
        week: s.week,
        phase: s.phase,
        title: s.title,
        scene: s.scene,
        interactionCount: s.interactions.length,
        turnProfile: s.turnProfile,
        listeningBudget: getShoppingListeningBudget(s.turnProfile as ShoppingTurnProfile),
        independent: s.acceptance.independent,
      })),
    })
  })

  router.get('/availability', catchAsync(async (req, res) => {
    if (isStudent) await shoppingBargainingPractice.readState(req.auth, 'read')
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
      levelId: SHOPPING_BARGAINING_LEVEL_ID,
      revision: SHOPPING_BARGAINING_REVISION,
      audience,
    })
  }))

  router.post('/word', voiceMediaLimiter, catchAsync(async (req, res) => {
    const parsed = z.object({ sessionId: sessionIdSchema, word: z.string().trim().min(1).max(48), mode: runModeSchema }).strict().safeParse(req.body)
    if (!parsed.success) throw ApiError.badRequest('Invalid word request')
    const { sessionId, word, mode } = parsed.data
    const session = getShoppingSession(sessionId)
    if (!session) throw ApiError.notFound()
    if (isStudent) await shoppingBargainingPractice.checkTurn(req.auth, sessionId, mode)
    if (session.acceptance.independent) throw ApiError.forbidden()
    const words = [...session.coreWords, ...session.extendedWords, ...SHOPPING_BARGAINING_DATA.pronunciationLab.vSounds.words, ...SHOPPING_BARGAINING_DATA.pronunciationLab.wSounds.words, ...SHOPPING_BARGAINING_DATA.characters.filter(c => session.characters.includes(c.id)).map(c => c.name)]
    const canonical = words.find(w => w.toLowerCase() === word.toLowerCase())
    if (!canonical) throw ApiError.badRequest('Word is not in the reviewed session')
    const abort = new AbortController()
    res.once('close', () => { if (!res.writableEnded) abort.abort() })
    checkProvider()
    ok(res, await azure(canonical, spokenLanguage('en'), abort.signal))
  }))

  router.post('/prompt', voiceMediaLimiter, catchAsync(async (req, res) => {
    const parsed = promptSchema.safeParse(req.body)
    if (!parsed.success) throw ApiError.badRequest('Invalid Class 5 L3 prompt request')
    const { sessionId, interactionId, locale, hintLevel = 0, mode = 'learning', stagePermit } = parsed.data
    const session = getShoppingSession(sessionId)
    if (!session) throw ApiError.notFound()
    const turn = isStudent ? await shoppingBargainingPractice.checkTurn(req.auth, sessionId, mode) : null
    const interaction = session.interactions.find(i => i.id === interactionId)
    if (!interaction) throw ApiError.badRequest('Canonical interaction required')
    const scope = { activity: SHOPPING_BARGAINING_LEVEL_ID, step: sessionId, authorization: req.headers.authorization || '', promptTicket: `${locale}:${mode}:${turn?.id ?? 'staff'}` }
    const ticket = shoppingPromptTicket(scope, session, interaction.id, stagePermit)
    if (!ticket) throw ApiError.forbidden()

    const text = interaction.prompt

    const listeningBudget = getShoppingListeningBudget(session.turnProfile as ShoppingTurnProfile)
    const abort = new AbortController()
    res.once('close', () => { if (!res.writableEnded) abort.abort() })

    if (locale === 'en' && !interaction && hintLevel === 0 && (process.env.AWS_S3_BUCKET?.trim() || process.env.S3_BUCKET?.trim())) {
      try {
        const { s3Key } = buildShoppingAudioKey(session.id, text)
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
        logger.debug('Shopping S3 Priya prompt miss, falling back to Azure', {
          sessionId,
          reason: error instanceof Error ? error.message : 'unknown',
        })
      }
    }

    if (process.env.AZURE_SPEECH_KEY?.trim()) {
      try {
        checkProvider()
        const audio = await azure(text, spokenLanguage(locale), abort.signal)
        if (!res.destroyed && !abort.signal.aborted) {
          ok(res, {
            ...audio,
            text,
            ticket,
            listenAfter: true,
            listeningBudget,
            sentenceMode: session.sentenceMode,
            sentenceTemplate: interaction?.template ?? session.sentenceTemplate,
          })
        }
        return
      } catch (error) {
        logger.warn('Shopping Azure prompt synthesis unavailable', {
          sessionId,
          reason: error instanceof Error ? error.message : 'unknown',
        })
      }
    }

    throw ApiError.serviceUnavailable('Azure teacher audio is unavailable')
  }))

  router.post('/turn', voiceMediaLimiter, parseVoiceUpload, catchAsync(async (req, res) => {
    const upload = req as VoiceUploadRequest
    const fields = upload.voiceFields || {}
    const sessionIdParsed = sessionIdSchema.safeParse(fields.sessionId)
    const interactionIdParsed = interactionIdSchema.safeParse(fields.interactionId || undefined)
    const localeParsed = localeSchema.safeParse(fields.locale ?? 'en')
    const modeParsed = runModeSchema.safeParse(fields.mode ?? 'learning')
    if (!sessionIdParsed.success || !localeParsed.success || !modeParsed.success) {
      throw ApiError.badRequest('Invalid Class 5 L3 turn request')
    }
    const sessionId = sessionIdParsed.data
    const interactionId = interactionIdParsed.success ? interactionIdParsed.data : undefined
    const locale = localeParsed.data
    const mode = modeParsed.data
    const session = getShoppingSession(sessionId)
    if (!session) throw ApiError.notFound()
    const turn = isStudent ? await shoppingBargainingPractice.checkTurn(req.auth, sessionId, mode) : null
    if (!interactionId) throw ApiError.badRequest('Canonical interaction required')
    const scope = { activity: SHOPPING_BARGAINING_LEVEL_ID, step: sessionId, authorization: req.headers.authorization || '', promptTicket: `${locale}:${mode}:${turn?.id ?? 'staff'}` }
    const continued = shoppingTurnContext(scope, session, interactionId, fields.ticket, fields.teacherContext)
    if (!continued) throw ApiError.forbidden()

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
          targets: [...session.coreWords, ...session.extendedWords],
          grammar: session.grammarTarget,
          independent: session.acceptance.independent,
        }, locale)
      : null

    const attempts = continued.attempts + 1
    if (meaning && meaning.kind === 'DEFINE_TERM') {
      const audio = await azure(meaning.message, spokenLanguage(locale), abort.signal)
      const teacherContext = issueTeacherContext(scope, { kind: 'practice', topic: interactionId, attempts: continued.attempts }, interactionTopics(session))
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
      ? (await shoppingBargainingPractice.readState(req.auth, 'read').catch(() => null))?.adaptiveSignals
      : undefined
    const evaluation = await evaluateWithQwenOrFallback(session, transcript, locale, abort.signal, { durationMs }, continued.attempts, interactionId, adaptiveContext)
    if (res.destroyed || abort.signal.aborted) return

    if (isStudent && !evaluation.accepted) {
      const missingCore = session.coreWords.filter(w => !evaluation.coreWordsUsed.includes(w)).slice(0, 2)
      await shoppingBargainingPractice.recordAdaptiveSignal(req.auth, mode, {
        struggledWords: missingCore,
        grammarIssue: evaluation.verdict === 'grammar_improvable',
        hintUsed: continued.attempts > 0,
      }).catch(() => undefined)
    }

    const audio = await azure(evaluation.feedbackMessage, spokenLanguage(locale), abort.signal)
    const retry = !evaluation.accepted && attempts < 4
    const teacherContext = retry
      ? issueTeacherContext(scope, { kind: 'practice', topic: interactionId, attempts }, interactionTopics(session))
      : undefined
    const isFinalInteraction = session.interactions[session.interactions.length - 1]?.id === interactionId
    const ackTicket = isStudent && evaluation.accepted && isFinalInteraction
      ? await shoppingBargainingPractice.receipt(req.auth, sessionId, mode, shoppingRubric(evaluation))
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
        stagePermit: evaluation.accepted ? shoppingStagePermit(scope, session, interactionId) : undefined,
        failedAttempts: evaluation.accepted ? 0 : attempts,
      })
    }
  }))

  router.post('/accessible-turn', voiceMediaLimiter, catchAsync(async (req, res) => {
    const parsed = textTurnSchema.safeParse(req.body)
    if (!parsed.success) throw ApiError.badRequest('Invalid accessible text turn')
    const { sessionId, interactionId, locale, transcript, ticket, teacherContext, mode = 'learning' } = parsed.data
    const session = getShoppingSession(sessionId)
    if (!session) throw ApiError.notFound()
    const turn = isStudent ? await shoppingBargainingPractice.checkTurn(req.auth, sessionId, mode) : null
    if (!interactionId) throw ApiError.badRequest('Canonical interaction required')
    const scope = { activity: SHOPPING_BARGAINING_LEVEL_ID, step: sessionId, authorization: req.headers.authorization || '', promptTicket: `${locale}:${mode}:${turn?.id ?? 'staff'}` }
    const continued = shoppingTurnContext(scope, session, interactionId, ticket, teacherContext)
    if (!continued) throw ApiError.forbidden()

    const abort = new AbortController()
    res.once('close', () => { if (!res.writableEnded) abort.abort() })
    const evaluation = await evaluateWithQwenOrFallback(session, transcript, locale, abort.signal, undefined, continued.attempts, interactionId)
    evaluation.rubric.fluency = { score: null, status: 'unverified' }
    evaluation.rubric.pronunciation = {
      score: null,
      status: 'unverified',
      note: 'Typed accessibility input cannot count as spoken pronunciation or fluency evidence.',
    }

    const audio = await azure(evaluation.feedbackMessage, spokenLanguage(locale), abort.signal)
    if (abort.signal.aborted || res.destroyed) return
    const attempts = continued.attempts + 1
    const retry = !evaluation.accepted && attempts < 4
    const nextContext = retry
      ? issueTeacherContext(scope, { kind: 'practice', topic: interactionId, attempts }, interactionTopics(session))
      : undefined
    const isFinalInteraction = session.interactions[session.interactions.length - 1]?.id === interactionId
    const ackTicket = isStudent && evaluation.accepted && isFinalInteraction
      ? await shoppingBargainingPractice.receipt(req.auth, sessionId, mode, shoppingRubric(evaluation))
      : undefined

    ok(res, {
      ...audio,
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
      stagePermit: evaluation.accepted ? shoppingStagePermit(scope, session, interactionId) : undefined,
      failedAttempts: evaluation.accepted ? 0 : attempts,
      inputMode: 'text-accessible',
    })
  }))

  return router
}

export default createShoppingBargainingRouter('staff')
