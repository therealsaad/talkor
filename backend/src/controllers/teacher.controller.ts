import { Request, Response } from 'express'
import { catchAsync } from '../utils/catchAsync'
import { ok } from '../utils/ApiResponse'
import { Teacher } from '../models/Teacher'
import { CurriculumClass } from '../models/CurriculumClass'
import { KGClassAssignment } from '../models/KGClassAssignment'
import { hashPassword } from '../utils/password'
import { ApiError } from '../utils/ApiError'
import { Types } from 'mongoose'
import { isClassDivision } from '../constants/class-division'

type AssignmentInput = { classId: string; grade?: number; sectionName?: string; division?: 'A' | 'B' | 'C' | 'D' }

export async function resolveAssignments(schoolId: string, input: unknown, legacyClassId?: unknown) {
  let values: AssignmentInput[]
  if (Array.isArray(input)) {
    values = input.map((item) => {
      if (typeof item === 'string') return { classId: item }
      if (!item || typeof item !== 'object') return { classId: '' }
      const assignment = item as Record<string, unknown>
      if (assignment.division !== undefined && !isClassDivision(assignment.division)) {
        throw ApiError.badRequest('Choose a valid class division')
      }
      return {
        classId: String(assignment.classId || ''),
        grade: typeof assignment.grade === 'number' ? assignment.grade : undefined,
        sectionName: typeof assignment.sectionName === 'string' ? assignment.sectionName : undefined,
        division: isClassDivision(assignment.division) ? assignment.division : undefined,
      }
    })
  } else if (typeof legacyClassId === 'string' && legacyClassId.trim()) {
    values = [{ classId: legacyClassId }]
  } else {
    values = []
  }

  if (!values.length) throw ApiError.badRequest('At least one assigned class is required')

  const gradeValues = values.map((value) => value.grade).filter((grade): grade is number =>
    typeof grade === 'number' && Number.isInteger(grade) && grade >= 1 && grade <= 10)
  const uniqueIds = [...new Set(values.map((value) => value.classId.trim()).filter(Boolean))]
  const uniqueGrades = [...new Set(gradeValues)]
  const uniqueAssignments = new Set(values.map((value) =>
    `${value.classId.trim() || `grade:${value.grade}`}::${value.sectionName?.trim() || ''}::${value.division || ''}`,
  ))
  if (uniqueAssignments.size !== values.length) throw ApiError.badRequest('Duplicate class assignments are not allowed')
  if (values.some(a => !a.division && values.some(b => b !== a &&
    b.classId === a.classId && (!a.sectionName || a.sectionName === b.sectionName)))) {
    throw ApiError.badRequest('Choose either the whole class or individual divisions')
  }
  if (values.some((value) => value.classId && !Types.ObjectId.isValid(value.classId))) {
    throw ApiError.badRequest('Choose available active classes or grades')
  }
  if (values.some((value) => !value.classId && !uniqueGrades.includes(value.grade || 0))) {
    throw ApiError.badRequest('Choose available active classes or grades')
  }

  const records = await CurriculumClass.find({
    $or: [
      ...(uniqueIds.length ? [{ _id: { $in: uniqueIds } }] : []),
      ...(uniqueGrades.length ? [{ grade: { $in: uniqueGrades } }] : []),
    ],
  }).lean()
  for (const grade of uniqueGrades) {
    if (!records.some((record) => record.grade === grade)) {
      const record = await CurriculumClass.findOneAndUpdate(
        { grade },
        { $setOnInsert: { grade, name: `Class ${grade}`, order: grade, status: 'active' } },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      ).lean()
      if (record) records.push(record)
    }
  }
  if (!uniqueIds.every((id) => records.some((record) => record._id.toString() === id))) {
    throw ApiError.badRequest('One or more selected classes are unavailable')
  }

  const recordById = new Map(records.map((record) => [record._id.toString(), record]))
  const recordByGrade = new Map(records.map((record) => [record.grade, record]))
  return values.map((value) => {
    const record = value.classId ? recordById.get(value.classId) : recordByGrade.get(value.grade!)
    if (!record) throw ApiError.badRequest('One or more selected classes are unavailable')
    return {
      classId: record._id,
      grade: record.grade,
      className: record.name,
      sectionName: value.sectionName?.trim() || undefined,
      division: value.division,
    }
  })
}

