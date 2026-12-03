import { z } from 'zod'

const dateSchema = z.string().datetime()
const queryDateSchema = z.union([dateSchema, z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use an ISO date or date-time')])
const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid identifier')

export const createAssignmentSchema = z.object({
  body: z.object({
    title: z.string().trim().min(3).max(160),
    instructions: z.string().trim().min(1).max(10000),
    teacherId: objectId.optional(),
    grade: z.number().int().min(0).max(10),
    className: z.string().trim().max(100).optional(),
    classroomId: objectId.optional(),
    levelId: objectId.optional(),
    lessonId: objectId.optional(),
    activityIds: z.array(objectId).max(100).default([]),
    resourceIds: z.array(objectId).max(100).default([]),
    eligibleStudentIds: z.array(objectId).min(1).max(500),
    dueAt: dateSchema,
  }),
  params: z.object({}),
  query: z.object({}),
})

export const createAssessmentSchema = z.object({
  body: z.object({
    title: z.string().trim().min(3).max(160),
    topic: z.string().trim().min(2).max(200),
    teacherId: objectId.optional(),
    grade: z.number().int().min(0).max(10),
    className: z.string().trim().max(100).optional(),
    classroomId: objectId.optional(),
    levelId: objectId.optional(),
    lessonId: objectId.optional(),
    eligibleStudentIds: z.array(objectId).min(1).max(500),
    scheduledAt: dateSchema,
    durationMinutes: z.number().int().min(5).max(300),
    maximumMarks: z.number().int().min(1).max(1000),
  }),
  params: z.object({}),
  query: z.object({}),
})

export const evaluationQuerySchema = z.object({
  body: z.object({}).optional(),
  params: z.object({}).optional(),
  query: z.object({
    grade: z.coerce.number().int().min(0).max(10).optional(),
    className: z.string().trim().max(100).optional(),
    teacherId: objectId.optional(),
    status: z.enum(['draft', 'scheduled', 'published', 'closed', 'completed', 'archived']).optional(),
    subject: z.string().trim().max(100).optional(),
    kind: z.enum(['assignments', 'assessments']).optional(),
    from: queryDateSchema.optional(),
    to: queryDateSchema.optional(),
    search: z.string().trim().max(200).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
  }),
})

export const recordInterventionSchema = z.object({
  body: z.object({
    grade: z.number().int().min(0).max(10).optional(),
    className: z.string().trim().max(100).optional(),
    studentId: objectId.optional(),
    teacherId: objectId.optional(),
    concern: z.string().trim().min(3).max(500),
    recommendedPractice: z.string().trim().min(3).max(1000),
    reviewAt: dateSchema,
    status: z.enum(['open', 'monitoring', 'completed', 'cancelled']).default('open'),
    notes: z.string().trim().max(5000).optional(),
  }),
  params: z.object({}),
  query: z.object({}),
})

export const announcementAudienceSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('all_teachers'), teacherIds: z.array(objectId).max(0).default([]), grades: z.array(z.number()).default([]), classNames: z.array(z.string()).default([]), classroomIds: z.array(objectId).default([]) }),
  z.object({ type: z.literal('selected_teachers'), teacherIds: z.array(objectId).min(1).max(500), grades: z.array(z.number()).default([]), classNames: z.array(z.string()).default([]), classroomIds: z.array(objectId).default([]) }),
  z.object({ type: z.literal('grades'), teacherIds: z.array(objectId).default([]), grades: z.array(z.number().int().min(0).max(10)).min(1).max(11), classNames: z.array(z.string()).default([]), classroomIds: z.array(objectId).default([]) }),
  z.object({ type: z.literal('classrooms'), teacherIds: z.array(objectId).default([]), grades: z.array(z.number()).default([]), classNames: z.array(z.string()).default([]), classroomIds: z.array(objectId).min(1).max(500) }),
])

export const announcementCreateSchema = z.object({
  body: z.object({
    title: z.string().trim().min(3).max(160),
    message: z.string().trim().min(1).max(10000),
    category: z.enum(['general', 'academic', 'curriculum', 'assessment', 'meeting', 'event', 'important']).default('general'),
    priority: z.enum(['normal', 'important', 'urgent']).default('normal'),
    audience: announcementAudienceSchema,
    publishAt: dateSchema.optional(),
    expiresAt: dateSchema.optional(),
    status: z.enum(['draft', 'scheduled', 'published']).default('draft'),
  }),
  params: z.object({}),
  query: z.object({}),
})

export const announcementUpdateSchema = z.object({
  body: z.object({
    title: z.string().trim().min(3).max(160).optional(),
    message: z.string().trim().min(1).max(10000).optional(),
    category: z.enum(['general', 'academic', 'curriculum', 'assessment', 'meeting', 'event', 'important']).optional(),
    priority: z.enum(['normal', 'important', 'urgent']).optional(),
    audience: announcementAudienceSchema.optional(),
    publishAt: dateSchema.optional(),
    expiresAt: dateSchema.optional(),
    status: z.enum(['draft', 'scheduled']).optional(),
  }).refine((body) => Object.keys(body).length > 0, 'At least one field is required'),
  params: z.object({ id: objectId }),
  query: z.object({}),
})

export const announcementTransitionSchema = z.object({
  body: z.object({ action: z.enum(['publish', 'schedule', 'archive', 'cancel']) }),
  params: z.object({ id: objectId }),
  query: z.object({}),
})

export const idParamsSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({ id: objectId }),
  query: z.object({}).optional(),
})
