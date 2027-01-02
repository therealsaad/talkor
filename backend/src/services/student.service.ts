import { FilterQuery, Types, type ClientSession } from 'mongoose'
import { Student, IStudent } from '../models/Student'
import { hashPassword, comparePassword } from '../utils/password'
import { newUniquePin, pinLookup as lookupPin, pinLookupCandidates, pinLookupKeyVersion, studentPinHealth, PIN_LOOKUP_FORMAT } from '../utils/student-pin'
import { ApiError } from '../utils/ApiError'
import { logger } from '../utils/logger'
import { Progress } from '../models/Progress'
import { ActivityAttempt } from '../models/ActivityAttempt'
import { Teacher } from '../models/Teacher'
import { activeLevelCountsByGrade } from './curriculum-level-counts'
import { assertTeacherAssignedToStudentClass, teacherStudentFilter } from './teacher-student-access.service'
import { KGClassAssignment } from '../models/KGClassAssignment'
import { SchoolAuditEvent } from '../models/SchoolAuditEvent'
import { assertKGClassLock, withKGClassLock } from './kg-class-assignment.service'
import { randomUUID } from 'node:crypto'
import type { ClassDivision } from '../constants/class-division'

type StudentTeacherScope = Awaited<ReturnType<typeof teacherStudentFilter>>

async function withTeacherStudentScope<T>(
  schoolId: string,
  teacherId: string,
  operation: (scope: StudentTeacherScope, session?: ClientSession) => Promise<T>,
) {
  const initialScope = await teacherStudentFilter(schoolId, teacherId)
  if (!('className' in initialScope) || initialScope.className !== 'KG-A') {
    return operation(initialScope)
  }
  return withKGClassLock(schoolId, async (_assignment, _lockToken, session) =>
    operation(await teacherStudentFilter(schoolId, teacherId, session), session))
}

function isPinLookupConflict(error: unknown) {
  if (typeof error !== 'object' || error === null || (error as { code?: number }).code !== 11000) return false
  const keyPattern = (error as { keyPattern?: Record<string, unknown> }).keyPattern
  return Boolean(keyPattern && Object.prototype.hasOwnProperty.call(keyPattern, 'pinLookup'))
}

async function assertTeacherInSchool(schoolId: string, teacherId?: string) {
  if (!teacherId) return
  if (!Types.ObjectId.isValid(teacherId)) {
    throw ApiError.badRequest('Choose an active teacher from this school')
  }
  const teacher = await Teacher.findOne({ _id: teacherId, schoolId, status: 'active' })
    .select('teacherScope').lean()
  if (!teacher) throw ApiError.badRequest('Choose an active teacher from this school')
  return teacher.teacherScope === 'KG_A' ? 'KG_A' : 'SCHOOL'
}

async function assertStudentTeacherAssignment(
  schoolId: string,
  grade: number,
  className: string | undefined,
  teacherId: string | undefined,
  division?: ClassDivision,
  session?: ClientSession,
) {
  if (grade === 0) {
    if (className !== 'KG-A') throw ApiError.badRequest('Kindergarten students must be assigned to KG-A')
    if (!teacherId || !Types.ObjectId.isValid(teacherId)) {
      throw ApiError.badRequest('Choose the official active KG-A teacher')
    }

    const teacherQuery = Teacher.findOne({
      _id: teacherId, schoolId, teacherScope: 'KG_A', status: 'active',
    }).select('_id')
    if (session) teacherQuery.session(session)
    const teacher = await teacherQuery.lean()
    if (!teacher) throw ApiError.badRequest('Choose an active dedicated KG-A teacher from this school')

    const primaryQuery = KGClassAssignment.exists({
      schoolId, grade: 0, className: 'KG-A', primaryTeacherId: teacher._id,
    })
    if (session) primaryQuery.session(session)
    const isPrimaryTeacher = await primaryQuery
    if (!isPrimaryTeacher) throw ApiError.forbidden('Only the official KG-A teacher can be assigned to KG-A students')
    return
  }

  if (!teacherId) return
  if (await assertTeacherInSchool(schoolId, teacherId) === 'KG_A') {
    throw ApiError.forbidden('The KG-A teacher can only be assigned to KG-A students')
  }
  await assertTeacherAssignedToStudentClass(schoolId, teacherId, grade, division, className, session)
}

