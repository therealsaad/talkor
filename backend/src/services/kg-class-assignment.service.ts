import { createHash, randomUUID } from 'node:crypto'
import mongoose, { Types, type ClientSession } from 'mongoose'
import { KGClassAssignment, type IKGClassAssignment } from '../models/KGClassAssignment'
import { SchoolAuditEvent } from '../models/SchoolAuditEvent'
import { Student, type IStudent } from '../models/Student'
import { Teacher } from '../models/Teacher'
import { ApiError } from '../utils/ApiError'
import { logger } from '../utils/logger'

const classFilter = (schoolId: string) => ({ schoolId, grade: 0 as const, className: 'KG-A' as const })
const gradeZeroFilter = (schoolId: string) => ({ schoolId, grade: 0 as const })

type RosterStudent = Pick<IStudent, '_id' | 'fullName' | 'rollNumber' | 'status' | 'createdAt' | 'grade' | 'className' | 'teacherId' | 'kgAssignmentHistory'>
type RosterAssignment = Pick<IKGClassAssignment, '_id' | 'primaryTeacherId' | 'assignmentRevision' | 'assignmentHistory' | 'lastRosterSync' | 'activeMigration'>
type RosterSnapshot = {
  assignment: RosterAssignment | null
  students: RosterStudent[]
  teachersById: Map<string, { _id: Types.ObjectId; name: string }>
}

async function ensureClassRecord(schoolId: string) {
  const filter = classFilter(schoolId)
  try {
    const assignment = await KGClassAssignment.findOneAndUpdate(
      filter,
      { $setOnInsert: filter },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    )
    if (!assignment) throw ApiError.internal('Unable to load the KG-A class assignment')
    return assignment
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) {
      const assignment = await KGClassAssignment.findOne(filter)
      if (assignment) return assignment
    }
    throw error
  }
}

export async function withKGClassLock<T>(
  schoolId: string,
  operation: (assignment: IKGClassAssignment, lockToken: string, session: ClientSession) => Promise<T>,
): Promise<T> {
  const row = await ensureClassRecord(schoolId)
  const session = await mongoose.startSession()
  let result!: T
  let completed = false
  try {
    await session.withTransaction(async () => {
      const lockToken = randomUUID()
      const now = new Date()
      const locked = await KGClassAssignment.findOneAndUpdate(
        {
          _id: row._id,
          $or: [
            { lockToken: { $exists: false } },
            { lockExpiresAt: { $lte: now } },
          ],
        },
        { $set: { lockToken }, $unset: { lockExpiresAt: 1 }, $inc: { lockFence: 1 } },
        { new: true, session },
      )
      if (!locked) throw ApiError.conflict('KG-A is being updated. Please retry shortly.')

      result = await operation(locked, lockToken, session)
      await assertKGClassLock(locked._id, lockToken, session)
      const released = await KGClassAssignment.updateOne(
        { _id: locked._id, lockToken },
        { $unset: { lockToken: 1, lockExpiresAt: 1 }, $inc: { lockFence: 1 } },
        { session },
      )
      if (released.modifiedCount !== 1) throw ApiError.conflict('KG-A assignment ownership changed. Retry the operation.')
      completed = true
    }, {
      readPreference: 'primary',
      readConcern: { level: 'snapshot' },
      writeConcern: { w: 'majority' },
    })
    if (!completed) throw ApiError.internal('KG-A assignment transaction did not complete')
    return result
  } catch (error) {
    if (isTransactionUnsupported(error)) {
      throw ApiError.serviceUnavailable('KG-A assignment changes require the configured MongoDB replica set to support transactions')
    }
    throw error
  } finally {
    await session.endSession()
  }
}

function isTransactionUnsupported(error: unknown) {
  if (typeof error !== 'object' || error === null) return false
  const value = error as { code?: number; message?: string }
  return value.code === 20 || /transactions are not supported|transaction numbers are only allowed/i.test(value.message || '')
}

export async function assertKGClassLock(
  assignmentId: Types.ObjectId,
  lockToken: string,
  session: ClientSession,
) {
  const result = await KGClassAssignment.updateOne(
    { _id: assignmentId, lockToken },
    { $inc: { lockFence: 1 } },
    { session },
  )
  if (result.modifiedCount !== 1) throw ApiError.conflict('KG-A assignment ownership was lost. Retry the operation.')
}

