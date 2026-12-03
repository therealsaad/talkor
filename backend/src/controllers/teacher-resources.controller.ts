import { Request, Response } from 'express'
import { catchAsync } from '../utils/catchAsync'
import { ok } from '../utils/ApiResponse'
import { ApiError } from '../utils/ApiError'
import { TeacherResourcesService } from '../services/teacher-resources.service'
import { resourceListQuerySchema } from '../schemas/teacher-portal.schema'

function identity(req: Request) {
  if (!req.auth) throw ApiError.unauthorized()
  return { schoolId: req.auth.schoolId, teacherId: req.auth.id }
}

export const TeacherResourcesController = {
  list: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, teacherId } = identity(req)
    const query = resourceListQuerySchema.shape.query.parse(req.query)
    ok(res, await TeacherResourcesService.list(schoolId, teacherId, query))
  }),

  open: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, teacherId } = identity(req)
    ok(res, await TeacherResourcesService.open(schoolId, teacherId, req.params.resourceKey))
  }),

  reference: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, teacherId } = identity(req)
    ok(res, await TeacherResourcesService.reference(schoolId, teacherId, req.params.resourceKey))
  }),

  setFavorite: catchAsync(async (req: Request, res: Response) => {
    const { schoolId, teacherId } = identity(req)
    ok(res, await TeacherResourcesService.setFavorite(
      schoolId,
      teacherId,
      req.params.resourceKey,
      req.body.favorite,
    ))
  }),
}
