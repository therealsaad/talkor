import { z } from 'zod'
import { CLASS_DIVISIONS } from '../constants/class-division'

const dateTime = z.string().datetime({ offset: true })

export const schoolClassScheduleQuerySchema = z.object({
  query: z.object({
    grade: z.coerce.number().int().min(1).max(10),
    division: z.enum(CLASS_DIVISIONS).optional(),
    from: dateTime.optional(),
    to: dateTime.optional(),
  }).refine((value) => !value.from || !value.to || new Date(value.from) <= new Date(value.to),
    'Schedule end must be after its start'),
})