async function readRoster(schoolId: string, session?: ClientSession): Promise<RosterSnapshot> {
  const assignmentQuery = KGClassAssignment.findOne(classFilter(schoolId))
  const studentQuery = Student.find(gradeZeroFilter(schoolId))
    .select('_id fullName rollNumber status createdAt grade className teacherId')
    .select('+kgAssignmentHistory')
    .sort({ rollNumber: 1, _id: 1 })
  if (session) {
    assignmentQuery.session(session)
    studentQuery.session(session)
  }
  let assignment: RosterAssignment | null
  let students: RosterStudent[]
  if (session) {
    assignment = await assignmentQuery.lean<RosterAssignment | null>()
    students = await studentQuery.lean<RosterStudent[]>()
  } else {
    const snapshot = await Promise.all([
      assignmentQuery.lean<RosterAssignment | null>(),
      studentQuery.lean<RosterStudent[]>(),
    ])
    assignment = snapshot[0]
    students = snapshot[1]
  }
  const assignedTeacherIds = [...new Set(students
    .map((student) => student.teacherId?.toString())
    .filter((id): id is string => Boolean(id)))]
  const teacherQuery = assignedTeacherIds.length
    ? Teacher.find({ schoolId, _id: { $in: assignedTeacherIds } })
      .select('name email status teacherScope')
    : null
  if (teacherQuery && session) teacherQuery.session(session)
  const teachers = teacherQuery ? await teacherQuery.lean() : []
  const teachersById = new Map(teachers.map((teacher) => [
    teacher._id.toString(),
    { _id: teacher._id, name: teacher.name },
  ]))
  return { assignment, students, teachersById }
}

function studentView(student: RosterStudent, teacherName?: string, primaryTeacherId?: string) {
  return {
    id: student._id.toString(),
    fullName: student.fullName,
    rollNumber: student.rollNumber,
    status: student.status,
    createdAt: student.createdAt,
    className: student.className || null,
    teacherId: student.teacherId?.toString() || null,
    teacherName: teacherName || null,
    assignedToPrimaryTeacher: Boolean(primaryTeacherId && student.teacherId?.toString() === primaryTeacherId),
  }
}

function migrationPreview(
  schoolId: string,
  targetTeacherId: string,
  reassignAssignedStudents: boolean,
  roster: Awaited<ReturnType<typeof readRoster>>,
) {
  const primaryTeacherId = roster.assignment?.primaryTeacherId?.toString()
  const officialTeacherIds = new Set<string>()
  if (primaryTeacherId) officialTeacherIds.add(primaryTeacherId)
  for (const history of roster.assignment?.assignmentHistory || []) {
    officialTeacherIds.add(history.teacherId.toString())
    if (history.previousTeacherId) officialTeacherIds.add(history.previousTeacherId.toString())
  }

  const validStudents = roster.students.filter((student) => student.className === 'KG-A')
  const classInvalid = roster.students.filter((student) => student.className !== 'KG-A')
  const invalidRecords = [
    ...classInvalid.map((student) => ({
      ...studentView(student),
      reason: 'Grade 0 record is not in KG-A',
    })),
    ...validStudents
      .filter((student) => student.teacherId && !roster.teachersById.has(student.teacherId.toString()))
      .map((student) => ({
        ...studentView(student),
        reason: 'Assigned teacher does not belong to this school or no longer exists',
      })),
  ]
  const migratableStudents = validStudents.filter((student) =>
    !student.teacherId || roster.teachersById.has(student.teacherId.toString()))
  const alreadyAssignedStudents = migratableStudents.filter((student) =>
    student.teacherId?.toString() === targetTeacherId)
  const unassignedStudents = migratableStudents.filter((student) => !student.teacherId)
  const assignedElsewhereStudents = migratableStudents.filter((student) =>
    Boolean(student.teacherId && student.teacherId.toString() !== targetTeacherId))
  const automaticallyTransferable = assignedElsewhereStudents.filter((student) =>
    !reassignAssignedStudents && officialTeacherIds.has(student.teacherId!.toString()))
  const plannedStudents = [
    ...unassignedStudents,
    ...(reassignAssignedStudents
      ? assignedElsewhereStudents
      : automaticallyTransferable),
  ]
  const stateFingerprint = rosterStateFingerprint(schoolId, roster)
  const previewFingerprint = JSON.stringify({
    stateFingerprint,
    targetTeacherId,
    reassignAssignedStudents,
  })

  return {
    class: { grade: 0 as const, className: 'KG-A' as const },
    assignmentRevision: roster.assignment?.assignmentRevision || 0,
    currentTeacherId: primaryTeacherId || null,
    targetTeacherId,
    reassignAssignedStudents,
    totalStudents: validStudents.length,
    alreadyAssignedCount: alreadyAssignedStudents.length,
    unassignedCount: unassignedStudents.length,
    assignedElsewhereCount: assignedElsewhereStudents.length,
    invalidRecordCount: invalidRecords.length,
    plannedCount: plannedStudents.length,
    students: validStudents.map((student) =>
      studentView(student, student.teacherId ? roster.teachersById.get(student.teacherId.toString())?.name : undefined, targetTeacherId)),
    plannedStudents: plannedStudents.map((student) =>
      studentView(student, student.teacherId ? roster.teachersById.get(student.teacherId.toString())?.name : undefined, targetTeacherId)),
    assignedElsewhereStudents: assignedElsewhereStudents.map((student) =>
      studentView(student, student.teacherId ? roster.teachersById.get(student.teacherId.toString())?.name : undefined, targetTeacherId)),
    invalidRecords,
    previewToken: createHash('sha256').update(previewFingerprint).digest('hex'),
  }
}

