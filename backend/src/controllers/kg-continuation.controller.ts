import type { Request, Response } from 'express'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { Types } from 'mongoose'
import { Student } from '../models/Student'
import { KGAlphabetProgress } from '../models/KGAlphabetProgress'
import { KGLevel2Progress } from '../models/KGLevel2Progress'
import { KGContinuationProgress, type IKGContinuationProgress } from '../models/KGContinuationProgress'
import { KGContinuationAttempt, type IKGContinuationAttempt } from '../models/KGContinuationAttempt'
import { KGRewardsService } from '../services/kg-rewards.service'
import { isAuthorizedKGAlphabetStudent } from '../services/kg-pilot-access'
import { KGSpeechService } from '../services/kg-speech.service'
import { AzureVoiceProvider } from '../providers/voice/AzureVoiceProvider'
import { getKGAzureNarrationAudio } from '../services/kg-azure-narration.service'
import { issueKGFeedbackReceipt, verifyKGFeedbackReceipt } from '../services/kg-feedback-receipt'
import { isSupportedVoiceAudioMimeType } from '../schemas/voice.schema'
import { KG_CONTINUATION_LEVELS, KG_LEVEL7_STUDENT_ENABLED, isKGContinuationLevel, continuationLesson, getKGContinuationNarration, gradeLevel7StageTranscription, type KGContinuationLevel, type Level7Locale } from '../kg/student-continuation-catalog'
import { composeKGTeachingTurn, type KGTeachingLocale } from '../teaching/kg-teaching-turn'
import { stableKGTeachingLanguage } from '../services/kg-teaching-language'
import { ApiError } from '../utils/ApiError'
import { KG_STUDENT_INTRO_MINIMUM_MS } from '../kg/student-intro-durations'
import { ok } from '../utils/ApiResponse'
import { catchAsync } from '../utils/catchAsync'
import { logger } from '../utils/logger'
import { createTurnTimer, logTurnTiming, parseSlowTurnMs, serverTimingHeader, type TurnTimer } from '../services/kg-turn-timing'
import {
  issueKGLevel6PlaybackTicket,
  verifyKGLevel6PlaybackTicket,
} from '../services/kg-level6-video.service'

