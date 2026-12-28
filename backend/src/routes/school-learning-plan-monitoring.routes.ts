import { Router, type Request } from 'express'
import { authenticate, requireRole } from '../middleware/auth'
import { SchoolLearningPlanMonitoringService } from '../services/school-learning-plan-monitoring.service'
import { ApiError } from '../utils/ApiError'
import { ok } from '../utils/ApiResponse'
import { catchAsync } from '../utils/catchAsync'

const router = Router()
router.use(authenticate, requireRole('SCHOOL_ADMIN'))

function schoolAuth(req: Request) {
  if (!req.auth || req.auth.role !== 'SCHOOL_ADMIN') throw ApiError.forbidden('School administrator login required')
  return { schoolId: req.auth.schoolId }
}

function query(req: Request) {
  return req.query as Record<string, unknown>
}

function sendCsv(res: Parameters<typeof ok>[0], csv: string, filename: string) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.status(200).send(csv)
}

router.get('/options', catchAsync(async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store')
  ok(res, await SchoolLearningPlanMonitoringService.options(schoolAuth(req)))
}))
router.get('/summary', catchAsync(async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store')
  ok(res, await SchoolLearningPlanMonitoringService.summary(schoolAuth(req), query(req)))
}))
router.get('/analytics', catchAsync(async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store')
  ok(res, await SchoolLearningPlanMonitoringService.analytics(schoolAuth(req), query(req)))
}))
router.get('/plans', catchAsync(async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store')
  ok(res, await SchoolLearningPlanMonitoringService.plans(schoolAuth(req), query(req)))
}))
router.get('/plans/:id', catchAsync(async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store')
  ok(res, await SchoolLearningPlanMonitoringService.detail(schoolAuth(req), req.params.id))
}))
router.get('/interventions', catchAsync(async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store')
  ok(res, await SchoolLearningPlanMonitoringService.interventions(schoolAuth(req), query(req)))
}))
router.get('/export.csv', catchAsync(async (req, res) => {
  const kind = typeof query(req).kind === 'string' ? String(query(req).kind) : 'plans'
  const filenames: Record<string, string> = {
    plans: 'talkora-learning-plan-summaries.csv',
    interventions: 'talkora-intervention-summaries.csv',
    overdue_reviews: 'talkora-overdue-learning-plan-reviews.csv',
    goal_progress: 'talkora-learning-plan-goal-progress.csv',
  }
  const csv = await SchoolLearningPlanMonitoringService.exportCsv(schoolAuth(req), query(req))
  sendCsv(res, csv, filenames[kind] || filenames.plans)
}))

export default router
