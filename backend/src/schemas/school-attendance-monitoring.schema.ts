import { z } from 'zod'

const objectId = z.string().regex(/^[a-f\d]{24}$/i)
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

export const schoolAttendanceQuerySchema = z.object({
  query: z.object({
    from: dateOnly.optional(),
    to: dateOnly.optional(),
    academicPeriodId: objectId.optional(),
    grade: z.coerce.number().int().min(0).max(10).optional(),
    classId: objectId.optional(),
    sectionName: z.string().trim().min(1).max(100).optional(),
    teacherId: objectId.optional(),
    sessionStatus: z.enum(['draft', 'finalized']).optional(),
    attendanceStatus: z.enum(['unmarked', 'present', 'absent', 'late', 'excused']).optional(),
  }).refine((value) => !value.from || !value.to || value.from <= value.to,
    'Date range end must be on or after its start'),
})

export const schoolAttendanceStudentSchema = z.object({
  params: z.object({ studentId: objectId }),
  query: z.object({
    from: dateOnly.optional(),
    to: dateOnly.optional(),
  }).refine((value) => !value.from || !value.to || value.from <= value.to,
    'Date range end must be on or after its start'),
})

export const schoolAttendanceClassroomSchema = z.object({
  params: z.object({ id: objectId }),
})
