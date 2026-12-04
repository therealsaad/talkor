import { z } from 'zod'

const volumeId = z.string().regex(/^g01-v\d{2}$/, 'Invalid Class 1 volume ID')
const activityId = z.string().regex(/^g01-v\d{2}-a\d{2}$/, 'Invalid Class 1 volume activity ID')

export const class1VolumeParamsSchema = z.object({
  params: z.object({ volumeId }),
})

export const class1VolumeAttemptSchema = z.object({
  body: z.object({
    answer: z.string().min(1).max(2000),
    startedAt: z.string().datetime(),
    hintsUsed: z.number().int().min(0).max(20).default(0),
    idempotencyKey: z.string().min(1).max(128),
  }),
  params: z.object({ volumeId, activityId }),
})
