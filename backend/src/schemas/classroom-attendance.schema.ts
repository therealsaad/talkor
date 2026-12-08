import { z } from 'zod'
import { CLASS_DIVISIONS } from '../constants/class-division'

const objectId = z.string().regex(/^[a-f\d]{24}$/i)
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const attendanceStatus = z.enum(['unmarked', 'present', 'absent', 'late', 'excused'])

export const attendanceClassroomsQuerySchema = z.object({ query: z.object({}) })

export const attendanceRosterQuerySchema = z.object({
  query: z.object({
    classId: objectId,
    sectionName: z.string().trim().min(1).max(100).optional(),
    division: z.enum(CLASS_DIVISIONS).optional(),
  }),
})

export const createAttendanceDraftSchema = z.object({
  body: z.object({
    classId: objectId,
    sectionName: z.string().trim().min(1).max(100).optional(),
    division: z.enum(CLASS_DIVISIONS).optional(),
    attendanceDate: dateOnly,
    teachingSessionId: objectId.optional(),
    teachingPlanId: objectId.optional(),
    academicPeriodId: objectId.optional(),
    sessionStartTime: z.string().datetime({ offset: true }).optional(),
  }),
})

export const attendanceIdSchema = z.object({
  params: z.object({ id: objectId }),
})

export const finalizeAttendanceSchema = z.object({
  params: z.object({ id: objectId }),
  body: z.object({ revision: z.number().int().min(0) }),
})

export const updateAttendanceSchema = z.object({
  params: z.object({ id: objectId }),
  body: z.object({
    revision: z.number().int().min(0),
    records: z.array(z.object({
      studentId: objectId,
      status: attendanceStatus,
      note: z.string().trim().max(1000).optional(),
    })).max(500),
  }).refine((value) => new Set(value.records.map((record) => record.studentId)).size === value.records.length,
    'Duplicate student records are not allowed'),
})

export const attendanceListQuerySchema = z.object({
  query: z.object({
    classId: objectId.optional(),
    sectionName: z.string().trim().min(1).max(100).optional(),
    division: z.enum(CLASS_DIVISIONS).optional(),
    from: dateOnly.optional(),
    to: dateOnly.optional(),
    status: z.enum(['draft', 'finalized']).optional(),
    studentId: objectId.optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
  }).refine((value) => !value.from || !value.to || value.from <= value.to,
    'Date range end must be on or after its start'),
})

export const attendanceAnalyticsQuerySchema = z.object({
  query: z.object({
    classId: objectId.optional(),
    sectionName: z.string().trim().min(1).max(100).optional(),
    division: z.enum(CLASS_DIVISIONS).optional(),
    from: dateOnly.optional(),
    to: dateOnly.optional(),
  }).refine((value) => !value.from || !value.to || value.from <= value.to,
    'Date range end must be on or after its start'),
})

export const attendanceExportQuerySchema = z.object({
  query: z.object({
    id: objectId.optional(),
    studentId: objectId.optional(),
    classId: objectId.optional(),
    sectionName: z.string().trim().min(1).max(100).optional(),
    division: z.enum(CLASS_DIVISIONS).optional(),
    from: dateOnly.optional(),
    to: dateOnly.optional(),
  }),
})
