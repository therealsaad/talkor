import { randomUUID } from 'node:crypto'
import mongoose, { Types, type ClientSession } from 'mongoose'
import { CurriculumClass } from '../models/CurriculumClass'
import { SchoolClassAllocationLock } from '../models/SchoolClassAllocationLock'
import { SchoolClassDivision } from '../models/SchoolClassDivision'
import { SchoolAuditEvent } from '../models/SchoolAuditEvent'
import { Student } from '../models/Student'
import { Teacher, type ITeacher } from '../models/Teacher'
import { ApiError } from '../utils/ApiError'
import { csvRow } from './report-csv.service'
import { CLASS_DIVISIONS, type ClassDivision } from '../constants/class-division'

type Assignment = {
  classId: Types.ObjectId
  grade: number
  className: string
  sectionName?: string
  division?: ClassDivision
}

function normalizedAssignments(teacher: Pick<ITeacher, 'assignedClasses' | 'assignedClassId' | 'assignedGrade' | 'assignedClassName'>) {
  if (teacher.assignedClasses?.length) {
    return teacher.assignedClasses.map((assignment) => ({
      classId: assignment.classId,
      grade: assignment.grade,
      className: assignment.className,
      sectionName: assignment.sectionName || undefined,
      division: assignment.division,
    }))
  }
  if (teacher.assignedClassId && teacher.assignedGrade !== undefined && teacher.assignedClassName) {
    return [{
      classId: teacher.assignedClassId,
      grade: teacher.assignedGrade,
      className: teacher.assignedClassName,
      sectionName: undefined,
      division: undefined,
    }]
  }
  return [] as Assignment[]
}

function overlaps(left: Assignment, right: Assignment) {
  return left.classId.toString() === right.classId.toString() &&
    (!left.sectionName || !right.sectionName || left.sectionName === right.sectionName) &&
    (!left.division || !right.division || left.division === right.division)
}

function sameAssignment(left: Assignment, right: Assignment) {
  return left.classId.toString() === right.classId.toString() &&
    (left.sectionName || '') === (right.sectionName || '') &&
    (left.division || '') === (right.division || '')
}

function toAssignmentView(assignment: Assignment) {
  return {
    classId: assignment.classId.toString(),
    grade: assignment.grade,
    className: assignment.className,
    sectionName: assignment.sectionName || null,
    division: assignment.division || null,
  }
}

function unsupportedTransaction(error: unknown) {
  if (!error || typeof error !== 'object') return false
  const reason = error as { code?: number; message?: string }
  return reason.code === 20 || /transactions are not supported|transaction numbers are only allowed/i.test(reason.message || '')
}

function duplicateKeyWriteError(error: unknown) {
  if (!error || typeof error !== 'object') return false
  const reason = error as { code?: number; writeErrors?: Array<{ code?: number }> }
  if (reason.writeErrors?.length) return reason.writeErrors.every((writeError) => writeError.code === 11000)
  return reason.code === 11000
}

let schoolClassDivisionIndexPromise: Promise<unknown> | null = null

async function ensureSchoolDivisions(schoolId: string) {
  if (!schoolClassDivisionIndexPromise) {
    schoolClassDivisionIndexPromise = SchoolClassDivision.createIndexes().catch((error: unknown) => {
      schoolClassDivisionIndexPromise = null
      throw error
    })
  }
  await schoolClassDivisionIndexPromise

  const schoolObjectId = new Types.ObjectId(schoolId)
  const expected = Array.from({ length: 10 }, (_, index) => index + 1)
    .flatMap((grade) => CLASS_DIVISIONS.map((division) => ({ grade, division })))
  const existing = await SchoolClassDivision.find({
    schoolId: schoolObjectId,
    grade: { $gte: 1, $lte: 10 },
  }).select('grade division').lean()
  const existingKeys = new Set(existing.map((record) => `${record.grade}:${record.division}`))
  const missing = expected.filter((record) => !existingKeys.has(`${record.grade}:${record.division}`))

  if (missing.length) {
    const now = new Date()
    try {
      await SchoolClassDivision.bulkWrite(missing.map(({ grade, division }) => ({
        updateOne: {
          filter: { schoolId: schoolObjectId, grade, division },
          update: { $setOnInsert: { schoolId: schoolObjectId, grade, division, createdAt: now, updatedAt: now } },
          upsert: true,
        },
      })), { ordered: false, timestamps: false })
    } catch (error) {
      if (!duplicateKeyWriteError(error)) throw error
    }
  }

  const configured = await SchoolClassDivision.find({
    schoolId: schoolObjectId,
    grade: { $gte: 1, $lte: 10 },
  }).select('grade division').sort({ grade: 1, division: 1 }).lean()
  const configuredKeys = new Set(configured.map((record) => `${record.grade}:${record.division}`))
  if (expected.some((record) => !configuredKeys.has(`${record.grade}:${record.division}`))) {
    throw ApiError.internal('Unable to configure all class divisions for this school')
  }
  return configured.map((record) => ({ grade: record.grade, division: record.division }))
}

