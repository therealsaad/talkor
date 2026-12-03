import { Router } from 'express'
import { authenticate, requireRole } from '../middleware/auth'
import { TeacherEvaluationService } from '../services/teacher-evaluation.service'
import { catchAsync } from '../utils/catchAsync'
import { ok } from '../utils/ApiResponse'
import { ApiError } from '../utils/ApiError'

const router = Router()
router.use(authenticate, requireRole('TEACHER'))

const auth = (req: any) => ({ schoolId: req.auth.schoolId, id: req.auth.id })

router.get('/assignments/options', catchAsync(async (req, res) => ok(res, await TeacherEvaluationService.assignmentOptions(auth(req)))))
router.get('/assignments/overview', catchAsync(async (req, res) => ok(res, await TeacherEvaluationService.assignmentOverview(auth(req)))))
router.get('/assignments', catchAsync(async (req, res) => ok(res, await TeacherEvaluationService.listAssignments(auth(req), req.query as Record<string, unknown>))))
router.get('/assignments/export.csv', catchAsync(async (req, res) => {
  const csv = await TeacherEvaluationService.exportAssignments(auth(req), req.query as Record<string, unknown>)
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', 'attachment; filename="talkora-assignment-summary.csv"')
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.status(200).send(csv)
}))
router.get('/assignments/:id', catchAsync(async (req, res) => ok(res, await TeacherEvaluationService.assignmentDetail(auth(req), req.params.id))))
router.post('/assignments', catchAsync(async (req, res) => ok(res, await TeacherEvaluationService.createAssignment(auth(req), req.body), 201)))
router.patch('/assignments/:id', catchAsync(async (req, res) => ok(res, await TeacherEvaluationService.updateDraftAssignment(auth(req), req.params.id, req.body))))
router.post('/assignments/:id/transition', catchAsync(async (req, res) => ok(res, await TeacherEvaluationService.transitionAssignment(auth(req), req.params.id, req.body.action, req.body))))
router.delete('/assignments/:id', catchAsync(async (req, res) => ok(res, await TeacherEvaluationService.deleteDraftAssignment(auth(req), req.params.id))))
router.post('/assignments/:id/submissions/:studentId/review', catchAsync(async (req, res) => ok(res, await TeacherEvaluationService.reviewAssignment(auth(req), req.params.id, req.params.studentId, req.body))))

router.get('/assessments/options', catchAsync(async (req, res) => ok(res, await TeacherEvaluationService.assessmentOptions(auth(req)))))
router.get('/assessments/overview', catchAsync(async (req, res) => ok(res, await TeacherEvaluationService.assessmentOverview(auth(req)))))
router.get('/assessments', catchAsync(async (req, res) => ok(res, await TeacherEvaluationService.listAssessments(auth(req), req.query as Record<string, unknown>))))
router.get('/assessments/export.csv', catchAsync(async (req, res) => {
  const csv = await TeacherEvaluationService.exportAssessmentResults(auth(req), req.query as Record<string, unknown>)
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', 'attachment; filename="talkora-assessment-results.csv"')
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.status(200).send(csv)
}))
router.get('/assessments/:id', catchAsync(async (req, res) => ok(res, await TeacherEvaluationService.assessmentDetail(auth(req), req.params.id))))
router.post('/assessments', catchAsync(async (req, res) => ok(res, await TeacherEvaluationService.createAssessment(auth(req), req.body), 201)))
router.patch('/assessments/:id', catchAsync(async (req, res) => ok(res, await TeacherEvaluationService.updateDraftAssessment(auth(req), req.params.id, req.body))))
router.post('/assessments/:id/transition', catchAsync(async (req, res) => ok(res, await TeacherEvaluationService.transitionAssessment(auth(req), req.params.id, req.body.action, req.body))))
router.delete('/assessments/:id', catchAsync(async (req, res) => ok(res, await TeacherEvaluationService.deleteDraftAssessment(auth(req), req.params.id))))
router.post('/assessments/:id/attempts/:studentId/grade', catchAsync(async (req, res) => ok(res, await TeacherEvaluationService.gradeAssessment(auth(req), req.params.id, req.params.studentId, req.body))))

router.get('/learning-insights/overview', catchAsync(async (req, res) => ok(res, await TeacherEvaluationService.learningOverview(auth(req), req.query as Record<string, unknown>))))
router.get('/learning-insights/classrooms/export.csv', catchAsync(async (req, res) => {
  const csv = await TeacherEvaluationService.exportClassroomLearning(auth(req), req.query as Record<string, unknown>)
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', 'attachment; filename="talkora-classroom-learning-summary.csv"')
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.status(200).send(csv)
}))
router.get('/learning-insights/students/:id/export.csv', catchAsync(async (req, res) => {
  const csv = await TeacherEvaluationService.exportStudentLearning(auth(req), req.params.id, req.query as Record<string, unknown>)
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', 'attachment; filename="talkora-student-learning-summary.csv"')
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.status(200).send(csv)
}))
router.get('/learning-insights/students/:id', catchAsync(async (req, res) => ok(res, await TeacherEvaluationService.studentInsight(auth(req), req.params.id, req.query as Record<string, unknown>))))
router.get('/learning-insights/interventions', catchAsync(async (req, res) => ok(res, await TeacherEvaluationService.interventions(auth(req), req.query as Record<string, unknown>))))
router.post('/learning-insights/interventions', catchAsync(async (req, res) => ok(res, await TeacherEvaluationService.createIntervention(auth(req), req.body), 201)))
router.patch('/learning-insights/interventions/:id', catchAsync(async (req, res) => ok(res, await TeacherEvaluationService.updateIntervention(auth(req), req.params.id, req.body))))

export default router
