import type { Request, Response } from 'express'
import { AzureVoiceProvider } from '../providers/voice/AzureVoiceProvider'
import { getKGAzureNarrationAudio } from '../services/kg-azure-narration.service'
import { KGSpeechService } from '../services/kg-speech.service'
import { hasExpectedAudioHeader } from '../services/voice-audio-format'
import { isSupportedVoiceAudioMimeType } from '../schemas/voice.schema'
import { ApiError } from '../utils/ApiError'
import { ok } from '../utils/ApiResponse'
import { catchAsync } from '../utils/catchAsync'
import {
  gradeLevel6Transcription,
  LEVEL6_LETTERS,
  LEVEL6_NARRATION,
  type Level6Letter,
  type Level6NarrationId,
} from '../kg/level6-content'
import {
  isKGLevel6VideoAvailable,
  issueKGLevel6PlaybackTicket,
  openKGLevel6Video,
  verifyKGLevel6PreviewTicket,
} from '../services/kg-level6-video.service'

const MAX_AUDIO_BASE64_LENGTH = 11_000_000

function validLetter(value: unknown): value is Level6Letter {
  return typeof value === 'string' && LEVEL6_LETTERS.includes(value as Level6Letter)
}

export const KGLevel6PreviewController = {
  videoPlayback: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || (req.auth.role !== 'TEACHER' && req.auth.role !== 'SCHOOL_ADMIN')) {
      throw ApiError.forbidden('Staff preview required')
    }
    if (!await isKGLevel6VideoAvailable()) {
      throw ApiError.serviceUnavailable('The local Level 6 introduction video is unavailable')
    }
    const ticket = issueKGLevel6PlaybackTicket({
      subjectId: req.auth.id,
      schoolId: req.auth.schoolId,
      role: req.auth.role,
      level: 6,
    })
    res.setHeader('Cache-Control', 'private, no-store')
    ok(res, {
      url: `/api/kg-level6-preview/video/stream/${encodeURIComponent(ticket)}`,
      contentType: 'video/mp4',
      expiresInSeconds: 300,
    })
  }),

  videoStream: catchAsync(async (req: Request, res: Response) => {
    if (!verifyKGLevel6PreviewTicket(req.params.ticket)) {
      throw ApiError.forbidden('Invalid or expired Level 6 preview video ticket')
    }
    const streamResult = await openKGLevel6Video(req.get('Range'))
    res.status(streamResult.statusCode)
    for (const [name, value] of Object.entries(streamResult.headers)) res.setHeader(name, value)
    if (!streamResult.stream) {
      res.end()
      return
    }
    streamResult.stream.on('error', () => {
      if (!res.headersSent) res.status(500).end()
      else res.destroy()
    })
    streamResult.stream.pipe(res)
  }),

  narration: catchAsync(async (req: Request, res: Response) => {
    const narrationId = req.params.id as Level6NarrationId
    if (!Object.prototype.hasOwnProperty.call(LEVEL6_NARRATION, narrationId)) {
      throw ApiError.notFound('Level 6 narration not found')
    }

    const cacheEnabled = process.env.TALKORA_KG_FIXED_NARRATION_CACHE === 'true'
    const narration = cacheEnabled
      ? await getKGAzureNarrationAudio({ level: 6, id: narrationId, text: LEVEL6_NARRATION[narrationId] })
      : await new AzureVoiceProvider().synthesizeUncached(LEVEL6_NARRATION[narrationId])
    const { audio, contentType } = narration
    if (cacheEnabled && (audio.length > 2 * 1024 * 1024 || !hasExpectedAudioHeader(audio, contentType))) {
      throw ApiError.provider('KG_STATIC_TTS_INVALID')
    }
    res.setHeader('Content-Type', contentType)
    res.setHeader('Content-Length', String(audio.length))
    if ('source' in narration && typeof narration.source === 'string') res.setHeader('X-Talkora-Cache', narration.source.toUpperCase())
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.send(audio)
  }),

  attempt: catchAsync(async (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown> | undefined
    if (!body || !validLetter(body.letter)) throw ApiError.badRequest('A valid Level 6 vowel is required')

    const durationMs = Number(body.durationMs)
    if (!Number.isInteger(durationMs) || durationMs < 250 || durationMs > 12_000) {
      throw ApiError.badRequest('Recording duration must be 0.25–12 seconds')
    }

    if (body.noSpeech === true) return ok(res, { outcome: 'unclear' as const })

    const mimeType = typeof body.mimeType === 'string' ? body.mimeType : ''
    const audioBase64 = body.audioBase64
    if (!isSupportedVoiceAudioMimeType(mimeType) || typeof audioBase64 !== 'string' ||
        audioBase64.length < 128 || audioBase64.length > MAX_AUDIO_BASE64_LENGTH ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(audioBase64)) {
      throw ApiError.badRequest('A valid short microphone recording is required')
    }

    const stt = await KGSpeechService.transcribe({ audioBase64, mimeType, durationMs })
    if (!stt.available) throw ApiError.provider('Speech recognition is temporarily unavailable')

    const confidence = 'confidence' in stt ? stt.confidence : undefined
    const uncertain = ('uncertain' in stt && stt.uncertain === true) ||
      (typeof confidence === 'number' && (!Number.isFinite(confidence) || confidence < 0.5))
    return ok(res, {
      outcome: gradeLevel6Transcription(String(stt.transcript || ''), body.letter, uncertain),
    })
  }),
}
