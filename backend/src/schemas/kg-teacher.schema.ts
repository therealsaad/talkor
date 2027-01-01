import { z } from 'zod'

export const kgTeacherInvitationSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().email().max(254),
    contactNumber: z.string().trim().min(1).max(30).optional(),
  }),
})
export const teacherInvitationSchema = z.object({
  body: kgTeacherInvitationSchema.shape.body.extend({
    assignedClasses: z.array(z.object({
      classId: z.string().regex(/^[a-f0-9]{24}$/).optional(),
      grade: z.number().int().min(1).max(10).optional(),
      division: z.enum(['A','B','C','D']).optional(),
    }).refine((item) => Boolean(item.classId || item.grade),
      'Choose a class')).min(1).max(40).optional(),
  }),
})

export const resendKGTeacherInvitationSchema = z.object({
  params: z.object({ teacherId: z.string().regex(/^[a-f0-9]{24}$/i) }),
})

export const activateKGTeacherSchema = z.object({
  body: z.object({
    token: z.string().regex(/^[a-f0-9]{64}$/i),
    password: z.string().min(12).max(128),
  }),
})

export const assignKGTeacherSchema = z.object({
  body: z.object({
    teacherId: z.string().regex(/^[a-f0-9]{24}$/i),
    reassignAssignedStudents: z.boolean().default(false),
    previewToken: z.string().regex(/^[a-f0-9]{64}$/i),
  }),
})

export const kgRosterMigrationPreviewSchema = z.object({
  query: z.object({
    targetTeacherId: z.string().regex(/^[a-f0-9]{24}$/i),
    reassignAssignedStudents: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
  }),
})
