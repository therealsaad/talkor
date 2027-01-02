import { Router } from 'express'
import { issueRealtimeSttTicket } from '../services/realtime-stt.service'
import { catchAsync } from '../utils/catchAsync'
import { ApiError } from '../utils/ApiError'
import { ok } from '../utils/ApiResponse'
import { Class1IntroController } from '../controllers/class1-intro.controller'
import { startClass1IntroSchema, completeClass1IntroSchema } from '../schemas/voice.schema'
import { VoiceController } from '../controllers/voice.controller'
import { authenticate, requireRole } from '../middleware/auth'
import { validate } from '../middleware/validate'
import { voiceLimiter, voiceMediaLimiter } from '../middleware/rateLimit'
import { parseVoiceUpload } from '../middleware/voice-upload'
import {
  grade3StaffPreviewSynthesizeSchema,
  grade3StaffPreviewTranscribeSchema,
  startVoiceSessionSchema,
  submitVoiceTranscriptSchema,
  synthesizeVoiceSchema,
  transcribeVoiceSchema,
} from '../schemas/voice.schema'

const router = Router()

router.use(authenticate, voiceLimiter)
router.post('/first-day/intro/start', requireRole('STUDENT'), validate(startClass1IntroSchema), Class1IntroController.start)
router.post('/first-day/intro/complete', requireRole('STUDENT'), validate(completeClass1IntroSchema), Class1IntroController.complete)
router.post('/sessions', requireRole('STUDENT'), validate(startVoiceSessionSchema), VoiceController.start)
router.post('/sessions/:sessionId/realtime-ticket', voiceMediaLimiter, requireRole('STUDENT'), catchAsync(async (req, res) => {
  if (!req.auth || req.auth.role !== 'STUDENT') throw ApiError.forbidden()
  res.setHeader('Cache-Control', 'no-store')
  ok(res, await issueRealtimeSttTicket(req.auth.id, req.params.sessionId, (req.get('Authorization') || '').slice(7), req.get('X-Talkora-Latency-Id')))
}))
router.post('/sessions/:sessionId/transcript', requireRole('STUDENT'), validate(submitVoiceTranscriptSchema), VoiceController.submitTranscript)
router.post('/sessions/:sessionId/cancel', requireRole('STUDENT'), VoiceController.cancel)
router.get('/activities/:activityId/pending-teacher-audio', requireRole('STUDENT'), VoiceController.pendingTeacherAudio)
router.post('/sessions/:sessionId/teacher-audio-played', requireRole('STUDENT'), VoiceController.teacherAudioPlayed)
router.post('/synthesize', voiceMediaLimiter, requireRole('STUDENT'), validate(synthesizeVoiceSchema), VoiceController.synthesize)
router.post('/transcribe', voiceMediaLimiter, requireRole('STUDENT'), parseVoiceUpload, validate(transcribeVoiceSchema), VoiceController.transcribe)
router.post('/staff-preview/synthesize', voiceMediaLimiter, requireRole('TEACHER', 'SCHOOL_ADMIN'), validate(grade3StaffPreviewSynthesizeSchema), VoiceController.grade3StaffPreviewSynthesize)
router.post('/staff-preview/transcribe', voiceMediaLimiter, requireRole('TEACHER', 'SCHOOL_ADMIN'), parseVoiceUpload, validate(grade3StaffPreviewTranscribeSchema), VoiceController.grade3StaffPreviewTranscribe)
router.post('/warmup', requireRole('STUDENT'), VoiceController.warmup)

export default router