function publicAssignments(teacher: InstanceType<typeof Teacher>) {
  const stored = Array.isArray(teacher.assignedClasses) ? teacher.assignedClasses : []
  if (stored.length) {
    return stored.map((assignment) => ({
      classId: assignment.classId?.toString(),
      grade: assignment.grade,
      className: assignment.className,
      sectionName: assignment.sectionName,
      division: assignment.division,
    }))
  }
  if (teacher.assignedClassId) {
    return [{
      classId: teacher.assignedClassId.toString(),
      grade: teacher.assignedGrade,
      className: teacher.assignedClassName,
      sectionName: undefined,
    }]
  }
  return []
}

function legacyAssignmentFields(teacher: InstanceType<typeof Teacher>) {
  const primary = publicAssignments(teacher)[0]
  return primary ? {
    assignedClassId: primary.classId,
    assignedGrade: primary.grade,
    assignedClassName: primary.className,
  } : {}
}

function publicAssignedGrade(teacher: InstanceType<typeof Teacher>) {
  const grades = new Set(
    publicAssignments(teacher)
      .map((assignment) => assignment.grade)
      .filter((grade): grade is number => grade !== undefined),
  )
  return grades.size === 1 ? [...grades][0] : undefined
}

export const TeacherController = {
  invite: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth) throw ApiError.unauthorized()
    const { name, email, password, contactNumber, assignedClasses, assignedClassId } = req.body
    if (!name || !email || !password) throw ApiError.badRequest('name, email and password are required')
    if (typeof contactNumber !== 'string' || !contactNumber.trim()) {
      throw ApiError.badRequest('Contact number is required')
    }
    if (String(password).length < 8) throw ApiError.badRequest('password must be at least 8 characters')
    const assignments = await resolveAssignments(req.auth.schoolId, assignedClasses, assignedClassId)
    const primary = assignments[0]
    const passwordHash = await hashPassword(password)
    const teacher = await Teacher.create({
      schoolId: req.auth.schoolId,
      name,
      email: email.toLowerCase(),
      contactNumber: typeof contactNumber === 'string' ? contactNumber.trim() : undefined,
      assignedClasses: assignments,
      assignedClassId: primary.classId,
      assignedGrade: primary.grade,
      assignedClassName: primary.className,
      passwordHash,
    })
    ok(res, {
      id: teacher._id,
      name: teacher.name,
      email: teacher.email,
      contactNumber: teacher.contactNumber,
      assignedClasses: publicAssignments(teacher),
      ...legacyAssignmentFields(teacher),
      assignedGrade: publicAssignedGrade(teacher),
    }, 201)
  }),

  list: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth) throw ApiError.unauthorized()
    let grade: number | undefined
    if (req.query.grade !== undefined) {
      if (typeof req.query.grade !== 'string' || !req.query.grade.trim()) {
        throw ApiError.badRequest('grade must be 0–10')
      }
      grade = Number(req.query.grade)
      if (!Number.isInteger(grade) || grade < 0 || grade > 10) {
        throw ApiError.badRequest('grade must be 0–10')
      }
    }

    const selection = 'name email contactNumber assignedClasses assignedClassId assignedGrade assignedClassName status teacherScope createdAt'
    if (grade === 0) {
      const assignment = await KGClassAssignment.findOne({
        schoolId: req.auth.schoolId,
        grade: 0,
        className: 'KG-A',
      }).select('primaryTeacherId').lean()
      const teacher = assignment?.primaryTeacherId
        ? await Teacher.findOne({ _id: assignment.primaryTeacherId, schoolId: req.auth.schoolId, teacherScope: 'KG_A' }).select(selection)
        : null
      ok(res, teacher ? [{
        id: teacher._id.toString(),
        name: teacher.name,
        email: teacher.email,
        contactNumber: teacher.contactNumber,
        assignedClasses: [{ grade: 0, className: 'KG-A' }],
        status: teacher.status,
        teacherScope: teacher.teacherScope,
        createdAt: teacher.createdAt,
      }] : [])
      return
    }

    const teachers = await Teacher.find({ schoolId: req.auth.schoolId }).select(selection).sort({ name: 1 })
    const kg = grade === undefined && teachers.some(t => t.teacherScope === 'KG_A')
      ? await KGClassAssignment.findOne({ schoolId: req.auth.schoolId, grade: 0, className: 'KG-A' }).select('primaryTeacherId').lean()
      : null
    const rows = teachers.map((teacher) => {
      const assignments = teacher.teacherScope === 'KG_A'
        ? kg?.primaryTeacherId?.equals(teacher._id) ? [{ grade: 0, className: 'KG-A' }] : []
        : publicAssignments(teacher)
      return {
      id: teacher._id.toString(),
      name: teacher.name,
      email: teacher.email,
      contactNumber: teacher.contactNumber,
      ...legacyAssignmentFields(teacher),
      assignedGrade: publicAssignedGrade(teacher),
      assignedClasses: grade === undefined ? assignments : assignments.filter((assignment) => assignment.grade === grade),
      status: teacher.status,
      teacherScope: teacher.teacherScope,
      createdAt: teacher.createdAt,
      }
    }).filter((teacher) => grade === undefined ||
      (teacher.teacherScope !== 'KG_A' && teacher.assignedClasses?.length))
    ok(res, rows)
  }),

  update: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth) throw ApiError.unauthorized()
    const teacher = await Teacher.findOne({ _id: req.params.id, schoolId: req.auth.schoolId })
    if (!teacher) throw ApiError.notFound('Teacher not found in this school')

    if (req.body.status !== undefined) {
      if (teacher.status === 'pending' || !['active', 'suspended'].includes(req.body.status)) {
        throw ApiError.badRequest('Only activated school teachers can be suspended or restored')
      }
      if (teacher.status !== req.body.status) {
        teacher.status = req.body.status
        teacher.$inc('authVersion', 1)
      }
    }
    if (Object.prototype.hasOwnProperty.call(req.body, 'contactNumber')) {
      teacher.contactNumber = typeof req.body.contactNumber === 'string' ? req.body.contactNumber.trim() : undefined
    }
    if (Object.prototype.hasOwnProperty.call(req.body, 'name')) {
      if (typeof req.body.name !== 'string' || req.body.name.trim().length < 2) {
        throw ApiError.badRequest('Teacher name must be at least 2 characters')
      }
      teacher.name = req.body.name.trim()
    }
    if (Object.prototype.hasOwnProperty.call(req.body, 'email')) {
      if (typeof req.body.email !== 'string' || !req.body.email.trim()) {
        throw ApiError.badRequest('A valid teacher email is required')
      }
      teacher.email = req.body.email.trim().toLowerCase()
    }
    if (Object.prototype.hasOwnProperty.call(req.body, 'assignedClasses') ||
        Object.prototype.hasOwnProperty.call(req.body, 'assignedClassId')) {
      const assignments = await resolveAssignments(req.auth.schoolId, req.body.assignedClasses, req.body.assignedClassId)
      const primary = assignments[0]
      if (teacher.teacherScope === 'KG_A' || assignments.some(a => !a.grade)) {
        throw ApiError.badRequest('Manage KG assignments through KG management')
      }
      teacher.assignedClasses = assignments
      teacher.assignedClassId = primary.classId
      teacher.assignedGrade = primary.grade
      teacher.assignedClassName = primary.className
    }
    await teacher.save()

    ok(res, {
      id: teacher._id.toString(),
      name: teacher.name,
      email: teacher.email,
      contactNumber: teacher.contactNumber,
      assignedClasses: publicAssignments(teacher),
      ...legacyAssignmentFields(teacher),
      assignedGrade: publicAssignedGrade(teacher),
      status: teacher.status,
      createdAt: teacher.createdAt,
    })
  }),
}
