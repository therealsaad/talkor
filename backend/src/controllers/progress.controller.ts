import { Request, Response } from 'express'
import { catchAsync } from '../utils/catchAsync'
import { ok } from '../utils/ApiResponse'
import { ProgressService } from '../services/progress.service'
import { AdaptiveFeedbackService } from '../services/adaptive-feedback.service'
import { ApiError } from '../utils/ApiError'
import { Activity } from '../models/Activity'
import { canCompleteLocalActivity } from '../services/localActivity'
import { HomePractice, homePracticeUnitKey } from '../models/HomePractice'
import { Student } from '../models/Student'
import type { VoiceUploadRequest } from '../middleware/voice-upload'
import { CurriculumAccessService } from '../services/curriculum-access.service'
import { Level } from '../models/Level'
import { Lesson } from '../models/Lesson'
import { VoiceSession } from '../models/VoiceSession'
import { ActivityAttempt } from '../models/ActivityAttempt'

async function class2HomePracticeAccess(studentId: string, requireComplete = false) {
  const context = await CurriculumAccessService.context(studentId)
  if (context.student.grade !== 2) throw ApiError.forbidden('This assignment belongs to Class 2')
  const level = await Level.findOne({ classId: context.curriculumClass._id, number: 1 }).select('_id').lean()
  const lesson = level && await Lesson.findOne({ levelId: level._id, 'settings.experienceId': 'g02-l01' }).select('_id').lean()
  if (!lesson) throw ApiError.forbidden('This homework is not assigned')
  await CurriculumAccessService.assertLesson(studentId, String(lesson._id))
  if (requireComplete) {
    const activities = await Activity.find({ lessonId: lesson._id, core: { $ne: false }, required: { $ne: false } }).select('_id').lean()
    const done = context.isClass2DraftAcceptance
      ? await VoiceSession.distinct('activityId', { studentId, lessonId: lesson._id, status: 'completed',
        'metadata.class2DraftAcceptance': true, 'aiResponse.activityComplete': true })
      : await ActivityAttempt.distinct('activityId', { studentId, activityId: { $in: activities.map(a => a._id) }, correct: true })
    const completed = new Set(done.map(String))
    if (activities.length !== 12 || activities.some(a => !completed.has(String(a._id)))) throw ApiError.conflict('Finish all twelve learning activities before submitting homework')
  }
  return { practiceOnly: context.isClass2DraftAcceptance }
}

async function resolveHomePracticeKey(studentId: string, rawUnit: unknown) {
  const unitKey = homePracticeUnitKey(rawUnit)
  if (!unitKey) throw ApiError.badRequest('Unknown home-practice assignment')
  if (unitKey === 'CLASS1_L01_FIRST_DAY') {
    const student = await Student.findById(studentId).select('grade status').lean()
    if (student?.grade !== 1 || student.status !== 'active') throw ApiError.forbidden('This home-practice assignment is for active Class 1 students')
  }
  if (unitKey === 'CLASS2_L01_HOLIDAYS') await class2HomePracticeAccess(studentId)
  return unitKey
}

