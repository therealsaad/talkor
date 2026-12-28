import { Router } from 'express'
import { authenticate, requireRole } from '../middleware/auth'
import { PersonalizedLearningPlanService } from '../services/personalized-learning-plan.service'
import { catchAsync } from '../utils/catchAsync'
import { ok } from '../utils/ApiResponse'
import { ApiError } from '../utils/ApiError'

const router = Router()
router.use(authenticate, requireRole('TEACHER'))

function auth(req: Parameters<typeof authenticate>[0]) {
  if (!req.auth) throw ApiError.unauthorized()
  return { schoolId: req.auth.schoolId, id: req.auth.id }
}

function query(req: Parameters<typeof authenticate>[0]) {
  return req.query as Record<string, unknown>
}

function sendCsv(res: Parameters<typeof ok>[0], csv: string, filename: string) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.status(200).send(csv)
}

router.get('/options', catchAsync(async (req, res) => ok(res, await PersonalizedLearningPlanService.options(auth(req)))))
router.get('/summary', catchAsync(async (req, res) => ok(res, await PersonalizedLearningPlanService.summary(auth(req)))))
router.get('/students/:studentId/profile', catchAsync(async (req, res) => ok(res,
  await PersonalizedLearningPlanService.profile(auth(req), req.params.studentId, query(req)),
)))
router.get('/recommendations', catchAsync(async (req, res) => {
  const studentId = query(req).studentId
  if (typeof studentId !== 'string') throw ApiError.badRequest('A studentId is required')
  const profile = await PersonalizedLearningPlanService.profile(auth(req), studentId, query(req))
  ok(res, { recommendations: profile.recommendations, method: profile.recommendationMethod })
}))
router.get('/export.csv', catchAsync(async (req, res) => sendCsv(
  res,
  await PersonalizedLearningPlanService.exportCsv(auth(req), query(req)),
  'talkora-personalized-learning-plans.csv',
)))
router.get('/', catchAsync(async (req, res) => ok(res, await PersonalizedLearningPlanService.list(auth(req), query(req)))))
router.post('/', catchAsync(async (req, res) => ok(res, await PersonalizedLearningPlanService.create(auth(req), req.body), 201)))

router.get('/:id/assignments/options', catchAsync(async (req, res) => ok(res,
  await PersonalizedLearningPlanService.assignmentOptions(auth(req), req.params.id),
)))
router.get('/:id/interventions/options', catchAsync(async (req, res) => ok(res,
  await PersonalizedLearningPlanService.interventionOptions(auth(req), req.params.id),
)))
router.get('/:id/export.csv', catchAsync(async (req, res) => {
  const detail = await PersonalizedLearningPlanService.detail(auth(req), req.params.id)
  const csv = await PersonalizedLearningPlanService.exportCsv(auth(req), {
    ...query(req),
    studentId: detail.student.id,
  })
  sendCsv(res, csv, `talkora-learning-plan-${req.params.id}.csv`)
}))
router.get('/:id', catchAsync(async (req, res) => ok(res, await PersonalizedLearningPlanService.detail(auth(req), req.params.id))))
router.patch('/:id', catchAsync(async (req, res) => ok(res,
  await PersonalizedLearningPlanService.updateDraft(auth(req), req.params.id, req.body),
)))
router.post('/:id/activate', catchAsync(async (req, res) => ok(res,
  await PersonalizedLearningPlanService.activate(auth(req), req.params.id),
)))
router.post('/:id/transition', catchAsync(async (req, res) => ok(res,
  await PersonalizedLearningPlanService.transition(auth(req), req.params.id, req.body.status),
)))
router.post('/:id/goals', catchAsync(async (req, res) => ok(res,
  await PersonalizedLearningPlanService.addGoal(auth(req), req.params.id, req.body),
)))
router.delete('/:id/goals/:goalId', catchAsync(async (req, res) => ok(res,
  await PersonalizedLearningPlanService.removeGoal(auth(req), req.params.id, req.params.goalId),
)))
router.post('/:id/goals/:goalId/review', catchAsync(async (req, res) => ok(res,
  await PersonalizedLearningPlanService.reviewGoal(auth(req), req.params.id, req.params.goalId, req.body),
)))
router.post('/:id/reviews', catchAsync(async (req, res) => ok(res,
  await PersonalizedLearningPlanService.reviewPlan(auth(req), req.params.id, req.body),
)))
router.post('/:id/goals/:goalId/assignments', catchAsync(async (req, res) => ok(res,
  await PersonalizedLearningPlanService.linkAssignment(auth(req), req.params.id, req.params.goalId, req.body.assignmentId),
)))
router.post('/:id/intervention', catchAsync(async (req, res) => ok(res,
  await PersonalizedLearningPlanService.linkIntervention(auth(req), req.params.id, req.body.interventionId),
)))
router.patch('/:id/intervention', catchAsync(async (req, res) => ok(res,
  await PersonalizedLearningPlanService.updateLinkedIntervention(auth(req), req.params.id, req.body),
)))

export default router