function rosterStateFingerprint(
  schoolId: string,
  roster: Awaited<ReturnType<typeof readRoster>>,
) {
  const assignment = roster.assignment
  const primaryTeacherId = assignment?.primaryTeacherId?.toString() || null
  return createHash('sha256').update(JSON.stringify({
    schoolId,
    assignmentRevision: assignment?.assignmentRevision || 0,
    primaryTeacherId,
    students: roster.students.map((student) => ({
      id: student._id.toString(),
      fullName: student.fullName,
      rollNumber: student.rollNumber,
      className: student.className || null,
      teacherId: student.teacherId?.toString() || null,
      teacherExistsInSchool: !student.teacherId || roster.teachersById.has(student.teacherId.toString()),
    })),
  })).digest('hex')
}

async function assertActiveKGTeacher(schoolId: string, teacherId: string, session?: ClientSession) {
  const query = Teacher.findOne({
    _id: teacherId, schoolId, teacherScope: 'KG_A', status: 'active',
  }).select('_id name email status')
  if (session) query.session(session)
  const teacher = await query.lean()
  if (!teacher) throw ApiError.badRequest('Choose an active dedicated KG-A teacher from this school')
  return teacher
}

async function writeStudentAssignment(
  schoolId: string,
  actorId: string,
  student: RosterStudent,
  teacherId: Types.ObjectId,
  assignmentId: Types.ObjectId,
  assignmentRevision: number,
  lockToken: string,
  session: ClientSession,
) {
  await assertKGClassLock(assignmentId, lockToken, session)
  const previousTeacherId = student.teacherId?.toString()
  const eventKey = `kg-a-roster-sync:${assignmentId}:${assignmentRevision}:${student._id}:${teacherId}`
  const filter = {
    _id: student._id,
    ...classFilter(schoolId),
    teacherId: student.teacherId || null,
    'kgAssignmentHistory.eventKey': { $ne: eventKey },
  }
  const updated = await Student.updateOne(filter, {
    $set: { teacherId },
    $push: {
      kgAssignmentHistory: {
        eventKey,
        action: 'roster_migrated',
        teacherId,
        ...(previousTeacherId ? { previousTeacherId: new Types.ObjectId(previousTeacherId) } : {}),
        actorId: new Types.ObjectId(actorId),
        createdAt: new Date(),
      },
    },
  }, { session })
  if (updated.modifiedCount !== 1) {
    throw ApiError.conflict('A KG-A student assignment changed during the operation. Preview the roster again before retrying.')
  }
  const previous = previousTeacherId ? new Types.ObjectId(previousTeacherId) : undefined
  try {
    await SchoolAuditEvent.updateOne(
      { schoolId, eventKey },
      {
        $setOnInsert: {
          schoolId,
          actorId: new Types.ObjectId(actorId),
          action: 'kg_student_assignment_migrated',
          eventKey,
          teacherId,
          studentId: student._id,
          ...(previous ? { previousTeacherId: previous } : {}),
        },
      },
      { upsert: true, session },
    )
  } catch (error) {
    logger.error('KG-A student assignment transaction failed while persisting its audit mirror', {
      studentId: student._id.toString(),
      eventKey,
      error: error instanceof Error ? error.message : 'Unknown audit persistence error',
    })
    throw ApiError.internal('KG-A assignment could not be committed because its audit event could not be recorded. Retry the operation.')
  }
}