type StudentUpdateInput =
  Partial<Pick<IStudent, 'fullName' | 'rollNumber' | 'grade' | 'className' | 'avatar' | 'avatarType' | 'status'>> & {
    division?: ClassDivision | null
    teacherId?: string | null
  }

function isRollNumberConflict(error: unknown) {
  if (typeof error !== 'object' || error === null || (error as { code?: number }).code !== 11000) return false
  const keyPattern = (error as { keyPattern?: Record<string, unknown> }).keyPattern
  return Boolean(keyPattern && Object.prototype.hasOwnProperty.call(keyPattern, 'rollNumber'))
}

function rollNumberConflict() {
  return ApiError.conflict('A student with this roll number already exists in this class or section')
}

async function createStudentRecord(
  schoolId: string,
  input: {
    fullName: string
    rollNumber: string
    grade: number
    className?: string
    division?: ClassDivision
    teacherId?: string
    avatar?: string
    avatarType: 'BOY' | 'GIRL'
    kgAlphabetPilotEnabled?: boolean
    kgAAddedNotification?: { teacherId: Types.ObjectId; createdAt: Date }
    kgAssignmentHistory?: IStudent['kgAssignmentHistory']
  },
) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const { pin: studentCode, digest: pinLookup } = await newUniquePin()
    const passwordHash = await hashPassword(studentCode)

    try {
      const student = await Student.create({
        schoolId,
        teacherId: input.teacherId,
        fullName: input.fullName,
        rollNumber: input.rollNumber,
        grade: input.grade,
        kgAlphabetPilotEnabled: input.grade === 0 && input.kgAlphabetPilotEnabled === true,
        className: input.className,
        division: input.division,
        avatar: input.avatar,
        avatarType: input.avatarType,
        passwordHash,
        pinLookup,
        pinLookupKeyVersion: pinLookupKeyVersion(),
        kgAAddedNotification: input.kgAAddedNotification,
        kgAssignmentHistory: input.kgAssignmentHistory,
      })
      return { student, studentCode }
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) {
        const keyPattern = 'keyPattern' in error ? error.keyPattern as Record<string, unknown> | undefined : undefined
        if (keyPattern && Object.prototype.hasOwnProperty.call(keyPattern, 'pinLookup')) continue
        if (isRollNumberConflict(error)) throw rollNumberConflict()
      }
      throw error
    }
  }

  throw ApiError.conflict('A unique student PIN could not be issued. Please retry creating the student.')
}

export type StudentCreateResult = Awaited<ReturnType<typeof createStudentRecord>> & {
  assignmentWarning?: string
}

export interface ListStudentsParams {
  schoolId: string
  search?: string
  grade?: number
  className?: string
  division?: ClassDivision
  status?: 'active' | 'inactive'
  page: number
  limit: number
  sort?: string
  teacherId?: string
}

