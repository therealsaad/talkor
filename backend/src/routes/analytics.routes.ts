import { Router } from 'express'
import { guidedStudentInsights,guidedCohortInsights,guidedConsentStatus,revokeGuidedConsent } from '../services/guided-learning-insights'
import { catchAsync } from '../utils/catchAsync'
import { ApiError } from '../utils/ApiError'
import { ok } from '../utils/ApiResponse'
import { AnalyticsController } from '../controllers/analytics.controller'
import { LearningProgressController } from '../controllers/learning-progress.controller'
import { authenticate, requireRole } from '../middleware/auth'
import { evidenceReport, parseEvidenceFilters } from '../services/reporting-evidence.service'
import { validate } from '../middleware/validate'
import { analyticsOverviewQuerySchema, reportExportQuerySchema, weakestSkillsQuerySchema } from '../schemas/analytics-query.schema'

const router = Router()
router.use(authenticate, requireRole('SCHOOL_ADMIN', 'TEACHER'))
router.get('/guided-learning/students/:studentId',catchAsync(async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store')
 const actor=req.auth!
 if(!actor.schoolId)throw ApiError.forbidden()
 ok(res,await guidedStudentInsights({schoolId:actor.schoolId,teacherId:actor.role==='TEACHER'?actor.id:undefined},req.params.studentId))
}))
router.get('/guided-learning/overview',catchAsync(async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store')
 const actor=req.auth!,division=req.query.division
 if(!actor.schoolId)throw ApiError.forbidden()
 if(division!==undefined&&division!=='A'&&division!=='B'&&division!=='C'&&division!=='D')throw ApiError.badRequest('Invalid division')
 ok(res,await guidedCohortInsights({schoolId:actor.schoolId,teacherId:actor.role==='TEACHER'?actor.id:undefined},division))
}))
router.get('/guided-learning/consents/:studentId',requireRole('SCHOOL_ADMIN'),catchAsync(async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store')
 const actor=req.auth!
 if(!actor.schoolId)throw ApiError.forbidden()
 ok(res,await guidedConsentStatus({schoolId:actor.schoolId},req.params.studentId))
}))
router.post('/guided-learning/consents/:studentId/revoke',requireRole('SCHOOL_ADMIN'),catchAsync(async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store')
 const actor=req.auth!
 if(!actor.schoolId)throw ApiError.forbidden()
 ok(res,await revokeGuidedConsent({schoolId:actor.schoolId},req.params.studentId,req.body))
}))
router.get('/evidence-report', catchAsync(async (req, res) => {
  const actor = req.auth!
  if (!actor.schoolId || (actor.role !== 'SCHOOL_ADMIN' && actor.role !== 'TEACHER')) throw ApiError.forbidden()
  res.setHeader('Cache-Control', 'private, no-store')
  ok(res, await evidenceReport(actor.schoolId, actor.id, actor.role, parseEvidenceFilters(req.query)))
}))
router.get('/reports/export.csv', validate(reportExportQuerySchema), AnalyticsController.exportReports)
router.get('/students/:studentId/report', AnalyticsController.studentReport)
router.get('/overview', validate(analyticsOverviewQuerySchema), AnalyticsController.overview)
router.get('/weakest-skills', validate(weakestSkillsQuerySchema), AnalyticsController.weakestSkills)

/** Verified level-completion reporting (Progress is the source of truth). */
router.get('/learning-progress/overview', LearningProgressController.overview)
router.get('/learning-progress/grades/:grade/levels', LearningProgressController.levelsForGrade)
router.get('/learning-progress/levels/:levelId', LearningProgressController.levelReport)
router.get('/learning-progress/levels/:levelId/export.csv', LearningProgressController.exportLevelCsv)
router.get('/learning-progress/students/:studentId', LearningProgressController.studentDetail)
export default router