async function mirrorStudentAssignmentHistory(
  schoolId: string,
  assignmentId: Types.ObjectId,
  lockToken: string,
  session: ClientSession,
  students: RosterStudent[],
) {
  for (const student of students) {
    for (const history of student.kgAssignmentHistory || []) {
      await assertKGClassLock(assignmentId, lockToken, session)
      try {
        await SchoolAuditEvent.updateOne(
          { schoolId, eventKey: history.eventKey },
          {
            $setOnInsert: {
              schoolId,
              actorId: history.actorId,
              action: history.action === 'auto_assigned'
                ? 'kg_student_auto_assigned'
                : 'kg_student_assignment_migrated',
              eventKey: history.eventKey,
              teacherId: history.teacherId,
              studentId: student._id,
              ...(history.previousTeacherId ? { previousTeacherId: history.previousTeacherId } : {}),
            },
          },
          { upsert: true, session },
        )
      } catch (error) {
        logger.error('KG-A student assignment audit repair failed', {
          studentId: student._id.toString(),
          eventKey: history.eventKey,
          error: error instanceof Error ? error.message : 'Unknown audit persistence error',
        })
        throw ApiError.internal('KG-A assignment history exists, but an audit event could not be repaired. Retry reconciliation.')
      }
    }
  }
}

async function mirrorClassAssignmentHistory(
  schoolId: string,
  assignment: IKGClassAssignment,
  lockToken: string,
  session: ClientSession,
) {
  for (const history of assignment.assignmentHistory) {
    await assertKGClassLock(assignment._id, lockToken, session)
    const eventKey = history.eventKey
    try {
      await SchoolAuditEvent.updateOne(
        { schoolId, eventKey },
        {
          $setOnInsert: {
            schoolId,
            actorId: history.actorId,
            action: 'kg_class_teacher_changed',
            eventKey,
            teacherId: history.teacherId,
            ...(history.previousTeacherId ? { previousTeacherId: history.previousTeacherId } : {}),
          },
        },
        { upsert: true, session },
      )
    } catch (error) {
      logger.error('KG-A class assignment audit repair failed', {
        schoolId,
        eventKey,
        error: error instanceof Error ? error.message : 'Unknown audit persistence error',
      })
      throw ApiError.internal('The KG-A teacher assignment could not be committed because its audit event could not be recorded. Retry the operation.')
    }
  }
}

