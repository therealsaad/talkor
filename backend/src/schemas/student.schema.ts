import { z } from 'zod'
import { CLASS_DIVISIONS } from '../constants/class-division'

export const createStudentSchema = z.object({
  body: z.object({
    fullName: z.string().trim().min(2).max(100),
    rollNumber: z.string().trim().min(1).max(20),
    grade: z.number().int().min(0).max(10),
    className: z.string().trim().max(20).optional(),
    division: z.enum(CLASS_DIVISIONS).optional(),
    teacherId: z.string().optional(),
    avatar: z.string().optional(),
    avatarType: z.enum(['BOY', 'GIRL']),
    kgAlphabetPilotEnabled: z.boolean().optional(),
  }).refine((value) => value.grade !== 0 || value.division === undefined, {
    message: 'Kindergarten students cannot be assigned to a division',
    path: ['division'],
  }),
})

export const updateStudentSchema = z.object({
  body: z.object({
    fullName: z.string().trim().min(2).max(100).optional(),
    rollNumber: z.string().trim().min(1).max(20).optional(),
    grade: z.number().int().min(0).max(10).optional(),
    className: z.string().trim().max(20).optional(),
    division: z.enum(CLASS_DIVISIONS).nullable().optional(),
    teacherId: z.string().nullable().optional(),
    avatar: z.string().optional(),
    avatarType: z.enum(['BOY', 'GIRL']).optional(),
    status: z.enum(['active', 'inactive']).optional(),
  }),
  params: z.object({ id: z.string() }),
})

export const updateStudentAvatarSchema = z.object({
  body: z.object({
    avatar: z.string().trim().min(1).max(200),
    avatarType: z.enum(['BOY', 'GIRL']),
  }),
})

export const listStudentsQuerySchema = z.object({
  query: z.object({
    search: z.string().optional(),
    grade: z.coerce.number().int().min(0).max(10).optional(),
    className: z.string().optional(),
    division: z.enum(CLASS_DIVISIONS).optional(),
    status: z.enum(['active', 'inactive']).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    sort: z.string().optional(),
  }),
})

export const confirmPinResetSchema = z.object({ body: z.object({ confirmed: z.literal(true) }) })
export const repairPinSchema = z.object({ body: z.object({ pin: z.string().regex(/^\d{5}$/, 'Enter the existing five-digit PIN') }), params: z.object({ id: z.string().regex(/^[a-f0-9]{24}$/i) }) })
