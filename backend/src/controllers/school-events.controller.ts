import { Request, Response } from 'express'
import { catchAsync } from '../utils/catchAsync'
import { ok } from '../utils/ApiResponse'
import { ApiError } from '../utils/ApiError'
import { SchoolEventsService } from '../services/school-events.service'

export const SchoolEventsController = {
  list: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth) throw ApiError.unauthorized()
    const from = new Date(String(req.query.from))
    const to = new Date(String(req.query.to))
    ok(res, await SchoolEventsService.list(req.auth.schoolId, from, to))
  }),

  create: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth) throw ApiError.unauthorized()
    ok(res, await SchoolEventsService.create(req.auth.schoolId, req.body), 201)
  }),

  update: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth) throw ApiError.unauthorized()
    ok(res, await SchoolEventsService.update(
      req.auth.schoolId,
      req.params.eventId,
      req.body,
    ))
  }),

  delete: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth) throw ApiError.unauthorized()
    ok(res, await SchoolEventsService.delete(req.auth.schoolId, req.params.eventId))
  }),
}