export const KGClassAssignmentService = {
  async adminView(schoolId: string) {
    const roster = await readRoster(schoolId)
    const assignment = roster.assignment
    const currentTeacher = assignment?.primaryTeacherId
      ? await Teacher.findOne({ _id: assignment.primaryTeacherId, schoolId })
        .select('name email status teacherScope').lean()
      : null
    const kgTeachers = await Teacher.find({ schoolId, teacherScope: 'KG_A' })
      .select('name email status teacherScope createdAt').sort({ name: 1 }).lean()
    const [history] = await Promise.all([
      SchoolAuditEvent.find({
        schoolId,
        action: { $in: ['kg_teacher_invited', 'kg_teacher_activated', 'kg_class_teacher_changed', 'kg_student_auto_assigned', 'kg_student_assignment_migrated'] },
      }).select('action actorId teacherId previousTeacherId studentId createdAt').sort({ createdAt: -1 }).limit(50).lean(),
    ])
    const primaryTeacher = currentTeacher
      ? { id: currentTeacher._id.toString(), name: currentTeacher.name, email: currentTeacher.email, status: currentTeacher.status }
      : null
    const assignmentStatus = !assignment?.primaryTeacherId
      ? 'pending_confirmation'
      : currentTeacher?.status === 'active' && currentTeacher.teacherScope === 'KG_A'
        ? 'assigned'
        : 'teacher_unavailable'
    const students = roster.students.filter((student) => student.className === 'KG-A')
    const invalidRecords = migrationPreview(schoolId, assignment?.primaryTeacherId?.toString() || '', false, roster).invalidRecords

    const auditHistory = [
      ...history.map((event) => ({
        id: event._id.toString(), action: event.action, actorId: event.actorId.toString(),
        teacherId: event.teacherId?.toString() || null,
        previousTeacherId: event.previousTeacherId?.toString() || null,
        studentId: event.studentId?.toString() || null,
        createdAt: event.createdAt,
      })),
      ...(assignment?.assignmentHistory || []).map((event) => ({
        id: event.eventKey, action: 'kg_class_teacher_changed',
        actorId: event.actorId.toString(), teacherId: event.teacherId.toString(),
        previousTeacherId: event.previousTeacherId?.toString() || null,
        studentId: null, createdAt: event.assignedAt,
      })),
      ...students.flatMap((student) => (student.kgAssignmentHistory || []).map((event) => ({
        id: event.eventKey,
        action: event.action === 'auto_assigned' ? 'kg_student_auto_assigned' : 'kg_student_assignment_migrated',
        actorId: event.actorId.toString(), teacherId: event.teacherId.toString(),
        previousTeacherId: event.previousTeacherId?.toString() || null,
        studentId: student._id.toString(), createdAt: event.createdAt,
      }))),
    ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, 50)

    const primaryTeacherId = assignment?.primaryTeacherId?.toString()
    const synchronizedStudentCount = students.filter((student) =>
      Boolean(primaryTeacherId && student.teacherId?.toString() === primaryTeacherId)).length
    return {
      class: { grade: 0, className: 'KG-A' },
      assignmentStatus,
      assignmentRevision: assignment?.assignmentRevision || 0,
      primaryTeacher,
      teachers: kgTeachers.map((teacher) => ({
        id: teacher._id.toString(), name: teacher.name, email: teacher.email,
        status: teacher.status, scope: teacher.teacherScope, createdAt: teacher.createdAt,
      })),
      students: students.map((student) => studentView(
        student,
        student.teacherId ? roster.teachersById.get(student.teacherId.toString())?.name : undefined,
        primaryTeacherId,
      )),
      studentCount: students.length,
      synchronizedStudentCount,
      invalidRecords,
      invalidRecordCount: invalidRecords.length,
      migrationRecovery: assignment?.activeMigration ? {
        targetTeacherId: assignment.activeMigration.targetTeacherId.toString(),
        reassignAssignedStudents: assignment.activeMigration.reassignAssignedStudents,
        plannedCount: assignment.activeMigration.plannedStudentIds.length,
        completedCount: assignment.activeMigration.completedStudentIds.length,
        pendingCount: assignment.activeMigration.pendingStudentIds.length,
        startedAt: assignment.activeMigration.startedAt,
      } : null,
      history: auditHistory,
    }
  },

  async previewRoster(schoolId: string, targetTeacherId: string, reassignAssignedStudents: boolean) {
    if (!Types.ObjectId.isValid(targetTeacherId)) throw ApiError.badRequest('Select a valid KG teacher')
    await assertActiveKGTeacher(schoolId, targetTeacherId)
    return migrationPreview(schoolId, targetTeacherId, reassignAssignedStudents, await readRoster(schoolId))
  },

  async assignPrimaryTeacher(
    schoolId: string,
    actorId: string,
    teacherId: string,
    reassignAssignedStudents: boolean,
    previewToken: string,
  ) {
    if (!Types.ObjectId.isValid(teacherId)) throw ApiError.badRequest('Select a valid KG teacher')
    const preparation = await withKGClassLock(schoolId, async (assignment, lockToken, session) => {
      const teacher = await assertActiveKGTeacher(schoolId, teacherId, session)
      const previousSync = assignment.lastRosterSync
      const roster = await readRoster(schoolId, session)
      const currentFingerprint = rosterStateFingerprint(schoolId, roster)
      if (
        previousSync?.previewToken === previewToken &&
        previousSync.targetTeacherId.toString() === teacherId &&
        previousSync.reassignAssignedStudents === reassignAssignedStudents &&
        previousSync.assignmentRevision === assignment.assignmentRevision
      ) {
        if (previousSync.resultFingerprint !== currentFingerprint) {
          throw ApiError.conflict('KG-A roster changed after this preview was applied. Generate a new preview.')
        }
        return {
          mode: 'replay' as const,
          migration: {
            applied: true,
            targetTeacherId: teacherId,
            assignedCount: previousSync.assignedCount,
            alreadyAssignedCount: previousSync.alreadyAssignedCount,
            skippedAssignedElsewhereCount: previousSync.skippedAssignedElsewhereCount,
            invalidRecordCount: previousSync.invalidRecordCount,
          },
        }
      }
      const preview = migrationPreview(schoolId, teacherId, reassignAssignedStudents, roster)
      if (preview.previewToken !== previewToken) {
        throw ApiError.conflict('KG-A roster changed after preview. Review the refreshed preview before applying.')
      }
      const activeMigration = assignment.activeMigration
      if (
        activeMigration &&
        activeMigration.previewToken === previewToken &&
        activeMigration.targetTeacherId.toString() === teacherId &&
        activeMigration.reassignAssignedStudents === reassignAssignedStudents &&
        activeMigration.assignmentRevision === assignment.assignmentRevision
      ) {
        return { mode: 'resume' as const }
      }

      await assertKGClassLock(assignment._id, lockToken, session)
      const plannedStudentIds = preview.plannedStudents.map((student) => new Types.ObjectId(student.id))
      const planned = await KGClassAssignment.updateOne(
        { _id: assignment._id, lockToken },
        {
          $set: {
            activeMigration: {
              previewToken,
              targetTeacherId: teacher._id,
              reassignAssignedStudents,
              assignmentRevision: assignment.assignmentRevision,
              plannedStudentIds,
              completedStudentIds: [],
              pendingStudentIds: plannedStudentIds,
              startedAt: new Date(),
            },
          },
        },
        { session },
      )
      if (planned.modifiedCount !== 1) throw ApiError.conflict('KG-A assignment ownership changed. Retry the operation.')
      return { mode: 'apply' as const }
    })

    if (preparation.mode === 'replay') {
      return { ...await this.adminView(schoolId), migration: preparation.migration }
    }

    const outcome = await withKGClassLock(schoolId, async (assignment, lockToken, session) => {
      const activeMigration = assignment.activeMigration
      if (
        !activeMigration ||
        activeMigration.previewToken !== previewToken ||
        activeMigration.targetTeacherId.toString() !== teacherId ||
        activeMigration.reassignAssignedStudents !== reassignAssignedStudents
      ) {
        throw ApiError.conflict('KG-A migration plan changed. Generate a fresh preview and retry.')
      }
      const teacher = await assertActiveKGTeacher(schoolId, teacherId, session)
      const currentRoster = await readRoster(schoolId, session)
      const currentPreview = migrationPreview(schoolId, teacherId, reassignAssignedStudents, currentRoster)
      if (currentPreview.previewToken !== previewToken) {
        await assertKGClassLock(assignment._id, lockToken, session)
        const cleared = await KGClassAssignment.updateOne(
          { _id: assignment._id, lockToken, 'activeMigration.previewToken': previewToken },
          { $unset: { activeMigration: 1 } },
          { session },
        )
        if (cleared.modifiedCount !== 1) throw ApiError.conflict('KG-A migration plan changed. Retry the operation.')
        return { stale: true as const }
      }

      let updatedAssignment = assignment
      const previousTeacherId = assignment.primaryTeacherId?.toString()
      if (previousTeacherId !== teacherId) {
        await assertKGClassLock(assignment._id, lockToken, session)
        const nextRevision = assignment.assignmentRevision + 1
        const eventKey = `kg-class-teacher:${nextRevision}`
        const updated = await KGClassAssignment.findOneAndUpdate(
          { _id: assignment._id, lockToken, 'activeMigration.previewToken': previewToken },
          {
            $set: { primaryTeacherId: teacher._id, assignmentRevision: nextRevision },
            $push: {
              assignmentHistory: {
                eventKey,
                teacherId: teacher._id,
                ...(previousTeacherId ? { previousTeacherId: new Types.ObjectId(previousTeacherId) } : {}),
                actorId: new Types.ObjectId(actorId),
                assignedAt: new Date(),
              },
            },
          },
          { new: true, runValidators: true, session },
        )
        if (!updated) throw ApiError.conflict('KG-A assignment changed. Please preview again.')
        updatedAssignment = updated
      }

      const activeRoster = await readRoster(schoolId, session)
      await mirrorClassAssignmentHistory(schoolId, updatedAssignment, lockToken, session)
      await mirrorStudentAssignmentHistory(schoolId, updatedAssignment._id, lockToken, session, activeRoster.students)
      for (const studentId of activeMigration.pendingStudentIds) {
        const rosterStudent = activeRoster.students.find((row) => row._id.toString() === studentId.toString())
        if (!rosterStudent) throw ApiError.conflict('A KG-A student changed during the operation. Preview the roster again.')
        await writeStudentAssignment(
          schoolId, actorId, rosterStudent, teacher._id, updatedAssignment._id,
          updatedAssignment.assignmentRevision, lockToken, session,
        )
      }

      const skippedAssignedElsewhereCount = reassignAssignedStudents
        ? 0
        : Math.max(0, currentPreview.assignedElsewhereCount - currentPreview.plannedCount + currentPreview.unassignedCount)
      const migrationResult = {
        applied: true,
        targetTeacherId: teacherId,
        assignedCount: activeMigration.plannedStudentIds.length,
        alreadyAssignedCount: currentPreview.alreadyAssignedCount,
        skippedAssignedElsewhereCount,
        invalidRecordCount: currentPreview.invalidRecordCount,
      }
      const completedRoster = await readRoster(schoolId, session)
      const resultFingerprint = rosterStateFingerprint(schoolId, completedRoster)
      await assertKGClassLock(updatedAssignment._id, lockToken, session)
      const syncSaved = await KGClassAssignment.updateOne(
        { _id: updatedAssignment._id, lockToken },
        {
          $set: {
            lastRosterSync: {
              previewToken,
              resultFingerprint,
              targetTeacherId: teacher._id,
              reassignAssignedStudents,
              assignmentRevision: updatedAssignment.assignmentRevision,
              plannedStudentIds: activeMigration.plannedStudentIds,
              completedStudentIds: activeMigration.plannedStudentIds,
              assignedCount: migrationResult.assignedCount,
              alreadyAssignedCount: migrationResult.alreadyAssignedCount,
              skippedAssignedElsewhereCount: migrationResult.skippedAssignedElsewhereCount,
              invalidRecordCount: migrationResult.invalidRecordCount,
              appliedAt: new Date(),
            },
          },
          $unset: { activeMigration: 1 },
        },
        { session },
      )
      if (syncSaved.modifiedCount !== 1) {
        throw ApiError.conflict('KG-A assignment ownership changed before migration completion. Retry the operation.')
      }
      return { stale: false as const, migration: migrationResult }
    })
    if (outcome.stale) {
      throw ApiError.conflict('KG-A roster changed during migration recovery. Generate a fresh preview and retry.')
    }
    const migration = outcome.migration
    return { ...await this.adminView(schoolId), migration }
  },

  async reconcileAuditEvents(schoolId: string) {
    return withKGClassLock(schoolId, async (assignment, lockToken, session) => {
      const roster = await readRoster(schoolId, session)
      const eventKeys = new Set<string>()
      for (const history of assignment.assignmentHistory) eventKeys.add(history.eventKey)
      for (const student of roster.students) {
        for (const history of student.kgAssignmentHistory || []) eventKeys.add(history.eventKey)
      }
      const keys = [...eventKeys]
      const existing = keys.length
        ? await SchoolAuditEvent.find({ schoolId, eventKey: { $in: keys } }).select('eventKey').session(session).lean()
        : []
      await mirrorClassAssignmentHistory(schoolId, assignment, lockToken, session)
      await mirrorStudentAssignmentHistory(schoolId, assignment._id, lockToken, session, roster.students)
      return { checked: keys.length, repaired: Math.max(0, keys.length - existing.length) }
    })
  },
}
