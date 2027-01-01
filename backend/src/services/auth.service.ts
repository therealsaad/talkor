import { isGreetingsFixture } from './greetings-review'
import { env } from '../config/env'
import { School } from '../models/School'
import { Teacher } from '../models/Teacher'
import { Student } from '../models/Student'
import { hashPassword, comparePassword } from '../utils/password'
import { signToken } from '../utils/jwt'
import { ApiError } from '../utils/ApiError'
import { generateCode } from '../utils/idGenerator'
import { pinLookup, pinLookupCandidates, pinLookupKeyVersion } from '../utils/student-pin'

export function greetingsReviewFlag(studentId: string, schoolId: string, grade: number) {
  return isGreetingsFixture(studentId, schoolId, grade) ? { greetingsReview: true } : {}
}

export const AuthService = {
  async loginSchool(schoolCode: string, password: string) {
    const school = await School.findOne({ code: schoolCode.toUpperCase(), status: 'active' }).select('+passwordHash')
    if (!school) throw ApiError.unauthorized('Invalid school code or password')
    const valid = await comparePassword(password, school.passwordHash)
    if (!valid) throw ApiError.unauthorized('Invalid school code or password')

    const token = signToken({ sub: school._id.toString(), role: 'SCHOOL_ADMIN', schoolId: school._id.toString() })
    return { token, school: { id: school._id, name: school.name, code: school.code } }
  },

  async loginTeacher(schoolCode: string, email: string, password: string) {
    const school = await School.findOne({ code: schoolCode.trim().toUpperCase(), status: 'active' }).select('name code')
    if (!school) throw ApiError.unauthorized('Invalid school code, email or password')
    const teacher = await Teacher.findOne({ schoolId: school._id, email: email.trim().toLowerCase(), status: 'active' }).select('+passwordHash')
    if (!teacher?.passwordHash) throw ApiError.unauthorized('Invalid email or password')
    const valid = await comparePassword(password, teacher.passwordHash)
    if (!valid) throw ApiError.unauthorized('Invalid email or password')

    const token = signToken({ sub: teacher._id.toString(), role: 'TEACHER', schoolId: teacher.schoolId.toString(), sv: teacher.authVersion || 0 })
    return {
      token,
      teacher: {
        id: teacher._id.toString(), name: teacher.name, email: teacher.email,
        teacherScope: teacher.teacherScope || 'SCHOOL',
      },
      school: { id: school._id.toString(), name: school.name, code: school.code },
    }
  },

  /** School-scoped, paginated profile discovery for student login. */
  async listStudentProfilesForSchool(input: { schoolCode: string; grade?: number; className?: string; q?: string; page: number; limit: number }) {
    const school = await School.findOne({ code: input.schoolCode.toUpperCase(), status: 'active' })
    if (!school) throw ApiError.unauthorized('Invalid school code')

    const baseFilter = { schoolId: school._id, status: 'active' as const }
    const filter: Record<string, unknown> = { ...baseFilter }
    if (input.grade !== undefined) filter.grade = input.grade
    if (input.className) filter.className = input.className
    if (input.q) filter.fullName = { $regex: input.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' }

    const skip = (input.page - 1) * input.limit
    const [students, total, facetRows] = await Promise.all([
      Student.find(filter).select('fullName grade className avatar avatarType').sort({ fullName: 1 }).skip(skip).limit(input.limit).lean(),
      Student.countDocuments(filter),
      Student.aggregate<{ _id: { grade: number; className?: string }; count: number }>([
        { $match: baseFilter },
        { $group: { _id: { grade: '$grade', className: '$className' }, count: { $sum: 1 } } },
        { $sort: { '_id.grade': 1, '_id.className': 1 } },
      ]),
    ])

    const grades = Array.from(new Set(facetRows.map((row) => row._id.grade))).sort((a, b) => a - b)
    const classes = facetRows.map((row) => ({
      grade: row._id.grade,
      className: row._id.className || (row._id.grade === 0 ? 'KG' : `Class ${row._id.grade}`),
      count: row.count,
    }))
    return {
      school: { id: school._id.toString(), name: school.name, code: school.code },
      students: students.map((student) => ({
        id: student._id.toString(),
        fullName: student.fullName,
        grade: student.grade,
        className: student.className,
        avatar: student.avatar,
        avatarType: student.avatarType || 'BOY',
      })),
      filters: { grades, classes },
      pagination: { page: input.page, limit: input.limit, total, pages: Math.ceil(total / input.limit) || 0 },
    }
  },

  /** Step 2 of student login: verify the selected profile's code against the stored hash. */
  async loginStudent(schoolCode: string, studentId: string, studentCode: string) {
    const school = await School.findOne({ code: schoolCode.toUpperCase(), status: 'active' })
    if (!school) throw ApiError.unauthorized('Invalid school code')

    const student = await Student.findOne({ _id: studentId, schoolId: school._id, status: 'active' }).select('+passwordHash')
    if (!student) throw ApiError.unauthorized('Invalid student profile')

    const valid = await comparePassword(studentCode.toUpperCase(), student.passwordHash)
    if (!valid) throw ApiError.unauthorized('Invalid student code')

    student.lastLoginAt = new Date()
    await student.save()

    const token = signToken({ sub: student._id.toString(), role: 'STUDENT', schoolId: school._id.toString(), sv: student.authVersion || 0 })
    return {
      token,
      student: { ...greetingsReviewFlag(student.id, school.id, student.grade), id: student._id.toString(), fullName: student.fullName, rollNumber: student.rollNumber, grade: student.grade, className: student.className, avatar: student.avatar || `/talkora/characters/students/${(student.avatarType || 'BOY').toLowerCase()}/canonical.png`, avatarType: student.avatarType || 'BOY' },
      school: { id: school._id.toString(), name: school.name, code: school.code },
    }
  },

  /** PIN-only sign-in. Verified legacy lookups are promoted; missing lookups require verified account recovery. */
  async loginStudentByPin(pin: string) {
    const candidates = pinLookupCandidates(pin)
    // Never choose arbitrarily if legacy and primary indexes disagree.
    const matches = await Student.find({ pinLookup: { $in: candidates } }).select('+passwordHash +pinLookup').limit(2)
    const verified = matches.length === 1 ? matches[0] : undefined
    if (!verified || verified.status !== 'active' || !(await comparePassword(pin, verified.passwordHash))) {
      throw ApiError.unauthorized('Invalid PIN')
    }
    const school = await School.findOne({ _id: verified.schoolId, status: 'active' }).select('name code')
    if (!school) throw ApiError.unauthorized('Invalid PIN')
    // Compare-and-set: a concurrent explicit reset must never be undone by login.
    // A legacy lookup is promoted only after bcrypt proves the existing PIN.
    const student = await Student.findOneAndUpdate({
      _id: verified._id, schoolId: verified.schoolId, status: 'active',
      passwordHash: verified.passwordHash, pinLookup: { $in: candidates },
    }, {
      $set: { lastLoginAt: new Date(), pinLookup: pinLookup(pin), pinLookupKeyVersion: pinLookupKeyVersion() },
      ...(verified.grade === 1 ? { $inc: { authVersion: 1 } } : {}),
    }, { new: true }).catch((error: unknown) => {
      if ((error as { code?: number })?.code === 11000) throw ApiError.unauthorized('Invalid PIN')
      throw error
    })
    if (!student) throw ApiError.unauthorized('Invalid PIN')
    return {
      token: signToken({ sub: student._id.toString(), role: 'STUDENT', schoolId: student.schoolId.toString(), sv: student.authVersion || 0 }),
      student: {
        ...greetingsReviewFlag(student.id, school.id, student.grade),
        id: student._id.toString(), fullName: student.fullName, rollNumber: student.rollNumber, grade: student.grade, className: student.className, avatar: student.avatar || `/talkora/characters/students/${(student.avatarType || 'BOY').toLowerCase()}/canonical.png`, avatarType: student.avatarType || 'BOY' },
      school: { id: school._id.toString(), name: school.name, code: school.code },
    }
  },

  async createSchool(input: { name: string; code?: string; password: string; contactEmail?: string; location?: string }) {
    const code = (input.code ?? generateCode(6)).toUpperCase()
    const existing = await School.findOne({ code })
    if (existing) throw ApiError.conflict('School code already in use')
    const passwordHash = await hashPassword(input.password)
    const school = await School.create({ name: input.name, code, passwordHash, contactEmail: input.contactEmail, location: input.location })
    return school
  },
}