export const StudentService = {
  async list(params: ListStudentsParams) {
    const listWithScope = async (teacherFilter: StudentTeacherScope | { schoolId: string }) => {
    const conditions: FilterQuery<IStudent>[] = [
      teacherFilter,
    ]
    if (params.grade !== undefined) conditions.push({ grade: params.grade })
    if (params.className) conditions.push({ className: params.className })
    if (params.division) conditions.push({ division: params.division })
    if (params.status) conditions.push({ status: params.status })
    if (params.search) {
      const search = params.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      conditions.push({ $or: [
        { fullName: { $regex: search, $options: 'i' } },
        { rollNumber: { $regex: search, $options: 'i' } },
      ] })
    }
    const filter: FilterQuery<IStudent> = { $and: conditions }

    const skip = (params.page - 1) * params.limit
    const sort = ['fullName', '-fullName', 'grade', '-grade', 'rollNumber', '-rollNumber', 'createdAt', '-createdAt'].includes(params.sort || '') ? params.sort! : 'fullName'

    const [students, total] = await Promise.all([
      Student.find(filter).sort(sort).skip(skip).limit(params.limit).lean(),
      Student.countDocuments(filter),
    ])

    const ids = students.map((student) => student._id)
    const [progressDocs, attemptRows, levelCounts] = await Promise.all([
      ids.length ? Progress.find({ studentId: { $in: ids } }).lean() : Promise.resolve([]),
      ids.length ? ActivityAttempt.aggregate<{ _id: Types.ObjectId; averageScore: number; learningTimeMs: number; attemptCount: number }>([
        { $match: { studentId: { $in: ids } } },
        { $group: { _id: '$studentId', averageScore: { $avg: '$score' }, learningTimeMs: { $sum: '$timeTakenMs' }, attemptCount: { $sum: 1 } } },
      ]) : Promise.resolve([]),
      activeLevelCountsByGrade(students.map((student) => student.grade)),
    ])
    const progressByStudent = new Map<string, typeof progressDocs>()
    for (const row of progressDocs) {
      const id = row.studentId.toString()
      progressByStudent.set(id, [...(progressByStudent.get(id) || []), row])
    }
    const attemptsByStudent = new Map(attemptRows.map((row) => [row._id.toString(), row]))

    return {
      students: students.map((student) => {
        const id = student._id.toString()
        const docs = progressByStudent.get(id) || []
        const attempts = attemptsByStudent.get(id)
        return {
          ...student,
          id,
          progress: {
            accuracy: attempts ? Math.round(attempts.averageScore) : 0,
            attemptCount: attempts?.attemptCount || 0,
            completedLevels: docs.reduce((sum, doc) => sum + doc.levels.filter((level) => level.status === 'completed').length, 0),
            totalLevels: levelCounts.get(student.grade) || 0,
            completedLessons: docs.reduce((sum, doc) => sum + doc.levels.reduce((count, level) => count + level.lessons.filter((lesson) => lesson.completed).length, 0), 0),
            completedActivities: docs.reduce((sum, doc) => sum + doc.levels.reduce((count, level) => count + level.lessons.reduce((items, lesson) => items + lesson.completedActivityIds.length, 0), 0), 0),
            totalXp: docs.reduce((sum, doc) => sum + doc.xp, 0),
            learningTimeMinutes: Math.round((attempts?.learningTimeMs || 0) / 60000),
            streak: Math.max(0, ...docs.map((doc) => doc.streak || 0)),
          },
        }
      }),
      total,
    }
    }

    return params.teacherId
      ? withTeacherStudentScope(params.schoolId, params.teacherId, listWithScope)
      : listWithScope({ schoolId: params.schoolId })
  },

  async getById(schoolId: string, id: string, teacherId?: string) {
    const getStudent = async (teacherFilter: StudentTeacherScope | { schoolId: string }) => {
      const student = await Student.findOne({ $and: [{ _id: id }, teacherFilter] })
      if (!student) throw ApiError.notFound('Student not found')
      return student
    }
    return teacherId
      ? withTeacherStudentScope(schoolId, teacherId, getStudent)
      : getStudent({ schoolId })
  },

  async create(schoolId: string, input: { fullName: string; rollNumber: string; grade: number; className?: string; division?: ClassDivision; teacherId?: string; avatar?: string; avatarType: 'BOY' | 'GIRL'; kgAlphabetPilotEnabled?: boolean }, actorId = schoolId): Promise<StudentCreateResult> {
    if (input.grade === 0 && input.className?.trim() !== 'KG-A') {
      throw ApiError.badRequest('Kindergarten students must be assigned to KG-A')
    }
    if (input.grade === 0 && input.division !== undefined) {
      throw ApiError.badRequest('Kindergarten students cannot be assigned to a division')
    }
    const isKGAStudent = input.grade === 0
    if (isKGAStudent) {
      for (let attempt = 0; attempt < 5; attempt++) {
        const { pin: studentCode, digest: pinLookup } = await newUniquePin()
        const passwordHash = await hashPassword(studentCode)
        try {
          return await withKGClassLock(schoolId, async (assignment, lockToken, session) => {
            if (assignment.activeMigration) {
              throw ApiError.conflict('KG-A roster migration is pending. Retry registration after it completes.')
            }
            let primaryTeacher = assignment.primaryTeacherId
              ? await Teacher.findOne({
                _id: assignment.primaryTeacherId, schoolId, teacherScope: 'KG_A', status: 'active',
              }).select('_id').session(session).lean()
              : null
            if (!primaryTeacher) {
              const eligible = await Teacher.find({
                schoolId, teacherScope: 'KG_A', status: 'active',
              }).select('_id').session(session).lean()
              if (eligible.length === 1) {
                primaryTeacher = eligible[0]
                assignment.primaryTeacherId = primaryTeacher._id
                assignment.assignmentRevision = (assignment.assignmentRevision || 0) + 1
                await assignment.save({ session })
              }
            }
            const teacherId = primaryTeacher?._id.toString()
            if (!teacherId) throw ApiError.conflict('Assign an active KG-A teacher before creating Kindergarten students')
            if (input.teacherId && input.teacherId !== teacherId) {
              throw ApiError.forbidden('KG-A students must be assigned to the official KG-A teacher')
            }
            await assertKGClassLock(assignment._id, lockToken, session)
            await assertStudentTeacherAssignment(schoolId, 0, 'KG-A', teacherId, undefined, session)

            const eventKey = `kg-a-auto-assignment:${randomUUID()}`
            const assignedAt = new Date()
            const [student] = await Student.create([{
              schoolId,
              teacherId: primaryTeacher!._id,
              fullName: input.fullName,
              rollNumber: input.rollNumber,
              grade: 0,
              className: 'KG-A',
              kgAlphabetPilotEnabled: input.kgAlphabetPilotEnabled === true,
              avatar: input.avatar,
              avatarType: input.avatarType,
              passwordHash,
              pinLookup,
              pinLookupKeyVersion: pinLookupKeyVersion(),
              kgAAddedNotification: { teacherId: primaryTeacher!._id, createdAt: assignedAt },
              kgAssignmentHistory: [{
                eventKey,
                action: 'auto_assigned',
                teacherId: primaryTeacher!._id,
                actorId: new Types.ObjectId(actorId),
                createdAt: assignedAt,
              }],
            }], { session })
            await assertKGClassLock(assignment._id, lockToken, session)
            await SchoolAuditEvent.create([{
              schoolId,
              actorId: new Types.ObjectId(actorId),
              action: 'kg_student_auto_assigned',
              eventKey,
              teacherId: primaryTeacher!._id,
              studentId: student._id,
            }], { session })
            return { student, studentCode }
          })
        } catch (error) {
          if (isPinLookupConflict(error)) continue
          if (isRollNumberConflict(error)) throw rollNumberConflict()
          throw error
        }
      }
      throw ApiError.conflict('A unique student PIN could not be issued. Please retry creating the student.')
    }

    await assertStudentTeacherAssignment(schoolId, input.grade, input.className, input.teacherId, input.division)
    return createStudentRecord(schoolId, input)
  },

  async update(schoolId: string, id: string, updates: StudentUpdateInput, teacherId?: string) {
    if (teacherId && updates.teacherId !== undefined) throw ApiError.forbidden('Teachers cannot reassign students')
    if (teacherId && updates.division !== undefined) throw ApiError.forbidden('Only a school administrator can assign a student division')
    let scope = teacherId ? await teacherStudentFilter(schoolId, teacherId) : { schoolId }
    const updateUnderCurrentScope = async (session?: ClientSession) => {
      const currentQuery = Student.findOne({ $and: [{ _id: id, schoolId }, scope] })
        .select('grade className division teacherId')
      if (session) currentQuery.session(session)
      const current = await currentQuery.lean()
      if (!current) throw ApiError.notFound('Student not found')

      const isKGATeacher = 'className' in scope && scope.className === 'KG-A'
      if (teacherId && isKGATeacher && (
        (updates.grade !== undefined && updates.grade !== 0) ||
        (updates.className !== undefined && updates.className.trim() !== 'KG-A')
      )) throw ApiError.forbidden('KG-A teachers cannot move students outside KG-A')
      if (teacherId && !isKGATeacher && updates.grade === 0) {
        throw ApiError.forbidden('Regular teachers cannot assign students to Kindergarten')
      }

      const nextGrade = updates.grade ?? current.grade
      const nextClassName = updates.className ?? current.className
      const normalizedUpdates = { ...updates }
      const currentDivision = current.division || undefined
      const nextDivision = nextGrade === 0
        ? undefined
        : updates.division === undefined
          ? currentDivision
          : updates.division || undefined
      const currentTeacherId = current.teacherId?.toString()
      const nextTeacherId = updates.teacherId === undefined
        ? currentTeacherId
        : updates.teacherId || undefined
      if (nextGrade === 0 && updates.division != null) {
        throw ApiError.badRequest('Kindergarten students cannot be assigned to a division')
      }
      if (nextGrade === 0 && current.grade !== 0) normalizedUpdates.division = null
      const assignmentChanged =
        (updates.grade !== undefined && updates.grade !== current.grade) ||
        (updates.className !== undefined && updates.className.trim() !== current.className) ||
        nextDivision !== currentDivision ||
        nextTeacherId !== currentTeacherId
      if (assignmentChanged) {
        if (nextGrade === 0 && nextClassName?.trim() === 'KG-A') normalizedUpdates.className = 'KG-A'
        const studentScopeChanged = nextGrade !== current.grade || nextDivision !== currentDivision ||
          (nextClassName || '').trim() !== (current.className || '')
        if (nextGrade === 0 || studentScopeChanged || nextTeacherId !== currentTeacherId) {
          await assertStudentTeacherAssignment(
            schoolId,
            nextGrade,
            nextClassName?.trim() === 'KG-A' ? 'KG-A' : nextClassName,
            nextTeacherId,
            nextDivision,
            session,
          )
        } else if (await assertTeacherInSchool(schoolId, nextTeacherId) === 'KG_A') {
          throw ApiError.forbidden('The KG-A teacher can only be assigned to KG-A students')
        }
      }
      if (
        current.grade === 0 &&
        updates.teacherId !== undefined &&
        updates.teacherId?.toString() !== current.teacherId?.toString()
      ) {
        throw ApiError.conflict('Use the KG-A roster migration to change a Grade 0 student assignment.')
      }

      try {
        const studentQuery = Student.findOneAndUpdate(
          { $and: [{ _id: id, schoolId }, scope] },
          normalizedUpdates,
          { new: true, runValidators: true, ...(session ? { session } : {}) },
        )
        const student = await studentQuery
        if (!student) throw ApiError.notFound('Student not found')
        return student
      } catch (error) {
        if (isRollNumberConflict(error)) throw rollNumberConflict()
        throw error
      }
    }

    const initial = await Student.findOne({ $and: [{ _id: id, schoolId }, scope] })
      .select('grade').lean()
    if (!initial) throw ApiError.notFound('Student not found')
    if (initial.grade === 0 || updates.grade === 0) {
      return withKGClassLock(schoolId, async (assignment, _lockToken, session) => {
        if (assignment.activeMigration) {
          throw ApiError.conflict('KG-A roster migration is pending. Retry the student update after it completes.')
        }
        if (teacherId) scope = await teacherStudentFilter(schoolId, teacherId, session)
        return updateUnderCurrentScope(session)
      })
    }
    return updateUnderCurrentScope()
  },

  async deactivate(schoolId: string, id: string, teacherId?: string) {
    const deactivateStudent = async (scope: StudentTeacherScope | { schoolId: string }) => {
      const student = await Student.findOneAndUpdate(
        { $and: [{ _id: id, schoolId }, scope] }, { status: 'inactive' }, { new: true },
      )
      if (!student) throw ApiError.notFound('Student not found')
      return student
    }
    return teacherId
      ? withTeacherStudentScope(schoolId, teacherId, deactivateStudent)
      : deactivateStudent({ schoolId })
  },

  async remove(schoolId: string, id: string, teacherId?: string) {
    const removeStudent = async (scope: StudentTeacherScope | { schoolId: string }) => {
      const result = await Student.deleteOne({ $and: [{ _id: id, schoolId }, scope] })
      if (result.deletedCount === 0) throw ApiError.notFound('Student not found')
    }
    return teacherId
      ? withTeacherStudentScope(schoolId, teacherId, removeStudent)
      : removeStudent({ schoolId })
  },

  async resetCode(schoolId: string, id: string, teacherId?: string) {
    const resetStudentCode = async (scope: StudentTeacherScope | { schoolId: string }, session?: ClientSession) => {
      const filter = { $and: [{ _id: id, schoolId }, scope] }
      const before = await Student.findOne(filter).select('+passwordHash').session(session ?? null)
      if (!before) throw ApiError.notFound('Student not found')
      for (let attempt = 0; attempt < 5; attempt++) {
        const { pin: studentCode, digest: pinLookup } = await newUniquePin()
        if (await comparePassword(studentCode, before.passwordHash)) continue
        const passwordHash = await hashPassword(studentCode)
        try {
          const student = await Student.findOneAndUpdate(
            { $and: [filter, { passwordHash: before.passwordHash }] },
            { $set: { passwordHash, pinLookup, pinLookupKeyVersion: pinLookupKeyVersion() },
              $unset: { studentCode: '' }, $inc: { authVersion: 1 },
              $push: { pinCredentialAudit: { action: 'reset', actorId: teacherId || schoolId,
                actorRole: teacherId ? 'TEACHER' : 'SCHOOL_ADMIN', at: new Date() } } },
            { new: true, session },
          )
          if (!student) throw ApiError.conflict('PIN changed during this request. Review the student before trying again.')
          return { student, studentCode }
        } catch (error) {
          // A uniqueness conflict aborts a Mongo transaction: do not retry it inside that transaction.
          if (!session && isPinLookupConflict(error)) continue
          throw error
        }
      }
      throw ApiError.serviceUnavailable('Unable to allocate a new PIN. No PIN was changed.')
    }
    const result = teacherId
      ? await withTeacherStudentScope(schoolId, teacherId, resetStudentCode)
      : await resetStudentCode({ schoolId })
    logger.info('Student PIN reset', { schoolId, studentId: id, actorId: teacherId || schoolId, actorRole: teacherId ? 'TEACHER' : 'SCHOOL_ADMIN' })
    return result
  },

  /** Read-only credential metadata; never expose the actual lookup or password hash. */
  async pinHealth(schoolId: string, id: string) {
    if (!Types.ObjectId.isValid(id)) throw ApiError.notFound('Student not found')
    const student = await Student.findOne({ _id: id, schoolId })
      .select('status fullName rollNumber grade +pinLookup +pinLookupKeyVersion').lean()
    if (!student) throw ApiError.notFound('Student not found')
    return { status: studentPinHealth(student), student: { id: student._id.toString(), fullName: student.fullName, rollNumber: student.rollNumber, grade: student.grade } }
  },

  /** Paginated active students whose lookup is missing or malformed, within this school only. */
  async pinRecoveryQueue(schoolId: string, page: number) {
    const limit = 50
    const filter: FilterQuery<IStudent> = { schoolId, status: 'active', pinLookup: { $not: PIN_LOOKUP_FORMAT } }
    const [students, total] = await Promise.all([
      Student.find(filter).select('fullName rollNumber grade className status +pinLookup +pinLookupKeyVersion')
        .sort({ fullName: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
      Student.countDocuments(filter),
    ])
    return {
      page, limit, total,
      students: students.map(student => ({
        id: student._id.toString(), fullName: student.fullName, rollNumber: student.rollNumber,
        grade: student.grade, className: student.className, status: studentPinHealth(student),
      })),
    }
  },

  /** School-admin only: a known PIN can regain its lookup without a reset. */
  async repairPin(schoolId: string, id: string, pin: string) {
    if (!/^\d{5}$/.test(pin)) throw ApiError.badRequest('Enter the existing five-digit PIN')
    const student = await Student.findOne({ _id: id, schoolId, status: 'active' })
      .select('+passwordHash +pinLookup +pinLookupKeyVersion')
    if (!student) throw ApiError.notFound('Student not found')
    if (!(await comparePassword(pin, student.passwordHash))) {
      throw ApiError.badRequest('The existing PIN could not be verified. No credential was changed.')
    }
    if (await Student.exists({ _id: { $ne: student._id }, pinLookup: { $in: pinLookupCandidates(pin) } })) {
      throw ApiError.conflict('PIN conflicts with another account. No credential was changed.')
    }
    const digest = lookupPin(pin)
    const version = pinLookupKeyVersion()
    if (student.pinLookup === digest && student.pinLookupKeyVersion === version) return { repaired: false }
    try {
      const result = await Student.updateOne({
        _id: student._id, schoolId, status: 'active', passwordHash: student.passwordHash,
        pinLookup: student.pinLookup ?? null,
      }, {
        $set: { pinLookup: digest, pinLookupKeyVersion: version },
        $push: { pinCredentialAudit: { action: 'repair', actorId: schoolId, actorRole: 'SCHOOL_ADMIN', at: new Date() } },
      })
      if (!result.modifiedCount) throw ApiError.conflict('Student credential changed concurrently. No repair was performed.')
    } catch (error) {
      if (isPinLookupConflict(error)) throw ApiError.conflict('PIN conflicts with another account. No credential was changed.')
      throw error
    }
    logger.info('Student PIN lookup repaired', { schoolId, studentId: id, actorId: schoolId, actorRole: 'SCHOOL_ADMIN' })
    return { repaired: true }
  },
}
