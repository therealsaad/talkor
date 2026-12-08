import { z } from 'zod'

const volumeId = z.string().regex(/^g01-v\d{2}$/, 'Invalid Class 1 volume ID')
const activityId = z.string().regex(/^g01-v\d{2}-a\d{2}$/, 'Invalid Class 1 volume activity ID')

export const class1VolumeParamsSchema = z.object({
  params: z.object({ volumeId }),
})

export const class1VolumeVideoSchema = z.object({
  body: z.object({
    playbackId: z.string().regex(/^[a-f0-9]{64}$/, 'Invalid playback ticket'),
    videoEnded: z.literal(true),
    watchedSeconds: z.number().finite().min(1).max(360),
    durationSeconds: z.number().finite().min(1).max(360),
    checkpoints: z.array(z.number().finite().min(0).max(360)).max(20).optional(),
  }),
  params: z.object({ volumeId }),
})

export const class1VolumeAttemptSchema = z.object({
  body: z.object({
    answer: z.union([z.string().min(1).max(2000), z.record(z.unknown())]),
    startedAt: z.string().datetime(),
    hintsUsed: z.number().int().min(0).max(20).default(0),
    idempotencyKey: z.string().min(1).max(128),
  }),
  params: z.object({ volumeId, activityId }),
})
