import { Request, Response } from 'express'
import { catchAsync } from '../utils/catchAsync'
import { ok } from '../utils/ApiResponse'
import { ApiError } from '../utils/ApiError'
import { TeacherStudioService } from '../services/teacher-studio.service'
import {
  studioCurriculumQuerySchema,
  studioLessonQuerySchema,
  studioSessionListQuerySchema,
  updateTeachingSessionNotesSchema,
} from '../schemas/teacher-portal.schema'

function identity(req: Request) {
  if (!req.auth) throw ApiError.unauthorized()
  return { schoolId: req.auth.schoolId, teacherId: req.auth.id }
}

export const TeacherStudioController = {
  classrooms: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, teacherId } = identity(req)
    ok(res, await TeacherStudioService.classrooms(schoolId, teacherId))
  }),

  curriculum: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, teacherId } = identity(req)
    const query = studioCurriculumQuerySchema.shape.query.parse(req.query)
    ok(res, await TeacherStudioService.curriculum(
      schoolId,
      teacherId,
      query.classId,
      query.division,
    ))
  }),

  lesson: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, teacherId } = identity(req)
    const query = studioLessonQuerySchema.shape.query.parse(req.query)
    ok(res, await TeacherStudioService.lesson(
      schoolId,
      teacherId,
      query.classId,
      req.params.lessonId,
      query.division,
    ))
  }),

  sessions: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, teacherId } = identity(req)
    const query = studioSessionListQuerySchema.shape.query.parse(req.query)
    ok(res, await TeacherStudioService.listSessions(schoolId, teacherId, query.status))
  }),

  session: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, teacherId } = identity(req)
    ok(res, await TeacherStudioService.getSession(schoolId, teacherId, req.params.id))
  }),

  startSession: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, teacherId } = identity(req)
    ok(res, await TeacherStudioService.startSession(schoolId, teacherId, req.body), 201)
  }),

  updatePosition: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, teacherId } = identity(req)
    ok(res, await TeacherStudioService.updatePosition(
      schoolId,
      teacherId,
      req.params.id,
      req.body.activityId,
    ))
  }),

  saveNotes: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, teacherId } = identity(req)
    const { notes } = updateTeachingSessionNotesSchema.shape.body.parse(req.body)
    ok(res, await TeacherStudioService.saveNotes(schoolId, teacherId, req.params.id, notes))
  }),

  completeSession: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, teacherId } = identity(req)
    ok(res, await TeacherStudioService.completeSession(schoolId, teacherId, req.params.id))
  }),

  cancelSession: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, teacherId } = identity(req)
    ok(res, await TeacherStudioService.cancelSession(schoolId, teacherId, req.params.id))
  }),
}