const INTRO_VALID_MS = 2 * 60 * 60_000
const hash = (value: string) => createHash('sha256').update(value).digest('hex')
function safeSame(a: string, b: string) {
  const x = Buffer.from(a, 'hex'), y = Buffer.from(b, 'hex')
  return x.length === 32 && y.length === 32 && timingSafeEqual(x, y)
}
function safeId(raw: unknown) {
  if (typeof raw !== 'string' || !/^[a-zA-Z0-9_-]{12,80}$/.test(raw)) throw ApiError.badRequest('Invalid answer ID')
  return raw
}
function requestedLevel(req: Request): KGContinuationLevel {
  const raw = req.params.level
  const number = typeof raw === 'string' && /^[3-9]$/.test(raw) ? Number(raw) : NaN
  if (!isKGContinuationLevel(number)) throw ApiError.notFound('That level has not been approved for this student pilot')
  return number
}
async function identity(req: Request) {
  if (req.auth?.role !== 'STUDENT') throw ApiError.forbidden('Student login required')
  const student = await Student.findOne({ _id: req.auth.id, schoolId: req.auth.schoolId })
    .select('_id schoolId grade status kgAlphabetPilotEnabled kgLevel6ReleaseApproved')
  if (!student || !isAuthorizedKGAlphabetStudent({
    id: student._id.toString(), grade: student.grade, status: student.status,
    kgAlphabetPilotEnabled: student.kgAlphabetPilotEnabled,
  })) throw ApiError.forbidden('KG student pilot not enabled')
  return {
    studentId: student._id,
    schoolId: student.schoolId,
    level6ReleaseApproved: student.kgLevel6ReleaseApproved === true,
  }
}
async function completedPrerequisite(
  studentId: Types.ObjectId,
  schoolId: Types.ObjectId,
  level: KGContinuationLevel,
  level6ReleaseApproved: boolean,
): Promise<boolean> {
  if (level === 3) {
    const kg1 = await KGAlphabetProgress.findOne({ studentId, schoolId }).select('currentIndex').lean()
    if (kg1?.currentIndex !== 8) return false
    const kg2 = await KGLevel2Progress.findOne({ studentId, schoolId }).select('currentIndex').lean()
    return kg2?.currentIndex === 6
  }
  if (level === 7) {
    if (!KG_LEVEL7_STUDENT_ENABLED) return false
    const previousLevel = level6ReleaseApproved ? 6 : 5
    const previous = await KGContinuationProgress.findOne({ studentId, schoolId, level: previousLevel })
      .select('currentIndex completedAt').lean()
    return Boolean(previous?.completedAt &&
      previous.currentIndex === continuationLesson(previousLevel as KGContinuationLevel).letters.length)
  }
  const previous = await KGContinuationProgress.findOne({ studentId, schoolId, level: level - 1 })
    .select('currentIndex completedAt').lean()
  return Boolean(previous?.completedAt && previous.currentIndex === continuationLesson((level - 1) as KGContinuationLevel).letters.length)
}
async function access(req: Request) {
  const level = requestedLevel(req)
  const { studentId, schoolId, level6ReleaseApproved } = await identity(req)
  if (level === 6 && !level6ReleaseApproved) {
    throw ApiError.forbidden('Kindergarten Level 6 has not been released for this student')
  }
  if (!(await completedPrerequisite(studentId, schoolId, level, level6ReleaseApproved))) {
    throw ApiError.forbidden('Complete the previous KG level before continuing')
  }
  return { studentId, schoolId, level }
}
async function row(studentId: Types.ObjectId, schoolId: Types.ObjectId, level: KGContinuationLevel) {
  let existing = await KGContinuationProgress.findOneAndUpdate(
    { studentId, level }, { $setOnInsert: {
      studentId, schoolId, level, currentIndex: 0,
      ...(level === 7 ? { currentStage: 'first-letter' } : {}),
    } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  ).select('+introTicketHash')
  if (!existing || existing.schoolId.toString() !== schoolId.toString()) throw ApiError.forbidden('KG progress school mismatch')
  if (level === 7 && !existing.currentStage) {
    await KGContinuationProgress.updateOne(
      { _id: existing._id, currentStage: { $exists: false } },
      { $set: { currentStage: 'first-letter' } },
    )
    existing.currentStage = 'first-letter'
  }
  return existing
}
function ticket(req: Request, record: IKGContinuationProgress) {
  const id = req.get('X-KG-Continuation-Intro') || ''
  if (!/^[a-f0-9]{64}$/.test(id) || !record.introTicketHash ||
      !safeSame(record.introTicketHash, hash(id)) || !record.introStartedAt ||
      Date.now() - record.introStartedAt.getTime() > INTRO_VALID_MS ||
      !record.introCompletedAt || record.introCompletedAt.getTime() < record.introStartedAt.getTime()) {
    throw ApiError.conflict('Watch the full introduction with Miss Julie first')
  }
  return hash(id)
}
function publicState(record: IKGContinuationProgress, pending: IKGContinuationAttempt | null) {
  const lesson = continuationLesson(record.level as KGContinuationLevel)
  return {
    level: record.level, title: lesson.title, currentIndex: record.currentIndex,
    ...(record.level === 7 ? { currentStage: record.currentStage || 'first-letter' } : {}),
    totalActivities: lesson.letters.length,
    completed: record.currentIndex === lesson.letters.length && Boolean(record.completedAt),
    completedAt: record.completedAt || null,
    activity: record.currentIndex < lesson.letters.length
      ? { letter: lesson.letters[record.currentIndex], mode: 'speak' } : null,
    pendingFeedback: pending ? {
      submissionId: pending.submissionId, letter: pending.letter,
      outcome: pending.outcome, feedbackText: pending.feedbackText,
    } : null,
  }
}
async function state(record: IKGContinuationProgress) {
  const [pending, latestAttempt] = await Promise.all([
    record.completedAt ? null : KGContinuationAttempt.findOne({
      studentId: record.studentId, schoolId: record.schoolId, level: record.level,
      index: record.currentIndex, feedbackAcknowledgedAt: { $exists: false },
    }).sort({ createdAt: -1 }),
    KGContinuationAttempt.findOne({
      studentId: record.studentId, schoolId: record.schoolId, level: record.level,
    }).sort({ createdAt: -1 }).select('feedbackLanguageCode'),
  ])
  return {
    ...publicState(record, pending),
    ...(record.level === 7 && latestAttempt?.feedbackLanguageCode
      ? { languageCode: latestAttempt.feedbackLanguageCode }
      : {}),
  }
}
function feedback(level: KGContinuationLevel, letter: string, verdict: IKGContinuationAttempt['outcome']) {
  const target = level === 6 ? 'vowel ' + letter : 'letter ' + letter
  if (level === 6) {
    if (verdict === 'correct') return 'Wonderful! You said the vowel ' + letter + '!'
    if (verdict === 'unclear') return 'I am listening. Take your time and say the vowel ' + letter + '.'
    return 'Good try! Listen again and say the vowel ' + letter + '.'
  }
  if (verdict === 'correct') return 'Wonderful! You said ' + letter + '! You are learning English!'
  if (verdict === 'unclear') return 'I am listening. Take your time and say the ' + target + '.'
  return 'Good try! Listen again and say the ' + target + '.'
}
function level7Feedback(
  word: string,
  stage: 'first-letter' | 'second-letter' | 'whole-word',
  outcome: IKGContinuationAttempt['outcome'],
  language: KGTeachingLocale,
) {
  const target = stage === 'first-letter' ? word[0] : stage === 'second-letter' ? word[1] : word
  if (language === 'hi-IN') {
    if (outcome === 'correct') return `शाबाश! आपने ${target} सही कहा।`
    if (outcome === 'unclear') return `मैं सुन नहीं पाई। आराम से फिर से ${target} बोलो।`
    return `अच्छी कोशिश! फिर से सुनो और ${target} बोलो।`
  }
  if (language === 'mr-IN') {
    if (outcome === 'correct') return `शाब्बास! तुम्ही ${target} छान म्हटले.`
    if (outcome === 'unclear') return `मला नीट ऐकू आले नाही. पुन्हा ${target} म्हणा.`
    return `छान प्रयत्न! पुन्हा ऐका आणि ${target} म्हणा.`
  }
  if (outcome === 'correct') return `Excellent! You said ${target}.`
  if (outcome === 'unclear') return `I could not hear ${target} clearly. Let’s try again.`
  return `Good try! Listen once more and say ${target}.`
}
async function voice(res: Response, text: string, receipt?: string, timer?: TurnTimer, language?: KGTeachingLocale) {
  const voiceStartedAt = Date.now()
  let audio: Buffer, contentType: string, provider: string
  try {
    const output = language
      ? await new AzureVoiceProvider().synthesizeUncached(text, { language })
      : await new AzureVoiceProvider().synthesizeUncached(text)
    audio = output.audio; contentType = output.contentType; provider = 'azure'
    if (audio.length < 256 || audio.length > 8 * 1024 * 1024) throw Error('Azure response invalid')
  } catch {
    throw ApiError.provider('KG_CONTINUATION_AUDIO_UNAVAILABLE')
  }
  if (audio.length < 256 || audio.length > 8 * 1024 * 1024 ||
      !/^audio\/[a-z0-9.+-]+(?:\s*;.*)?$/i.test(contentType)) throw ApiError.provider('KG_CONTINUATION_AUDIO_INVALID')
  if (timer) {
    timer.set('tts', Date.now() - voiceStartedAt)
    timer.note('ttsSource', 'azure')
    res.setHeader('Server-Timing', serverTimingHeader(timer.finish().steps))
  }
  res.setHeader('Content-Type', contentType)
  res.setHeader('Content-Length', String(audio.length))
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Voice-Provider', provider)
  if (receipt) res.setHeader('X-KG-Feedback-Receipt', receipt)
  res.send(audio)
}

export const KGContinuationController = {
  // One server-owned progression projection for every KG stone.
  overview: catchAsync(async (req: Request, res: Response) => {
    const { studentId, schoolId } = await identity(req)
    const [kg1, kg2, rows, student] = await Promise.all([
      KGAlphabetProgress.findOne({ studentId, schoolId }).select('currentIndex').lean(),
      KGLevel2Progress.findOne({ studentId, schoolId }).select('currentIndex').lean(),
      KGContinuationProgress.find({ studentId, schoolId }).select('level currentIndex completedAt').lean(),
      Student.findOne({ _id: studentId, schoolId }).select('kgLevel6ReleaseApproved').lean(),
    ])
    let previousComplete = kg1?.currentIndex === 8 && kg2?.currentIndex === 6
    let nextLevel: KGContinuationLevel | null = null
    const level6Released = student?.kgLevel6ReleaseApproved === true
    const levels = KG_CONTINUATION_LEVELS.map((level) => {
      const record = rows.find((r) => r.level === level)
      const finished = Boolean(previousComplete && record?.completedAt &&
        record.currentIndex === continuationLesson(level).letters.length)
      const available = previousComplete && (level !== 6 || level6Released)
      const status = !available ? 'LOCKED' : finished ? 'COMPLETED' : 'CURRENT'
      if (available && !finished && nextLevel === null) nextLevel = level
      if (level !== 6 || level6Released) previousComplete = finished
      return { level, title: continuationLesson(level).title, status, currentIndex: record?.currentIndex ?? 0,
        totalActivities: continuationLesson(level).letters.length }
    })
    // Reuse the same fresh, authenticated progress projection for PIN resume.
    // Never make the browser fetch KG1 and KG2 before asking for this overview.
    const nextStudentRoute = kg1?.currentIndex !== 8 ? '/student/kg'
      : kg2?.currentIndex !== 6 ? '/student/kg/level-2'
        : nextLevel ? '/student/kg/level-' + nextLevel : '/student/kg/map'
    const level5Completed = levels.find((level) => level.level === 5)?.status === 'COMPLETED'
    const level6Unlocked = Boolean(level5Completed && level6Released)
    res.setHeader('Cache-Control', 'private, no-store')
    const unavailableLevels = [
      ...(level6Released ? [] : [6]),
      ...(KG_LEVEL7_STUDENT_ENABLED ? [] : [7]),
      8, 9, 10,
    ]
    ok(res, {
      nextLevel,
      nextStudentRoute,
      levels,
      level6ReleaseApproved: level6Released,
      level6Unlocked,
      unavailableLevels,
    })
  }),
  getState: catchAsync(async (req: Request, res: Response) => {
    const { studentId, schoolId, level } = await access(req)
    res.setHeader('Cache-Control', 'private, no-store')
    ok(res, await state(await row(studentId, schoolId, level)))
  }),
  videoPlayback: catchAsync(async (req: Request, res: Response) => {
    const { studentId, schoolId, level } = await access(req)
    if (level !== 6) throw ApiError.notFound('Local introduction video is not configured for this level')
    const ticket = issueKGLevel6PlaybackTicket({
      subjectId: studentId.toString(),
      schoolId: schoolId.toString(),
      role: 'STUDENT',
      level: 6,
    })
    res.setHeader('Cache-Control', 'private, no-store')
    ok(res, {
      url: '/lessons/kg/level-06/vowels-introduction.mp4',
      ticket,
      contentType: 'video/mp4',
      expiresInSeconds: 300,
    })
  }),
  startIntro: catchAsync(async (req: Request, res: Response) => {
    const { studentId, schoolId, level } = await access(req)
    const progress = await row(studentId, schoolId, level)
    const replay = req.body?.replay === true
    if (replay && (level !== 6 || !progress.completedAt)) {
      throw ApiError.forbidden('Finish this level before replaying it')
    }
    if (progress.completedAt && !replay) return ok(res, { completed: true })
    const id = randomBytes(32).toString('hex')
    await KGContinuationProgress.updateOne({ studentId, schoolId, level }, {
      $set: { introTicketHash: hash(id), introStartedAt: new Date() },
      $unset: { introCompletedAt: 1 },
    })
    res.setHeader('Cache-Control', 'private, no-store')
    ok(res, { playbackId: id })
  }),
  completeIntro: catchAsync(async (req: Request, res: Response) => {
    const { studentId, schoolId, level } = await access(req)
    const progress = await row(studentId, schoolId, level)
    const id = req.body?.playbackId
    const elapsed = progress.introStartedAt ? Date.now() - progress.introStartedAt.getTime() : 0
    const introAcknowledged = level === 6
      ? req.body?.videoEnded === true &&
        typeof req.body?.videoTicket === 'string' &&
        verifyKGLevel6PlaybackTicket(req.body.videoTicket, {
          subjectId: studentId.toString(),
          schoolId: schoolId.toString(),
          role: 'STUDENT',
        })
      : req.body?.videoEnded === true
    if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id) || !progress.introTicketHash ||
        !safeSame(progress.introTicketHash, hash(id)) || elapsed < KG_STUDENT_INTRO_MINIMUM_MS[level] || elapsed > INTRO_VALID_MS ||
        !introAcknowledged) throw ApiError.conflict('Finish the introduction before the speaking practice')
    await KGContinuationProgress.updateOne({ studentId, schoolId, level, introTicketHash: progress.introTicketHash },
      { $set: { introCompletedAt: new Date() } })
    res.setHeader('Cache-Control', 'private, no-store')
    ok(res, { introSeen: true })
  }),
  narration: catchAsync(async (req: Request, res: Response) => {
    const { studentId, schoolId, level } = await access(req)
    ticket(req, await row(studentId, schoolId, level))
    const localized = level === 7 ? /^(.*)-(en-IN|hi-IN|mr-IN)$/.exec(req.params.id) : null
    const narrationId = localized ? localized[1] : req.params.id
    const language = localized ? localized[2] as Level7Locale : 'en-IN'
    const narration = getKGContinuationNarration(level, narrationId, language)
    if (!narration) throw ApiError.notFound('Unapproved narration')
    // Only checked-in, server-owned fixed narration may use the optional
    // content-addressed Azure/S3 cache. Feedback remains uncached and signed.
    if (process.env.TALKORA_KG_FIXED_NARRATION_CACHE === 'true') {
      const audio = await getKGAzureNarrationAudio({ level, id: req.params.id, text: narration })
      if (audio.audio.length < 256 || audio.audio.length > 8 * 1024 * 1024 ||
          !/^audio\/[a-z0-9.+-]+(?:\s*;.*)?$/i.test(audio.contentType)) {
        throw ApiError.provider('KG_CONTINUATION_AUDIO_INVALID')
      }
      res.setHeader('Content-Type', audio.contentType)
      res.setHeader('Content-Length', String(audio.audio.length))
      res.setHeader('Cache-Control', 'private, no-store')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('X-Voice-Provider', 'azure-' + audio.source)
      res.send(audio.audio)
      return
    }
    await voice(res, narration, undefined, undefined, level === 7 ? language : undefined)
  }),
  /** Only fully completed, authorized KG pilot levels have read-only revision.
   * No progress row upsert, intro ticket, STT, feedback receipt or award.
   */
  reviewNarration: catchAsync(async (req: Request, res: Response) => {
    const { studentId, schoolId, level } = await access(req)
    const completed = await KGContinuationProgress.exists({
      studentId, schoolId, level,
      currentIndex: continuationLesson(level).letters.length,
      completedAt: { $exists: true },
    })
    if (!completed) throw ApiError.forbidden('Finish this level before revising it')
    const localized = level === 7 ? /^(.*)-(en-IN|hi-IN|mr-IN)$/.exec(req.params.id) : null
    const narrationId = localized ? localized[1] : req.params.id
    const language = localized ? localized[2] as Level7Locale : 'en-IN'
    const narration = getKGContinuationNarration(level, narrationId, language)
    if (!narration) throw ApiError.notFound('Unknown reviewed narration')
    // Same provider policy as the regular narration, but never let a
    // replay trigger the grading/ACK endpoints or change the saved cursor.
    if (process.env.TALKORA_KG_FIXED_NARRATION_CACHE === 'true') {
      const audio = await getKGAzureNarrationAudio({ level, id: req.params.id, text: narration })
      if (audio.audio.length < 256 || audio.audio.length > 8 * 1024 * 1024 ||
          !/^audio\/[a-z0-9.+-]+(?:\s*;.*)?$/i.test(audio.contentType)) {
        throw ApiError.provider('KG_CONTINUATION_AUDIO_INVALID')
      }
      res.setHeader('Content-Type', audio.contentType)
      res.setHeader('Content-Length', String(audio.audio.length))
      res.setHeader('Cache-Control', 'private, no-store')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('X-Voice-Provider', 'azure-' + audio.source)
      res.send(audio.audio)
      return
    }
    await voice(res, narration, undefined, undefined, level === 7 ? language : undefined)
  }),
  reviewAttempt: catchAsync(async (req: Request, res: Response) => {
    const { studentId, schoolId, level } = await access(req)
    if (level !== 6) throw ApiError.notFound('Replays are not available for this level')
    const lesson = continuationLesson(level)
    const progress = await row(studentId, schoolId, level)
    const completed = progress.completedAt &&
      progress.currentIndex === continuationLesson(level).letters.length
    if (!completed) throw ApiError.forbidden('Finish this level before replaying it')
    const body = req.body as Record<string, unknown> | undefined
    if (!body || typeof body.letter !== 'string' || !lesson.letters.includes(body.letter as never)) {
      throw ApiError.badRequest('A valid Level 6 vowel is required')
    }
    const letter = body.letter
    const durationMs = Number(body.durationMs)
    if (!Number.isFinite(durationMs) || durationMs < 250 || durationMs > 12_000) {
      throw ApiError.badRequest('Invalid recording duration')
    }
    let verdict: IKGContinuationAttempt['outcome'] = 'unclear'
    if (body.noSpeech !== true) {
      const mimeType = typeof body.mimeType === 'string' ? body.mimeType : ''
      const audioBase64 = body.audioBase64
      if (!isSupportedVoiceAudioMimeType(mimeType) || typeof audioBase64 !== 'string' ||
          audioBase64.length < 128 || audioBase64.length > 11_000_000 ||
          !/^[A-Za-z0-9+/]+={0,2}$/.test(audioBase64) || audioBase64.length % 4 === 1) {
        throw ApiError.badRequest('Valid short microphone audio is required')
      }
      const stt = await KGSpeechService.transcribe({ mimeType, audioBase64, durationMs })
      if (!stt.available) throw ApiError.provider('Speech recognition temporarily unavailable')
      const confidence = 'confidence' in stt ? stt.confidence : undefined
      const uncertain = ('uncertain' in stt && stt.uncertain === true) ||
        (typeof confidence === 'number' && (!Number.isFinite(confidence) || confidence < 0.5))
      verdict = lesson.grade(String(stt.transcript || ''), letter, uncertain)
    }
    res.setHeader('Cache-Control', 'private, no-store')
    ok(res, {
      outcome: verdict,
      feedbackText: feedback(level, letter, verdict),
      replay: true,
    })
  }),
  attempt: catchAsync(async (req: Request, res: Response) => {
    const { studentId, schoolId, level } = await access(req)
    const progress = await row(studentId, schoolId, level)
    ticket(req, progress)
    const lesson = continuationLesson(level)
    const index = progress.currentIndex
    if (index >= lesson.letters.length) throw ApiError.conflict('This level is already completed')
    const timing = createTurnTimer()
    timing.note('level', level)
    timing.note('feedbackSource', 'guided')
    const expected = lesson.letters[index]
    const id = safeId(req.body?.submissionId)
    if (req.body?.letter !== expected) throw ApiError.conflict('Continue with Miss Julie’s current letter')
    const level7Stage = level === 7 ? req.body?.stage : undefined
    if (level === 7 && level7Stage !== 'first-letter' &&
        level7Stage !== 'second-letter' && level7Stage !== 'whole-word') {
      throw ApiError.badRequest('A valid Level 7 speaking stage is required')
    }
    const existing = await KGContinuationAttempt.findOne({ studentId, schoolId, level, submissionId: id })
    if (existing) {
      if (existing.index !== index || (level === 7 && existing.stage !== level7Stage)) {
        throw ApiError.conflict('Attempt belongs to a previous word stage')
      }
      return ok(res, { ...publicState(progress, existing), submissionId: id, outcome: existing.outcome,
        feedbackText: existing.feedbackText, duplicate: true })
    }
    if (level === 7 && level7Stage !== (progress.currentStage || 'first-letter')) {
      throw ApiError.conflict('Continue with the current word stage')
    }
    const requestedLanguage = req.body?.languageCode
    if (requestedLanguage !== undefined &&
        requestedLanguage !== 'en-IN' && requestedLanguage !== 'hi-IN' && requestedLanguage !== 'mr-IN') {
      throw ApiError.badRequest('Unsupported speech language')
    }
    if (await KGContinuationAttempt.exists({ studentId, schoolId, level, index,
      feedbackAcknowledgedAt: { $exists: false } })) throw ApiError.conflict('Listen to the last response first')
    const durationMs = Number(req.body?.durationMs)
    if (!Number.isFinite(durationMs) || durationMs < 250 || durationMs > 12_000) throw ApiError.badRequest('Invalid recording duration')
    let verdict: IKGContinuationAttempt['outcome'] = 'unclear'
    let transcript = ''
    let detectedLanguage: KGTeachingLocale | undefined
    if (req.body?.noSpeech !== true) {
      const mimeType = req.body?.mimeType
      const audioBase64 = req.body?.audioBase64
      if (!isSupportedVoiceAudioMimeType(mimeType) || typeof audioBase64 !== 'string' ||
          audioBase64.length < 128 || audioBase64.length > 11_000_000 ||
          !/^[A-Za-z0-9+/]+={0,2}$/.test(audioBase64) || audioBase64.length % 4 === 1) {
        throw ApiError.badRequest('Valid short microphone audio is required')
      }
      const stt = await timing.time('stt', () => KGSpeechService.transcribe({
        mimeType, audioBase64, durationMs,
        ...(requestedLanguage ? { languageCode: requestedLanguage } : {}),
      }))
      if (!stt.available) throw ApiError.provider('Speech recognition temporarily unavailable')
      const confidence = 'confidence' in stt ? stt.confidence : undefined
      const uncertain = ('uncertain' in stt && stt.uncertain === true) ||
        (typeof confidence === 'number' && (!Number.isFinite(confidence) || confidence < 0.5))
      transcript = String(stt.transcript || '').slice(0, 240)
      const locale = 'languageCode' in stt ? stt.languageCode : undefined
      if (locale === 'en-IN' || locale === 'hi-IN' || locale === 'mr-IN') detectedLanguage = locale
      if (level === 7 && level7Stage) {
        verdict = gradeLevel7StageTranscription(transcript, expected, level7Stage, uncertain)
      } else {
        verdict = lesson.grade(transcript, expected, uncertain)
      }
    }
    const recentLocales = await KGContinuationAttempt.find({ studentId, schoolId, level,
      createdAt: { $gte: progress.introStartedAt || new Date() },
    }).sort({ createdAt: -1 }).limit(2).select('feedbackLanguageCode').lean()
    const languageCode = requestedLanguage as KGTeachingLocale | undefined
    const coachingLanguage = level === 7
      ? languageCode || detectedLanguage || stableKGTeachingLanguage(undefined,
        recentLocales.map((attempt) => attempt.feedbackLanguageCode))
      : stableKGTeachingLanguage(detectedLanguage, recentLocales.map((attempt) => attempt.feedbackLanguageCode))
    const teaching = level === 7
      ? {
          source: 'guided' as const,
          feedbackText: level7Feedback(expected, level7Stage as 'first-letter' | 'second-letter' | 'whole-word',
            verdict, coachingLanguage),
          languageCode: coachingLanguage,
        }
      : await composeKGTeachingTurn({ level, letter: expected,
          transcript, outcome: verdict, detectedLanguage: coachingLanguage, noSpeech: req.body?.noSpeech === true,
          uncertain: verdict === 'unclear', existingFeedbackText: feedback(level, expected, verdict) })
    timing.note('feedbackSource', teaching.source)
    let saved: IKGContinuationAttempt
    try {
      saved = await timing.time('save', () => KGContinuationAttempt.create({
        studentId, schoolId, level, index, submissionId: id, letter: expected,
        ...(level === 7 && level7Stage ? { stage: level7Stage } : {}),
        outcome: verdict, feedbackText: teaching.feedbackText, feedbackLanguageCode: teaching.languageCode,
      }))
    } catch (err) {
      if ((err as { code?: number }).code !== 11000) throw err
      const duplicate = await KGContinuationAttempt.findOne({ studentId, schoolId, level, submissionId: id })
      if (!duplicate || duplicate.index !== index) throw ApiError.conflict('Another answer is being processed')
      saved = duplicate
    }
    res.setHeader('Cache-Control', 'private, no-store')
    const updated = await state(progress)
    const measured = timing.finish()
    res.setHeader('Server-Timing', serverTimingHeader(measured.steps))
    logTurnTiming(logger, 'attempt', measured,
      { submissionId: id, outcome: saved.outcome, mode: 'speak' },
      { enabled: process.env.KG_TURN_TIMING_LOG !== 'false', slowMs: parseSlowTurnMs(process.env.KG_SLOW_TURN_MS) })
    ok(res, { outcome: saved.outcome, submissionId: id, feedbackText: saved.feedbackText,
      state: updated, ...(level === 7 ? { languageCode: teaching.languageCode } : {}) })
  }),
  feedbackAudio: catchAsync(async (req: Request, res: Response) => {
    const { studentId, schoolId, level } = await access(req)
    const progress = await row(studentId, schoolId, level)
    const ticketHash = ticket(req, progress)
    const id = safeId(req.params.submissionId)
    const saved = await KGContinuationAttempt.findOne({ studentId, schoolId, level, submissionId: id })
    if (!saved || saved.index !== progress.currentIndex) throw ApiError.notFound('Current feedback not found')
    const receipt = issueKGFeedbackReceipt({ studentId: studentId.toString(), schoolId: schoolId.toString(),
      submissionId: level + ':' + id, introTicketHash: ticketHash, feedbackText: saved.feedbackText })
    const audioTiming = createTurnTimer()
    audioTiming.note('level', level)
    await voice(res, saved.feedbackText, receipt, audioTiming, saved.feedbackLanguageCode)
    logTurnTiming(logger, 'audio', audioTiming.finish(),
      { submissionId: id, outcome: saved.outcome, mode: 'speak' },
      { enabled: process.env.KG_TURN_TIMING_LOG !== 'false', slowMs: parseSlowTurnMs(process.env.KG_SLOW_TURN_MS) })
  }),
  acknowledge: catchAsync(async (req: Request, res: Response) => {
    const { studentId, schoolId, level } = await access(req)
    const progress = await row(studentId, schoolId, level)
    const ticketHash = ticket(req, progress)
    const id = safeId(req.params.submissionId)
    const saved = await KGContinuationAttempt.findOne({ studentId, schoolId, level, submissionId: id })
    if (!saved || saved.index !== progress.currentIndex) throw ApiError.notFound('Current feedback not found')
    if (!verifyKGFeedbackReceipt(req.body?.feedbackReceipt, {
      studentId: studentId.toString(), schoolId: schoolId.toString(),
      submissionId: level + ':' + id, introTicketHash: ticketHash, feedbackText: saved.feedbackText,
    })) throw ApiError.conflict('Listen to Miss Julie before moving forward')
    await KGContinuationAttempt.updateOne({ studentId, schoolId, level, submissionId: id,
      feedbackAcknowledgedAt: { $exists: false } }, { $set: { feedbackAcknowledgedAt: new Date() } })
    // Crash recovery: an ACK may persist before the cursor update. Replaying
    // that signed ACK may finish its exact stage once, but CAS prevents
    // additional credit after the stage or word has advanced.
    if (saved.outcome === 'correct') {
      if (level === 7) {
        const stage = saved.stage || 'whole-word'
        if (progress.currentStage === stage) {
          if (stage === 'whole-word') {
            const final = saved.index + 1 === continuationLesson(level).letters.length
            await KGContinuationProgress.updateOne(
              { studentId, schoolId, level, currentIndex: saved.index, currentStage: stage },
              {
                $inc: { currentIndex: 1 },
                $set: { currentStage: 'first-letter', ...(final ? { completedAt: new Date() } : {}) },
              },
            )
          } else {
            const nextStage = stage === 'first-letter' ? 'second-letter' : 'whole-word'
            await KGContinuationProgress.updateOne(
              { studentId, schoolId, level, currentIndex: saved.index, currentStage: stage },
              { $set: { currentStage: nextStage } },
            )
          }
        }
      } else {
        const final = saved.index + 1 === continuationLesson(level).letters.length
        await KGContinuationProgress.updateOne({ studentId, schoolId, level, currentIndex: saved.index },
          { $inc: { currentIndex: 1 }, ...(final ? { $set: { completedAt: new Date() } } : {}) })
      }
    }
    const fresh = await row(studentId, schoolId, level)
    res.setHeader('Cache-Control', 'private, no-store')
    const completed = fresh.completedAt && fresh.currentIndex === continuationLesson(level).letters.length
    const reward = completed ? await KGRewardsService.awardCompletedLevelBestEffort(studentId, schoolId, level) : null
    ok(res, { ...await state(fresh), ...(reward ? { reward } : {}) })
  }),
}
