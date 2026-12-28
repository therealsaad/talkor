import { z } from 'zod'
import { CLASS_DIVISIONS } from '../constants/class-division'

const objectId = z.string().regex(/^[a-f0-9]{24}$/i)
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}, 'Use a valid YYYY-MM-DD date')
const dateTime = z.string().datetime({ offset: true })
const grade = z.number().int().min(0).max(10)

const periodBody = z.object({
  label: z.string().trim().min(1).max(100),
  academicYear: z.string().trim().min(4).max(20),
  startDate: dateOnly,
  endDate: dateOnly,
  status: z.enum(['active', 'archived']).optional(),
}).strict()

export const periodsListSchema = z.object({
  query: z.object({
    status: z.enum(['active', 'archived']).optional(),
    academicYear: z.string().trim().max(20).optional(),
  }),
})

export const createPeriodSchema = z.object({ body: periodBody })
export const updatePeriodSchema = z.object({
  params: z.object({ id: objectId }),
  body: periodBody.partial().strict(),
})
export const periodIdSchema = z.object({ params: z.object({ id: objectId }) })

const eventSection = z.object({
  grade,
  className: z.string().trim().min(1).max(100),
}).strict()
const eventBody = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(4000).optional(),
  category: z.enum([
    'academic', 'assessment', 'holiday', 'meeting', 'school', 'term', 'examination',
    'assignment_deadline', 'curriculum_milestone', 'teacher_meeting', 'parent_meeting',
    'academic_review', 'other',
  ]),
  startsAt: dateTime,
  endsAt: dateTime,
  allDay: z.boolean().default(false),
  location: z.string().trim().max(200).optional(),
  status: z.enum(['scheduled', 'completed', 'cancelled', 'archived']).optional(),
  periodId: objectId.optional(),
  grades: z.array(grade).max(11).default([]),
  sections: z.array(eventSection).max(100).default([]),
  teacherIds: z.array(objectId).max(100).default([]),
}).strict()

export const eventsListSchema = z.object({
  query: z.object({
    from: dateTime.optional(),
    to: dateTime.optional(),
    category: z.enum([
      'academic', 'assessment', 'holiday', 'meeting', 'school', 'term', 'examination',
      'assignment_deadline', 'curriculum_milestone', 'teacher_meeting', 'parent_meeting',
      'academic_review', 'other',
    ]).optional(),
    status: z.enum(['scheduled', 'completed', 'cancelled', 'archived']).optional(),
    periodId: objectId.optional(),
  }),
})
export const createEventSchema = z.object({ body: eventBody })
export const updateEventSchema = z.object({
  params: z.object({ id: objectId }),
  body: eventBody.partial().extend({
    periodId: objectId.nullable().optional(),
  }).strict(),
})
export const eventIdSchema = z.object({ params: z.object({ id: objectId }) })

const milestoneBody = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(4000).optional(),
  grade,
  levelId: objectId.optional(),
  lessonId: objectId.optional(),
  sectionName: z.string().trim().max(100).optional(),
  targetDate: dateOnly,
  periodId: objectId.optional(),
  status: z.enum(['planned', 'completed', 'cancelled']).optional(),
}).strict()

export const milestonesListSchema = z.object({
  query: z.object({
    grade: z.coerce.number().int().min(0).max(10).optional(),
    className: z.string().trim().min(1).max(100).optional(),
    periodId: objectId.optional(),
    status: z.enum(['planned', 'completed', 'cancelled']).optional(),
    from: dateOnly.optional(),
    to: dateOnly.optional(),
  }),
})
export const createMilestoneSchema = z.object({ body: milestoneBody })
export const updateMilestoneSchema = z.object({
  params: z.object({ id: objectId }),
  body: milestoneBody.partial().extend({
    levelId: objectId.nullable().optional(),
    lessonId: objectId.nullable().optional(),
    sectionName: z.string().trim().max(100).nullable().optional(),
    periodId: objectId.nullable().optional(),
  }).strict(),
})
export const milestoneIdSchema = z.object({ params: z.object({ id: objectId }) })

export const allocationAssignSchema = z.object({
  body: z.object({
    teacherId: objectId,
    classId: objectId,
    sectionName: z.string().trim().min(1).max(100).optional(),
    division: z.enum(CLASS_DIVISIONS).optional(),
    replaceConflicts: z.boolean().default(false),
  }).strict(),
})
export const allocationUnassignSchema = z.object({
  body: z.object({
    teacherId: objectId,
    classId: objectId,
    sectionName: z.string().trim().min(1).max(100).optional(),
    division: z.enum(CLASS_DIVISIONS).optional(),
  }).strict(),
})
export const monitoringOverviewSchema = z.object({
  query: z.object({
    grade: z.coerce.number().int().min(0).max(10).optional(),
    className: z.string().trim().min(1).max(100).optional(),
    periodId: objectId.optional(),
  }),
})
export const monitoringGradeSchema = z.object({
  params: z.object({ grade: z.coerce.number().int().min(0).max(10) }),
  query: z.object({ periodId: objectId.optional() }),
})
export const monitoringClassroomSchema = z.object({
  query: z.object({
    grade: z.coerce.number().int().min(0).max(10),
    className: z.string().trim().min(1).max(100),
    periodId: objectId.optional(),
  }),
})
export const monitoringLevelSchema = z.object({
  params: z.object({ levelId: objectId }),
  query: z.object({
    className: z.string().trim().min(1).max(100).optional(),
    periodId: objectId.optional(),
  }),
})