export const ProgressController = {
  recommendation: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || req.auth.role !== 'STUDENT') throw ApiError.forbidden()
    res.setHeader('Cache-Control', 'private, no-store')
    ok(res, await AdaptiveFeedbackService.forStudent(req.auth.id, req.auth.schoolId))
  }),
  getClass1Volumes: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || req.auth.role !== 'STUDENT') throw ApiError.forbidden()
    res.setHeader('Cache-Control', 'private, no-store')
    ok(res, await ProgressService.getClass1Volumes(req.auth.id, req.auth.schoolId))
  }),
  getClass1Volume: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || req.auth.role !== 'STUDENT') throw ApiError.forbidden()
    res.setHeader('Cache-Control', 'private, no-store')
    ok(res, await ProgressService.getClass1Volume(req.auth.id, req.auth.schoolId, req.params.volumeId))
  }),
  completeClass1VolumeVideo: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || req.auth.role !== 'STUDENT') throw ApiError.forbidden()
    res.setHeader('Cache-Control', 'private, no-store')
    ok(res, await ProgressService.completeClass1VolumeVideo(req.auth.id, req.auth.schoolId, req.params.volumeId, {
      playbackId: req.body.playbackId,
      watchedSeconds: req.body.watchedSeconds,
      durationSeconds: req.body.durationSeconds,
      checkpoints: req.body.checkpoints,
    }))
  }),
  submitClass1VolumeAttempt: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || req.auth.role !== 'STUDENT') throw ApiError.forbidden()
    const { answer, startedAt, hintsUsed, idempotencyKey } = req.body
    res.setHeader('Cache-Control', 'private, no-store')
    ok(res, await ProgressService.submitClass1VolumeAttempt({
      studentId: req.auth.id,
      schoolId: req.auth.schoolId,
      volumeId: req.params.volumeId,
      activityId: req.params.activityId,
      answer: typeof answer === 'string' ? answer : JSON.stringify(answer),
      startedAt: new Date(startedAt),
      hintsUsed,
      idempotencyKey,
    }))
  }),
  getHomePractice: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || req.auth.role !== 'STUDENT') throw ApiError.forbidden()
    const unitKey = await resolveHomePracticeKey(req.auth.id, req.params.unitKey)
    const submission = await HomePractice.findOne({ studentId: req.auth.id, unitKey }).select('unitKey reflection submittedAt audioSizeBytes practiceOnly').lean()
    ok(res, submission ? { unitKey: submission.unitKey, reflection: submission.reflection, submittedAt: submission.submittedAt, hasAudio: Boolean(submission.audioSizeBytes), practiceOnly: submission.practiceOnly } : null)
  }),
  getHomePracticeAudio: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || req.auth.role !== 'STUDENT') throw ApiError.forbidden()
    const unitKey = await resolveHomePracticeKey(req.auth.id, req.params.unitKey)
    const submission = await HomePractice.findOne({ studentId: req.auth.id, unitKey }).select('audioData audioContentType')
    if (!submission?.audioData) throw ApiError.notFound('Home practice recording not found')
    res.setHeader('Content-Type', submission.audioContentType || 'application/octet-stream')
    res.setHeader('Content-Length', submission.audioData.length)
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.send(submission.audioData)
  }),
  saveHomePractice: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || req.auth.role !== 'STUDENT') throw ApiError.forbidden()
    const unitKey = await resolveHomePracticeKey(req.auth.id, req.params.unitKey)
    const upload = req as VoiceUploadRequest
    const class2Access = unitKey === 'CLASS2_L01_HOLIDAYS' ? await class2HomePracticeAccess(req.auth.id, true) : undefined
    const file = upload.voiceFile
    let audioContentType: string | undefined
    if (file) {
      if (!file.size) throw ApiError.badRequest('Audio file is empty')
      audioContentType = file.mimetype.split(';', 1)[0].trim().toLowerCase()
      if (!/^audio\/(webm|ogg|wav|x-wav|mp4|mpeg|x-m4a|aac)$/i.test(audioContentType)) {
        throw ApiError.badRequest('Unsupported audio type')
      }
    }
    const filter = { studentId: req.auth.id, unitKey }
    if (!file && !class2Access?.practiceOnly) {
      const existing = await HomePractice.findOne(filter).select('audioSizeBytes').lean()
      if (!existing?.audioSizeBytes) throw ApiError.badRequest('An audio recording is required')
    }
    const fields = {
      ...(class2Access ? { practiceOnly: class2Access.practiceOnly } : {}),
      reflection: req.body.reflection,
      submittedAt: new Date(),
      ...(file ? { audioData: file.buffer, audioContentType, audioSizeBytes: file.size } : {}),
    }
    const submission = await HomePractice.findOneAndUpdate(
      filter,
      { $set: fields },
      { upsert: true, new: true, runValidators: true },
    ).lean()
    ok(res, { unitKey: submission!.unitKey, reflection: submission!.reflection, submittedAt: submission!.submittedAt, hasAudio: Boolean(submission!.audioSizeBytes), practiceOnly: submission!.practiceOnly })
  }),
  completeLocalActivity: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || req.auth.role !== 'STUDENT') throw ApiError.forbidden()
    const activity = await Activity.findById(req.params.activityId).select('type stage content')
    if (!activity) throw ApiError.notFound('Activity not found')
    const itemCount = activity.type === 'LIKE_DISLIKE'
      ? (Array.isArray(activity.content?.visualPrompts) && activity.content.visualPrompts.length ? activity.content.visualPrompts.length : 6)
      : (Array.isArray(activity.content?.dialogueTurns) ? activity.content.dialogueTurns.length : 0)
    if ((activity.type === 'PICTURE_CHOICE' && activity.stage !== 'REWARD') ||
        !canCompleteLocalActivity(activity.type, req.body.answer, itemCount, Array.isArray(activity.content?.skills) ? activity.content.skills.filter((skill): skill is string => typeof skill === 'string') : [])) {
      throw ApiError.badRequest('This activity has not been completed')
    }
    const result = await ProgressService.submitAttempt({
      studentId: req.auth.id,
      activityId: req.params.activityId,
      answer: req.body.answer,
      startedAt: new Date(),
      hintsUsed: 0,
      idempotencyKey: `local:${req.auth.id}:${req.params.activityId}`,
      evaluation: { score: 100, feedback: 'Activity completed.' },
    })
    ok(res, result)
  }),
  submitAttempt: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || req.auth.role !== 'STUDENT') throw ApiError.forbidden('Only students submit attempts')
    const { answer, startedAt, hintsUsed, idempotencyKey } = req.body
    const result = await ProgressService.submitAttempt({
      studentId: req.auth.id, // identity derived from the token, never from the request body
      activityId: req.params.activityId,
      answer,
      startedAt: new Date(startedAt),
      hintsUsed,
      idempotencyKey,
    })
    ok(res, result)
  }),

  getForClass: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || req.auth.role !== 'STUDENT') throw ApiError.forbidden()
    const progress = await ProgressService.getForStudent(req.auth.id, req.params.classId)
    ok(res, progress)
  }),
}
