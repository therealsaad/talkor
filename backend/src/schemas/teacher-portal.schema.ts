import { z } from 'zod'
import { CLASS_DIVISIONS } from '../constants/class-division'

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'A valid ID is required')
const dateTime = z.string().datetime({ offset: true })

export const teacherClassroomQuerySchema = z.object({
  query: z.object({ classId: objectId }),
})

export const teachingCalendarQuerySchema = z.object({
  query: z.object({
    from: dateTime,
    to: dateTime,
    periodId: objectId.optional(),
    status: z.enum(['draft', 'scheduled', 'completed', 'cancelled']).optional(),
  }).refine((value) => new Date(value.from) <= new Date(value.to), 'Calendar end must be after its start'),
})

export const teachingPlanListQuerySchema = z.object({
  query: z.object({
    from: dateTime.optional(),
    to: dateTime.optional(),
    status: z.enum(['draft', 'scheduled', 'completed', 'cancelled']).optional(),
  }).refine((value) => !value.from || !value.to || new Date(value.from) <= new Date(value.to), 'Plan end must be after its start'),
})

export const createTeachingPlanSchema = z.object({
  body: z.object({
    classId: objectId,
    sectionName: z.string().trim().min(1).max(100).optional(),
    division: z.enum(CLASS_DIVISIONS).optional(),
    levelId: objectId.optional(),
    lessonId: objectId.optional(),
    periodId: objectId.optional(),
    title: z.string().trim().min(1).max(160),
    objective: z.string().trim().max(1000).optional(),
    notes: z.string().trim().max(4000).optional(),
    plannedAt: dateTime,
    durationMinutes: z.number().int().min(5).max(240).default(30),
    status: z.enum(['draft', 'scheduled']).default('scheduled'),
  }).refine((value) => !value.lessonId || Boolean(value.levelId), {
    message: 'A curriculum level is required when a lesson is selected',
    path: ['levelId'],
  }),
})

export const updateTeachingPlanSchema = z.object({
  params: z.object({ id: objectId }),
  body: z.object({
    title: z.string().trim().min(1).max(160).optional(),
    objective: z.string().trim().max(1000).optional(),
    notes: z.string().trim().max(4000).optional(),
    plannedAt: dateTime.optional(),
    durationMinutes: z.number().int().min(5).max(240).optional(),
    status: z.enum(['draft', 'scheduled', 'completed', 'cancelled']).optional(),
  }).refine((value) => Object.keys(value).length > 0, 'At least one plan field is required'),
})

export const teachingPlanIdSchema = z.object({
  params: z.object({ id: objectId }),
})

export const studioCurriculumQuerySchema = z.object({
  query: z.object({ classId: objectId, division: z.enum(CLASS_DIVISIONS).optional() }),
})

export const studioLessonQuerySchema = z.object({
  params: z.object({ lessonId: objectId }),
  query: z.object({ classId: objectId, division: z.enum(CLASS_DIVISIONS).optional() }),
})

export const studioSessionListQuerySchema = z.object({
  query: z.object({ status: z.enum(['active', 'completed', 'cancelled']).optional() }),
})

export const startTeachingSessionSchema = z.object({
  body: z.object({
    classId: objectId,
    sectionName: z.string().trim().min(1).max(100).optional(),
    division: z.enum(CLASS_DIVISIONS).optional(),
    lessonId: objectId,
  }),
})

export const sessionIdSchema = z.object({
  params: z.object({ id: objectId }),
})

export const completeTeachingSessionSchema = z.object({
  params: z.object({ id: objectId }),
  body: z.object({ reportedCoverage: z.literal(true) }),
})

export const updateTeachingSessionNotesSchema = z.object({
  params: z.object({ id: objectId }),
  body: z.object({ notes: z.string().trim().max(4000) }),
})

export const updateSessionPositionSchema = z.object({
  params: z.object({ id: objectId }),
  body: z.object({ activityId: objectId.nullable() }),
})

export const resourceListQuerySchema = z.object({
  query: z.object({
    grade: z.coerce.number().int().min(0).max(10).optional(),
    levelId: objectId.optional(),
    lessonId: objectId.optional(),
    type: z.enum(['all', 'lesson', 'activity']).default('all'),
    collection: z.enum(['all', 'favorites', 'recent']).default('all'),
    q: z.string().trim().max(100).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  }),
})

export const resourceKeySchema = z.object({
  params: z.object({ resourceKey: z.string().min(1).max(100).regex(/^(lesson|activity)-[a-f\d]{24}$/i) }),
})

export const setResourceFavoriteSchema = z.object({
  params: z.object({ resourceKey: z.string().min(1).max(100).regex(/^(lesson|activity)-[a-f\d]{24}$/i) }),
  body: z.object({ favorite: z.boolean() }),
})
