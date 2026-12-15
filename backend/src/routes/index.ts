import { Router } from 'express'
import authRoutes from './auth.routes'
import schoolRoutes from './school.routes'
import teacherRoutes from './teacher.routes'
import studentRoutes from './student.routes'
import curriculumRoutes from './curriculum.routes'
import progressRoutes from './progress.routes'
import achievementRoutes from './achievement.routes'
import mistakeRoutes from './mistake.routes'
import memoryRoutes from './memory.routes'
import aiRoutes from './ai.routes'
import voiceRoutes from './voice.routes'
import spokenV2StaffVoiceRoutes from './spoken-v2-staff-voice.routes'
import spokenV2StudentRoutes from './spoken-v2-student.routes'
import analyticsRoutes from './analytics.routes'
import dailyChallengeRoutes from './dailyChallenge.routes'
import educatorAIRoutes from './educator-ai.routes'
import kgAlphabetRoutes from './kg-alphabet.routes'
import kgLevel2PreviewRoutes from './kg-level2-preview.routes'
import kgLevel2StudentRoutes from './kg-level2-student.routes'
import kgContinuationRoutes from './kg-continuation.routes'
import kgLevel3PreviewRoutes from './kg-level3-preview.routes'
import kgLevel4PreviewRoutes from './kg-level4-preview.routes'
import kgLevel5PreviewRoutes from './kg-level5-preview.routes'
import kgLevel6PreviewRoutes from './kg-level6-preview.routes'
import kgRewardsRoutes from './kg-rewards.routes'
import levelMapRoutes from './level-map.routes'
import kgTeacherRoutes from './kg-teacher.routes'
import teacherPortalRoutes from './teacher-portal.routes'
import schoolEvaluationRoutes from './school-evaluation.routes'
import schoolLearningIntelligenceRoutes from './school-learning-intelligence.routes'
import schoolLearningPlanMonitoringRoutes from './school-learning-plan-monitoring.routes'
import schoolAnnouncementsRoutes from './school-announcements.routes'
import teacherAnnouncementsRoutes from './teacher-announcements.routes'
import teacherEvaluationRoutes from './teacher-evaluation.routes'
import personalizedLearningPlanRoutes from './personalized-learning-plan.routes'
import lessonVideoRoutes from './lesson-video.routes'
import { KGLevel6PreviewController } from '../controllers/kg-level6-preview.controller'
import { KGContinuationController } from '../controllers/kg-continuation.controller'

const router = Router()

router.get('/kg-level6-preview/video/stream/:ticket', KGLevel6PreviewController.videoStream)
router.get('/kg-continuation/:level/video/stream/:ticket', KGContinuationController.videoStream)

router.get('/health', (_req, res) => res.json({ success: true, data: { status: 'ok', time: new Date().toISOString() } }))

router.use('/auth', authRoutes)
router.use('/schools', schoolRoutes)
router.use('/teachers', teacherRoutes)
router.use('/teacher', teacherPortalRoutes)
router.use('/students', studentRoutes)
router.use('/', curriculumRoutes) // exposes /classes, /levels, /lessons, /activities
router.use('/progress', progressRoutes)
router.use('/achievements', achievementRoutes)
router.use('/mistakes', mistakeRoutes)
router.use('/memory', memoryRoutes)
router.use('/ai', aiRoutes)
router.use('/voice', voiceRoutes)
router.use('/spoken-v2-staff-voice', spokenV2StaffVoiceRoutes)
router.use('/spoken-v2-student', spokenV2StudentRoutes)
router.use('/kg-alphabet', kgAlphabetRoutes)
router.use('/kg-level2-preview', kgLevel2PreviewRoutes)
router.use('/kg-level2', kgLevel2StudentRoutes)
router.use('/kg-continuation', kgContinuationRoutes)
router.use('/kg-level3-preview', kgLevel3PreviewRoutes)
router.use('/kg-level4-preview', kgLevel4PreviewRoutes)
router.use('/kg-level5-preview', kgLevel5PreviewRoutes)
router.use('/kg-level6-preview', kgLevel6PreviewRoutes)
router.use('/kg-rewards', kgRewardsRoutes)
router.use('/lesson-videos', lessonVideoRoutes)
router.use('/kg-teacher', kgTeacherRoutes)
router.use('/curriculum-map', levelMapRoutes)
router.use('/analytics', analyticsRoutes)
router.use('/daily-challenges', dailyChallengeRoutes)
router.use('/educator/ai', educatorAIRoutes)
router.use('/educator-ai', educatorAIRoutes) // Backward compatibility for educator dashboard clients already using this URL.
router.use('/school/evaluation', schoolEvaluationRoutes)
router.use('/school/learning-intelligence', schoolLearningIntelligenceRoutes)
router.use('/school/learning-plan-monitoring', schoolLearningPlanMonitoringRoutes)
router.use('/school/announcements', schoolAnnouncementsRoutes)
router.use('/teacher/announcements', teacherAnnouncementsRoutes)
router.use('/teacher/personalized-learning-plans', personalizedLearningPlanRoutes)
router.use('/teacher', teacherEvaluationRoutes)

export default router
