import { z } from 'zod'
import { SCHOOL_EVENT_CATEGORIES } from '../models/SchoolEvent'

const eventBody = z.object({
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2000).default(''),
  category: z.enum(SCHOOL_EVENT_CATEGORIES),
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.string().datetime({ offset: true }),
  targetGrades: z.array(z.number().int().min(0).max(10)).max(11)
    .refine((grades) => new Set(grades).size === grades.length, 'Target grades must be unique'),
}).strict().superRefine((event, context) => {
  if (new Date(event.endsAt) <= new Date(event.startsAt)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['endsAt'],
      message: 'End time must be after start time',
    })
  }
})

export const createSchoolEventSchema = z.object({ body: eventBody })
export const updateSchoolEventSchema = z.object({
  body: eventBody,
  params: z.object({ eventId: z.string().min(1) }),
})
export const deleteSchoolEventSchema = z.object({
  params: z.object({ eventId: z.string().min(1) }),
})
export const listSchoolEventsSchema = z.object({
  query: z.object({
    from: z.string().datetime({ offset: true }),
    to: z.string().datetime({ offset: true }),
  }).superRefine((range, context) => {
    const from = new Date(range.from)
    const to = new Date(range.to)
    if (to <= from) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['to'],
        message: 'Range end must be after range start',
      })
    }
    if (to.getTime() - from.getTime() > 366 * 24 * 60 * 60 * 1000) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['to'],
        message: 'Date range cannot exceed 366 days',
      })
    }
  }),
})
