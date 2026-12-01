import { Types, type ClientSession } from 'mongoose'
import { Teacher } from '../models/Teacher'
import { KGClassAssignment } from '../models/KGClassAssignment'
import { ApiError } from '../utils/ApiError'

export async function teacherStudentFilter(schoolId: string, teacherId: string, session?: ClientSession) {
  if (!Types.ObjectId.isValid(schoolId) || !Types.ObjectId.isValid(teacherId)) {
    throw ApiError.forbidden('Teacher account is not available')
  }
  const teacherQuery = Teacher.findOne({ _id: teacherId, schoolId, status: 'active' }).select('teacherScope')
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

  return { schoolId, teacherId, grade: { $ne: 0 } }
}

export async function requireKGATeacher(schoolId: string, teacherId: string, session?: ClientSession) {
  const filter = await teacherStudentFilter(schoolId, teacherId, session)
  if (!('grade' in filter) || filter.grade !== 0 || !('className' in filter) || filter.className !== 'KG-A') {
    throw ApiError.forbidden('This feature is only available to the assigned KG-A teacher')
  }
  return filter
}