async function validateTarget(
  schoolId: string,
  teacherId: string,
  classId: string,
  sectionName?: string,
  division?: ClassDivision,
  requireActive = true,
) {
  const teacher = await Teacher.findOne({ _id: teacherId, schoolId, teacherScope: 'SCHOOL' })
  if (!teacher) throw ApiError.notFound('School teacher not found')
  if (requireActive && teacher.status !== 'active') throw ApiError.badRequest('Only active school teachers can receive class assignments')
  const klass = await CurriculumClass.findOne({ _id: classId, status: 'active' }).select('_id grade name').lean()
  if (!klass || klass.grade === 0) {
    throw ApiError.badRequest('Choose an active grade; KG-A assignment is managed separately')
  }
  const normalizedSection = sectionName?.trim() || undefined
  if (normalizedSection && !await Student.exists({
    schoolId,
    grade: klass.grade,
    className: normalizedSection,
    ...(division ? { division } : {}),
  })) {
    throw ApiError.badRequest('Choose a classroom section that exists in this school roster and division')
  }
  return {
    teacherId: teacher._id,
    assignment: {
      classId: klass._id,
      grade: klass.grade,
      className: klass.name,
      sectionName: normalizedSection,
      division,
    } satisfies Assignment,
  }
}

async function readView(schoolId: string) {
  const classDivisions = await ensureSchoolDivisions(schoolId)
  const [classes, students, teachers, history] = await Promise.all([
    CurriculumClass.find({ status: 'active', grade: { $gt: 0 } })
      .select('_id grade name order').sort({ order: 1, grade: 1 }).lean(),
    Student.aggregate<{
      _id: { grade: number; className: string | null; division: ClassDivision | null }
      total: number
      active: number
    }>([
      { $match: { schoolId: new Types.ObjectId(schoolId), grade: { $gt: 0 } } },
      {
        $group: {
          _id: {
            grade: '$grade',
            className: { $ifNull: ['$className', null] },
            division: { $ifNull: ['$division', null] },
          },
          total: { $sum: 1 },
          active: { $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] } },
        },
      },
      { $sort: { '_id.grade': 1, '_id.division': 1, '_id.className': 1 } },
    ]),
    Teacher.find({ schoolId, teacherScope: 'SCHOOL' })
      .select('name email contactNumber status assignedClasses assignedClassId assignedGrade assignedClassName')
      .sort({ name: 1 }).lean(),
    SchoolAuditEvent.find({ schoolId, action: 'teacher_class_assignment_changed' })
      .select('actorId teacherId previousTeacherId classId sectionName division operation createdAt')
      .sort({ createdAt: -1 }).limit(50).lean(),
  ])
  const teacherNames = new Map(teachers.map((teacher) => [teacher._id.toString(), teacher.name]))
  const classNames = new Map(classes.map((klass) => [klass._id.toString(), klass.name]))
  const classGrades = new Map(classes.map((klass) => [klass._id.toString(), klass.grade]))
  const sections = students.map((row) => ({
    grade: row._id.grade,
    className: row._id.className,
    division: row._id.division,
    studentCount: row.total,
    activeStudentCount: row.active,
  }))

  return {
    classDivisions,
    classes: classes.map((klass) => ({
      id: klass._id.toString(),
      grade: klass.grade,
      name: klass.name,
      sections: sections.filter((section) => section.grade === klass.grade),
    })),
    sections,
    teachers: teachers.map((teacher) => ({
      id: teacher._id.toString(),
      name: teacher.name,
      email: teacher.email,
      contactNumber: teacher.contactNumber || '',
      status: teacher.status,
      assignedClasses: normalizedAssignments(teacher as Pick<ITeacher, 'assignedClasses' | 'assignedClassId' | 'assignedGrade' | 'assignedClassName'>)
        .filter((assignment) => assignment.grade > 0)
        .map(toAssignmentView),
    })),
    history: history.map((event) => ({
      id: event._id.toString(),
      actorId: event.actorId.toString(),
      teacherId: event.teacherId?.toString() || null,
      teacherName: event.teacherId ? teacherNames.get(event.teacherId.toString()) || null : null,
      previousTeacherId: event.previousTeacherId?.toString() || null,
      previousTeacherName: event.previousTeacherId ? teacherNames.get(event.previousTeacherId.toString()) || null : null,
      classId: event.classId?.toString() || null,
      grade: event.classId ? classGrades.get(event.classId.toString()) ?? null : null,
      className: event.classId ? classNames.get(event.classId.toString()) || null : null,
      sectionName: event.sectionName || null,
      division: event.division || null,
      operation: event.operation || 'assigned',
      createdAt: event.createdAt,
    })),
    note: 'KG-A is allocated through the separate dedicated KG-A teacher workflow.',
  }
}

