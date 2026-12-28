import { z } from 'zod'
import { CLASS_DIVISIONS } from '../constants/class-division'

export const analyticsFilterQuerySchema = z.object({
  grade: z.coerce.number().int().min(0).max(10).optional(),
  division: z.enum(CLASS_DIVISIONS).optional(),
}).refine(
  (value) => !value.division || (value.grade !== undefined && value.grade > 0),
  { message: 'A division filter requires a grade from 1 to 10', path: ['division'] },
)

export const analyticsOverviewQuerySchema = z.object({ query: analyticsFilterQuerySchema })
export const weakestSkillsQuerySchema = z.object({ query: analyticsFilterQuerySchema })

export const reportExportQuerySchema = z.object({
  query: z.object({
    period: z.enum(['daily', 'weekly', 'monthly']).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    after: z.string().regex(/^[a-f0-9]{24}$/i).optional(),
    grade: z.coerce.number().int().min(0).max(10).optional(),
    division: z.enum(CLASS_DIVISIONS).optional(),
  }).refine(
    (value) => !value.division || (value.grade !== undefined && value.grade > 0),
    { message: 'A division filter requires a grade from 1 to 10', path: ['division'] },
  ),
})
