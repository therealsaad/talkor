import { Request, Response } from 'express'
import { createHash } from 'node:crypto'
import { catchAsync } from '../utils/catchAsync'
import { ok } from '../utils/ApiResponse'
import { VoiceService } from '../services/voice.service'
import { prewarmAzureSpeech } from '../providers/voice/azure-speech-pool'
import { LearningEvent } from '../models/LearningEvent'
import { ApiError } from '../utils/ApiError'
import { VoiceWarmupService } from '../services/voice-warmup.service'
import type { VoiceUploadRequest } from '../middleware/voice-upload'
import { isSupportedVoiceAudioMimeType } from '../schemas/voice.schema'
import { hasExpectedAudioHeader } from '../services/voice-audio-format'
import { writeVoiceResponseStream } from '../services/voice-response-stream'
import { withVoiceTiming } from '../services/voice-latency-context'

export const VoiceController = {
  start: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || req.auth.role !== 'STUDENT') throw ApiError.forbidden()
    const session = await VoiceService.startSession(req.auth.id, req.body, req.get('X-Talkora-Universal-Voice') === '1')
    prewarmAzureSpeech()
    await LearningEvent.create({ studentId: req.auth.id, type: 'voice_session_started', lessonId: req.body.lessonId, activityId: req.body.activityId })
    ok(res, session, 201)
  }),

  submitTranscript: catchAsync(async (req: Request, res: Response) => withVoiceTiming(req.get('X-Talkora-Latency-Id'), 'teachingRequest', async () => {
    if (!req.auth || req.auth.role !== 'STUDENT') throw ApiError.forbidden()
    const session = await VoiceService.submitTranscript(req.auth.id, req.params.sessionId, req.body)
    await LearningEvent.create({ studentId: req.auth.id, type: 'voice_session_completed', metadata: { sessionId: session._id } })
    // Only the opted-in classroom asks to start live audio early. No provider
    // request is made for an unvalidated, unauthorized or deterministic turn.
    if (req.get('X-Talkora-Validated-Audio') === '1' && !res.destroyed) {
      const visit = { schoolId: req.auth.schoolId,
        authVisitHash: createHash('sha256').update(req.get('Authorization') || '').digest('hex') }
      const ready = await VoiceService.prepareValidatedTeacherAudio(req.auth.id, session, visit, req.get('X-Talkora-Progressive-Support') === '1').catch(() => false)
      if (ready) {
        res.setHeader('Cache-Control', 'no-store')
        ok(res, { ...session.toObject(), validatedAudioSessionId: String(session._id) })
        return
      }
    }
    ok(res, session)
  })),

  pendingTeacherAudio: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || req.auth.role !== 'STUDENT') throw ApiError.forbidden()
    ok(res, await VoiceService.pendingTeacherAudio(req.auth.id, req.params.activityId))
  }),

  teacherAudioPlayed: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || req.auth.role !== 'STUDENT') throw ApiError.forbidden()
    ok(res, await VoiceService.acknowledgeTeacherAudio(req.auth.id, req.params.sessionId, req.body?.feedbackReceipt, {
      schoolId: req.auth.schoolId, authVisitHash: createHash('sha256').update(req.get('Authorization') || '').digest('hex'),
    }))
  }),

  cancel: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || req.auth.role !== 'STUDENT') throw ApiError.forbidden()
    ok(res, await VoiceService.cancelSession(req.auth.id, req.params.sessionId))
  }),

  synthesize: catchAsync(async (req: Request, res: Response) => withVoiceTiming(req.get('X-Talkora-Latency-Id'), 'audioRequest', async () => {
    if (!req.auth || req.auth.role !== 'STUDENT') throw ApiError.forbidden()
    const { text, purpose, language, activityId, teacherSessionId } = req.body
    const abort = new AbortController()
    const onClose = () => { if (!res.writableEnded) abort.abort() }
    res.once('close', onClose)
    if (res.destroyed) abort.abort()
    try {
      const stream = await VoiceService.streamSynthesize(text, { studentId: req.auth.id, purpose, language, activityId,
        ...(req.get('X-Talkora-Progressive-Support') === '1' ? { progressiveSupport: true } : {}),
        ...((process.env.TALKORA_AZURE_AUDIO_STREAM_ENABLED === 'true' || process.env.TALKORA_VALIDATED_AZURE_HANDOFF_ENABLED === 'true' || process.env.TALKORA_VOICE_CAPACITY_ENABLED === 'true') ? { signal: abort.signal } : {}),
      ...(teacherSessionId ? { teacherSessionId, schoolId: req.auth.schoolId,
        authVisitHash: createHash('sha256').update(req.get('Authorization') || '').digest('hex') } : {}),
    })
      if (res.destroyed || abort.signal.aborted) {
        await stream?.body.cancel().catch(() => undefined)
        return
      }
      if (stream) {
      res.status(200)
      res.setHeader('Content-Type', stream.contentType)
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('X-Voice-Provider', stream.provider)
      for (const [header, value] of Object.entries(stream.metadata || {})) res.setHeader(header, value)
      // Do not cancel on req.close: Node emits that when a POST request body
      // finishes, even though the response has not yet reached the browser.
      await writeVoiceResponseStream(res, stream)
      return
    }
      ok(res, await VoiceService.synthesize(text, { purpose }))
    } catch (error) {
      if (res.destroyed || abort.signal.aborted) return
      // A midstream provider failure must terminate the audio response, not
      // append JSON or signal successful end-of-playback on partial audio.
      if (res.headersSent) { res.destroy(); return }
      throw error
    } finally {
      res.off('close', onClose)
    }
  }, () => res.writableEnded && res.statusCode < 400)),

  grade3StaffPreviewSynthesize: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || !['TEACHER', 'SCHOOL_ADMIN'].includes(req.auth.role) ||
        !['g03-l01', 'g03-l02'].includes(req.body?.experienceId)) throw ApiError.forbidden()
    const result = await VoiceService.synthesize(req.body.text, { purpose: 'CONVERSATION' })
    if (!result.available || !result.audioBase64 || result.provider !== 'azure-neerja') {
      throw ApiError.provider('The configured Talkora English teacher voice is unavailable')
    }

    const audio = Buffer.from(result.audioBase64, 'base64')
    const contentType = result.contentType || 'audio/mpeg'
    if (!audio.length || !hasExpectedAudioHeader(audio, contentType)) {
      throw ApiError.provider('The configured Talkora English teacher voice returned invalid audio')
    }
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Type', contentType)
    res.setHeader('X-Voice-Provider', result.provider)
    res.send(audio)
  }),

  grade3StaffPreviewTranscribe: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || !['TEACHER', 'SCHOOL_ADMIN'].includes(req.auth.role) ||
        !['g03-l01', 'g03-l02'].includes(req.body?.experienceId) || req.body?.sessionId) throw ApiError.forbidden()
    const upload = req as VoiceUploadRequest
    const file = upload.voiceFile
    const durationMs = Number(upload.voiceFields?.durationMs)
    if (!file?.size || file.size > 4 * 1024 * 1024 ||
        !isSupportedVoiceAudioMimeType(file.mimetype) ||
        !Number.isFinite(durationMs) || durationMs < 250 || durationMs > 12_000) {
      throw ApiError.badRequest('Invalid Grade 3 staff preview recording')
    }

    const result = await VoiceService.transcribeAudio({
      audioBase64: file.buffer.toString('base64'),
      mimeType: file.mimetype,
      durationMs,
      mode: 'fast',
    })
    if (!result.available) {
      throw ApiError.provider('Talkora speech recognition did not return a transcript')
    }
    if (!result.transcript?.trim()) throw ApiError.badRequest('No speech was detected. Please try again.')
    res.setHeader('Cache-Control', 'no-store')
    ok(res, result)
  }),

  transcribe: catchAsync(async (req: Request, res: Response) => withVoiceTiming(req.get('X-Talkora-Latency-Id'), 'sttRequest', async () => {
    if (!req.auth || req.auth.role !== 'STUDENT') throw ApiError.forbidden()

    const upload = req as VoiceUploadRequest
    if (upload.voiceFile) {
      const file = upload.voiceFile
      if (!file.size) throw ApiError.badRequest('Audio file is empty')
      if (!isSupportedVoiceAudioMimeType(file.mimetype)) {
        throw ApiError.badRequest('Unsupported audio type')
      }
      const durationMs = Number(upload.voiceFields?.durationMs)
      if (Number.isFinite(durationMs) && (durationMs < 250 || durationMs > 12_000)) {
        throw ApiError.badRequest('Audio duration must be between 250ms and 12 seconds')
      }
      const modeRaw = String(upload.voiceFields?.mode || '').trim().toLowerCase()
      const mode = modeRaw === 'accurate' || modeRaw === 'fast' ? modeRaw : undefined
      const sectionRaw=upload.voiceFields?.sectionIndex
      if(sectionRaw!==undefined&&!/^[0-4]$/.test(String(sectionRaw)))throw ApiError.badRequest('Invalid Class 1 finale section')
      ok(res, await VoiceService.transcribeAudio({
        audioBase64: file.buffer.toString('base64'),
        mimeType: file.mimetype,
        durationMs: Number.isFinite(durationMs) ? durationMs : undefined,
        mode,
        sessionId: upload.voiceFields?.sessionId,
        ...(sectionRaw!==undefined?{sectionIndex:Number(sectionRaw)}:{})
      }, req.auth.id))
      return
    }

    if (!req.body?.audioBase64) throw ApiError.badRequest('Audio file is required')
    ok(res, await VoiceService.transcribeAudio(req.body, req.auth.id))
  })),

  warmup: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || req.auth.role !== 'STUDENT') throw ApiError.forbidden()
    VoiceWarmupService.schedule(req.auth.id)
    ok(res, { scheduled: true })
  }),
}
