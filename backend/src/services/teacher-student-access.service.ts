import { Types, type ClientSession } from 'mongoose'
import { Teacher } from '../models/Teacher'
import { KGClassAssignment } from '../models/KGClassAssignment'
import { ApiError } from '../utils/ApiError'
import type { ClassDivision } from '../constants/class-division'

type TeacherAssignment = {
  grade: number
  sectionName?: string
  division?: ClassDivision
}

function normalizedAssignments(teacher: {
  assignedClasses?: TeacherAssignment[]
  assignedClassId?: Types.ObjectId
  assignedGrade?: number
  assignedClassName?: string
}) {
  if (teacher.assignedClasses?.length) return teacher.assignedClasses
  if (teacher.assignedClassId && teacher.assignedGrade !== undefined) {
    return [{ grade: teacher.assignedGrade }]
  }
  return []
}

export async function assertTeacherAssignedToStudentClass(
  schoolId: string,
  teacherId: string,
  grade: number,
  division?: ClassDivision,
  className?: string,
  session?: ClientSession,
) {
  if (!Types.ObjectId.isValid(schoolId) || !Types.ObjectId.isValid(teacherId)) {
    throw ApiError.badRequest('Choose an active teacher assigned to this grade and division')
  }
  const teacherQuery = Teacher.findOne({
    _id: teacherId,
    schoolId,
    status: 'active',
    // Earlier regular accounts predate teacherScope. Dedicated KG teachers remain excluded.
    $or: [{ teacherScope: 'SCHOOL' }, { teacherScope: { $exists: false } }],
  }).select('assignedClasses assignedClassId assignedGrade assignedClassName')
  if (session) teacherQuery.session(session)
  const teacher = await teacherQuery.lean()
  const assigned = teacher && normalizedAssignments(teacher).some((assignment) =>
    assignment.grade === grade && (!assignment.sectionName || assignment.sectionName === className?.trim()) &&
    (division
      ? !assignment.division || assignment.division === division
      : !assignment.division),
  )
  if (!assigned) {
    const divisionLabel = division ? ` Division ${division}` : ' with no division assigned'
    throw ApiError.badRequest(
      `The selected teacher is not assigned to Class ${grade}${divisionLabel}. Choose a compatible teacher or leave the student unassigned.`,
    )
  }
}

export async function teacherStudentFilter(schoolId: string, teacherId: string, session?: ClientSession) {
  if (!Types.ObjectId.isValid(schoolId) || !Types.ObjectId.isValid(teacherId)) {
    throw ApiError.forbidden('Teacher account is not available')
  }
  const teacherQuery = Teacher.findOne({ _id: teacherId, schoolId, status: 'active' })
    .select('teacherScope assignedClasses assignedClassId assignedGrade assignedClassName')
  if (session) teacherQuery.session(session)
  const teacher = await teacherQuery.lean()
  if (!teacher) throw ApiError.forbidden('Teacher account is not active in this school')

  if (teacher.teacherScope === 'KG_A') {
    const assignmentQuery = KGClassAssignment.exists({
      schoolId, grade: 0, className: 'KG-A', primaryTeacherId: teacherId,
    })
    if (session) assignmentQuery.session(session)
    const assignment = await assignmentQuery
    if (!assignment) throw ApiError.forbidden('KG-A is not assigned to this teacher')
    return { schoolId, grade: 0, className: 'KG-A' as const, teacherId }
  }

  const assignments = normalizedAssignments(teacher)
  const divisionScopes = assignments
    .filter((assignment) => assignment.grade > 0)
    .map((assignment) => ({
      grade: assignment.grade,
      ...(assignment.sectionName ? { className: assignment.sectionName } : {}),
      ...(assignment.division ? { division: assignment.division } : {}),
    }))
  return {
    schoolId,
    teacherId,
    grade: { $ne: 0 },
    ...(divisionScopes.length ? { $or: divisionScopes } : assignments.length ? { _id: { $in: [] } } : {}),
  }
}

export async function requireKGATeacher(schoolId: string, teacherId: string, session?: ClientSession) {
  const filter = await teacherStudentFilter(schoolId, teacherId, session)
  if (!('grade' in filter) || filter.grade !== 0 || !('className' in filter) || filter.className !== 'KG-A') {
    throw ApiError.forbidden('This feature is only available to the assigned KG-A teacher')
  }
  return filter
}
