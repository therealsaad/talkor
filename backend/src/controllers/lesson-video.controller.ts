import type { Request, Response } from 'express'
import { catchAsync } from '../utils/catchAsync'
import { ok } from '../utils/ApiResponse'
import { lessonVideoService } from '../services/lesson-video.service'

export const LessonVideoController = {
  playbackUrl: catchAsync(async (req: Request, res: Response) => {
    const playback = await lessonVideoService.createPlaybackUrl(req.params.assetId, req.auth)
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    ok(res, playback)
  }),
}
