import { createHash, randomBytes } from 'node:crypto'
import { Types } from 'mongoose'
import { Teacher, type ITeacher } from '../models/Teacher'
import { SchoolAuditEvent } from '../models/SchoolAuditEvent'
import { TeacherInvitationEmailService } from './teacher-invitation-email.service'
import { env } from '../config/env'
import { ApiError } from '../utils/ApiError'
import { hashPassword } from '../utils/password'
import { logger } from '../utils/logger'

const INVITATION_TTL_MS = 24 * 60 * 60 * 1000
const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex')

function publicTeacher(teacher: { _id: Types.ObjectId; name: string; email: string; status: string }) {
  return { id: teacher._id.toString(), name: teacher.name, email: teacher.email, status: teacher.status }
}

async function issueInvitation(teacher: InstanceType<typeof Teacher>) {
  TeacherInvitationEmailService.assertConfigured()
  const token = randomBytes(32).toString('hex')
  const updated = await Teacher.findOneAndUpdate(
    { _id: teacher._id, schoolId: teacher.schoolId, teacherScope: teacher.teacherScope, status: 'pending' },
    {
      $set: {
        activationTokenHash: tokenHash(token),
        activationExpiresAt: new Date(Date.now() + INVITATION_TTL_MS),
      },
    },
    { new: true },
  )
  if (!updated) throw ApiError.conflict('This teacher invitation is no longer pending')

  const activationUrl = new URL('/teacher/activate', env.clientUrl)
  activationUrl.hash = token
  await TeacherInvitationEmailService.send({
    name: updated.name,
    email: updated.email,
    activationUrl: activationUrl.toString(),
  })

  return publicTeacher(updated)
}

export const KGTeacherAccountService = {
  async invite(
    schoolId: string,
    actorId: string,
    input: { name: string; email: string; contactNumber?: string },
    teacherScope: 'SCHOOL' | 'KG_A' = 'KG_A',
    assignedClasses?: ITeacher['assignedClasses'],
  ) {
    TeacherInvitationEmailService.assertConfigured()
    const email = input.email.trim().toLowerCase()
    const primary = assignedClasses?.[0]
    const details = primary ? {
      assignedClasses, assignedClassId: primary.classId, assignedGrade: primary.grade,
      assignedClassName: primary.className, contactNumber: input.contactNumber,
    } : input.contactNumber ? { contactNumber: input.contactNumber } : {}
    let teacher = await Teacher.findOne({ schoolId, email })
    if (teacher) {
      if (teacher.teacherScope !== teacherScope || teacher.status !== 'pending') {
        throw ApiError.conflict('A teacher account already exists for this email in this school')
      }
      const updated = await Teacher.findOneAndUpdate(
        { _id: teacher._id, schoolId, teacherScope, status: 'pending' },
        { $set: { name: input.name.trim(), ...details } }, { new: true, runValidators: true },
      )
      if (!updated) throw ApiError.conflict('This teacher invitation is no longer pending')
      teacher = updated
    } else {
      try {
        teacher = await Teacher.create({
          schoolId,
          ...details,
          name: input.name.trim(),
          email,
          teacherScope,
          status: 'pending',
        })
      } catch (error) {
        if (typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) {
          throw ApiError.conflict('A teacher account already exists for this email in this school')
        }
        throw error
      }
      await Teacher.updateOne({ _id: teacher._id }, {
        $set: { invitedBy: new Types.ObjectId(actorId), invitedAt: new Date() },
      })
    }

    const invited = await issueInvitation(teacher)
    const auditAction = teacherScope === 'KG_A' ? 'kg_teacher_invited' : 'teacher_invited'
    const eventKey = `${teacherScope === 'KG_A' ? 'kg-' : ''}teacher-invited:${teacher._id}`
    try {
      await SchoolAuditEvent.updateOne(
        { schoolId, eventKey },
        { $setOnInsert: {
          schoolId, actorId, action: auditAction,
          eventKey, teacherId: teacher._id,
        } },
        { upsert: true },
      )
    } catch (error) {
      logger.error('Teacher invitation audit mirror failed; invitation metadata is saved with the teacher', {
        teacherId: teacher._id.toString(),
        error: error instanceof Error ? error.message : 'Unknown audit persistence error',
      })
    }
    return invited
  },

  async resend(schoolId: string, teacherId: string) {
    if (!Types.ObjectId.isValid(teacherId)) throw ApiError.badRequest('Invalid teacher ID')
    const teacher = await Teacher.findOne({
      _id: teacherId, schoolId, teacherScope: 'KG_A', status: 'pending',
    })
    if (!teacher) throw ApiError.notFound('Pending KG teacher invitation not found')
    return issueInvitation(teacher)
  },

  async activate(token: string, password: string) {
    const hashedPassword = await hashPassword(password)
    const teacher = await Teacher.findOneAndUpdate(
      {
        activationTokenHash: tokenHash(token),
        activationExpiresAt: { $gt: new Date() },
        status: 'pending',
      },
      {
        $set: { status: 'active', passwordHash: hashedPassword, activatedAt: new Date() },
        $unset: { activationTokenHash: 1, activationExpiresAt: 1 },
      },
      { new: true, runValidators: true },
    ).select('_id schoolId name email teacherScope')
    if (!teacher) throw ApiError.badRequest('This setup link is invalid, expired, or already used')

    const auditAction = teacher.teacherScope === 'KG_A' ? 'kg_teacher_activated' : 'teacher_activated'
    const eventKey = `${teacher.teacherScope === 'KG_A' ? 'kg-' : ''}teacher-activated:${teacher._id}`
    try {
      await SchoolAuditEvent.updateOne(
        { schoolId: teacher.schoolId, eventKey },
        { $setOnInsert: {
          schoolId: teacher.schoolId, actorId: teacher._id, action: auditAction,
          eventKey, teacherId: teacher._id,
        } },
        { upsert: true },
      )
    } catch (error) {
      logger.error('Teacher activation audit mirror failed; activation timestamp is saved with the teacher', {
        teacherId: teacher._id.toString(),
        error: error instanceof Error ? error.message : 'Unknown audit persistence error',
      })
    }
    return { activated: true }
  },
}