async function recordChange(
  schoolId: string,
  actorId: string,
  assignment: Assignment,
  teacherId: Types.ObjectId,
  operation: 'assigned' | 'unassigned' | 'reassigned',
  previousTeacherId: Types.ObjectId | undefined,
  session: ClientSession,
) {
  await SchoolAuditEvent.create([{
    schoolId,
    actorId,
    action: 'teacher_class_assignment_changed',
    eventKey: `teacher-class:${randomUUID()}`,
    teacherId,
    previousTeacherId,
    classId: assignment.classId,
    sectionName: assignment.sectionName,
    division: assignment.division,
    operation,
  }], { session })
}

export const ClassroomAllocationService = {
  async ensureSchoolDivisions(schoolId: string) {
    return ensureSchoolDivisions(schoolId)
  },
  async exportCsv(schoolId: string) {
    const view = await readView(schoolId)
    let csv = csvRow(['Teacher', 'Email', 'Status', 'Grade', 'Classroom', 'Section', 'Division', 'Assignment Scope'])
    for (const teacher of view.teachers) {
      if (!teacher.assignedClasses.length) {
        csv += csvRow([teacher.name, teacher.email, teacher.status, '', '', '', '', 'Unallocated'])
      }
      for (const assignment of teacher.assignedClasses) {
        csv += csvRow([
          teacher.name, teacher.email, teacher.status, assignment.grade,
          assignment.className, assignment.sectionName || '', assignment.division || '',
          assignment.sectionName || assignment.division ? 'Scoped' : 'Grade-wide',
        ])
      }
    }
    return csv
  },
  async overview(schoolId: string) {
    return readView(schoolId)
  },

  async assign(
    schoolId: string,
    actorId: string,
    input: { teacherId: string; classId: string; sectionName?: string; division?: ClassDivision; replaceConflicts: boolean },
  ) {
    const target = await validateTarget(schoolId, input.teacherId, input.classId, input.sectionName, input.division)
    const lock = await SchoolClassAllocationLock.findOneAndUpdate(
      { schoolId, classId: target.assignment.classId },
      { $setOnInsert: { schoolId, classId: target.assignment.classId } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    )
    if (!lock) throw ApiError.internal('Unable to prepare the classroom allocation lock')
    const session = await mongoose.startSession()
    try {
      await session.withTransaction(async () => {
        const lockUpdate = await SchoolClassAllocationLock.updateOne(
          { _id: lock._id },
          { $inc: { revision: 1 } },
          { session },
        )
        if (lockUpdate.matchedCount !== 1 || lockUpdate.modifiedCount !== 1) {
          throw ApiError.conflict('Classroom allocation changed. Refresh the allocation list and try again.')
        }
        const teachers = await Teacher.find({ schoolId, teacherScope: 'SCHOOL' })
          .session(session)
        const targetTeacher = teachers.find((teacher) => teacher._id.equals(target.teacherId))
        if (!targetTeacher || targetTeacher.status !== 'active') {
          throw ApiError.conflict('The selected teacher is no longer active. Refresh the allocation list.')
        }
        const targetAssignments = normalizedAssignments(targetTeacher)
        const alreadyAssigned = targetAssignments.find((assignment) => sameAssignment(assignment, target.assignment))
        if (alreadyAssigned) return

        const ownOverlap = targetAssignments.find((assignment) => overlaps(assignment, target.assignment))
        if (ownOverlap) {
          throw ApiError.conflict('This teacher already has an overlapping grade-wide or section assignment. Update that assignment first.')
        }
        const conflicts = teachers.flatMap((teacher) => {
          if (teacher._id.equals(target.teacherId)) return []
          return normalizedAssignments(teacher)
            .filter((assignment) => overlaps(assignment, target.assignment))
            .map((assignment) => ({ teacher, assignment }))
        })
        if (conflicts.length && !input.replaceConflicts) {
          throw ApiError.conflict('Another teacher already owns this grade or classroom. Confirm reassignment to continue.')
        }

        for (const conflict of conflicts) {
          const remaining = normalizedAssignments(conflict.teacher)
            .filter((assignment) => !sameAssignment(assignment, conflict.assignment))
          conflict.teacher.assignedClasses = remaining
          if (remaining[0]) {
            conflict.teacher.assignedClassId = remaining[0].classId
            conflict.teacher.assignedGrade = remaining[0].grade
            conflict.teacher.assignedClassName = remaining[0].className
          } else {
            conflict.teacher.assignedClassId = undefined
            conflict.teacher.assignedGrade = undefined
            conflict.teacher.assignedClassName = undefined
          }
          await conflict.teacher.save({ session })
        }

        const assignments = [...targetAssignments, target.assignment]
        targetTeacher.assignedClasses = assignments
        targetTeacher.assignedClassId = assignments[0].classId
        targetTeacher.assignedGrade = assignments[0].grade
        targetTeacher.assignedClassName = assignments[0].className
        await targetTeacher.save({ session })
        if (conflicts.length) {
          for (const conflict of conflicts) {
            await recordChange(schoolId, actorId, target.assignment, targetTeacher._id, 'reassigned', conflict.teacher._id, session)
          }
        } else {
          await recordChange(schoolId, actorId, target.assignment, targetTeacher._id, 'assigned', undefined, session)
        }
      }, { readPreference: 'primary', readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } })
    } catch (error) {
      if (unsupportedTransaction(error)) {
        throw ApiError.serviceUnavailable('Teacher allocation changes require a MongoDB replica set configured for transactions')
      }
      throw error
    } finally {
      await session.endSession()
    }
    return readView(schoolId)
  },

  async unassign(schoolId: string, actorId: string, input: { teacherId: string; classId: string; sectionName?: string; division?: ClassDivision }) {
    const target = await validateTarget(schoolId, input.teacherId, input.classId, input.sectionName, input.division, false)
    const lock = await SchoolClassAllocationLock.findOneAndUpdate(
      { schoolId, classId: target.assignment.classId },
      { $setOnInsert: { schoolId, classId: target.assignment.classId } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    )
    if (!lock) throw ApiError.internal('Unable to prepare the classroom allocation lock')
    const session = await mongoose.startSession()
    try {
      await session.withTransaction(async () => {
        const lockUpdate = await SchoolClassAllocationLock.updateOne(
          { _id: lock._id },
          { $inc: { revision: 1 } },
          { session },
        )
        if (lockUpdate.matchedCount !== 1 || lockUpdate.modifiedCount !== 1) {
          throw ApiError.conflict('Classroom allocation changed. Refresh the allocation list and try again.')
        }
        const teacher = await Teacher.findOne({
          _id: target.teacherId,
          schoolId,
          teacherScope: 'SCHOOL',
        }).session(session)
        if (!teacher) throw ApiError.notFound('School teacher not found')
        const assignments = normalizedAssignments(teacher)
        const existing = assignments.find((assignment) => sameAssignment(assignment, target.assignment))
        if (!existing) throw ApiError.notFound('That teacher does not have this classroom assignment')
        const remaining = assignments.filter((assignment) => !sameAssignment(assignment, target.assignment))
        teacher.assignedClasses = remaining
        if (remaining[0]) {
          teacher.assignedClassId = remaining[0].classId
          teacher.assignedGrade = remaining[0].grade
          teacher.assignedClassName = remaining[0].className
        } else {
          teacher.assignedClassId = undefined
          teacher.assignedGrade = undefined
          teacher.assignedClassName = undefined
        }
        await teacher.save({ session })
        await recordChange(schoolId, actorId, target.assignment, teacher._id, 'unassigned', undefined, session)
      }, { readPreference: 'primary', readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } })
    } catch (error) {
      if (unsupportedTransaction(error)) {
        throw ApiError.serviceUnavailable('Teacher allocation changes require a MongoDB replica set configured for transactions')
      }
      throw error
    } finally {
      await session.endSession()
    }
    return readView(schoolId)
  },
}
