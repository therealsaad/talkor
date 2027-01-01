import { catchAsync } from '../utils/catchAsync'
import { ok } from '../utils/ApiResponse'
import { ApiError } from '../utils/ApiError'
import { learningTimePulse } from '../services/learning-time.service'

export const learningTimeController = catchAsync(async (req, res) => {
  if (!req.auth || !req.auth.schoolId || req.auth.role !== 'STUDENT') throw ApiError.forbidden()
  const receipt: unknown = req.body?.receipt
  if (receipt !== undefined && receipt !== null && (typeof receipt !== 'string' || receipt.length > 100)) throw ApiError.badRequest('Invalid learning receipt')
  res.setHeader('Cache-Control', 'private, no-store')
  ok(res, await learningTimePulse(req.auth.schoolId, req.auth.id, receipt))
})
