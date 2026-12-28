import { Request, Response } from 'express'
import { catchAsync } from '../utils/catchAsync'
import { ok } from '../utils/ApiResponse'
import { AuthService, greetingsReviewFlag } from '../services/auth.service'
import { School } from '../models/School'
import { Teacher } from '../models/Teacher'
import { Student } from '../models/Student'
import { ApiError } from '../utils/ApiError'
import { LearningEvent } from '../models/LearningEvent'
import { revokeKGIntroTicketsForStudent } from '../services/kg-student-visit.service'
import { VoiceWarmupService } from '../services/voice-warmup.service'
import { scheduleQwenWarmup } from '../services/qwen-warmup.service'
import { prewarmAzureSpeech } from '../providers/voice/azure-speech-pool'
import { KGTeacherAccountService } from '../services/kg-teacher-account.service'
import { KGClassAssignment } from '../models/KGClassAssignment'

export const AuthController = {
  schoolLogin: catchAsync(async (req: Request, res: Response) => {
    const { schoolCode, password } = req.body
    const result = await AuthService.loginSchool(schoolCode, password)
    ok(res, result)
  }),

  teacherLogin: catchAsync(async (req: Request, res: Response) => {
    const { schoolCode, email, password } = req.body
    const result = await AuthService.loginTeacher(schoolCode, email, password)
    ok(res, result)
  }),

  activateKGTeacher: catchAsync(async (req: Request, res: Response) => {
    const result = await KGTeacherAccountService.activate(req.body.token, req.body.password)
    ok(res, result)
  }),

  studentSchoolLookup: catchAsync(async (req: Request, res: Response) => {
    const { schoolCode, grade, className, q, page, limit } = req.body
    const result = await AuthService.listStudentProfilesForSchool({ schoolCode, grade, className, q, page, limit })
    ok(res, result)
  }),

  studentPinLogin: catchAsync(async (req: Request, res: Response) => {
    const result = await AuthService.loginStudentByPin(req.body.pin)
    if (result.student.grade === 0) {
      await revokeKGIntroTicketsForStudent(result.student.id, result.school.id)
    }
    ok(res, result)
    void LearningEvent.create({ studentId: result.student.id, type: 'login' }).catch(() => undefined)
    scheduleQwenWarmup()
    prewarmAzureSpeech()
    VoiceWarmupService.schedule(result.student.id)
  }),

  studentLogin: catchAsync(async (req: Request, res: Response) => {
    const { schoolCode, studentId, studentCode } = req.body
    const result = await AuthService.loginStudent(schoolCode, studentId, studentCode)
    if (result.student.grade === 0) {
      await revokeKGIntroTicketsForStudent(result.student.id, result.school.id)
    }
    ok(res, result)
    void LearningEvent.create({ studentId: result.student.id, type: 'login' }).catch(() => undefined)
    // Warm likely-next audio after the login response is already sent. Login never waits for TTS.
    scheduleQwenWarmup()
    prewarmAzureSpeech()
    VoiceWarmupService.schedule(result.student.id)
  }),

  me: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth) throw ApiError.unauthorized()
    const { id, role, schoolId } = req.auth

    if (role === 'SCHOOL_ADMIN') {
      const school = await School.findById(id).select('name code contactEmail location status')
      if (!school) throw ApiError.notFound('School not found')
      return ok(res, { role, school })
    }
    if (role === 'TEACHER') {
      const teacher = await Teacher.findOne({ _id: id, schoolId, status: 'active' }).select('name email schoolId status teacherScope')
      if (!teacher) throw ApiError.notFound('Teacher not found')
      const school = await School.findById(schoolId).select('name code')
      if (!school) throw ApiError.notFound('School not found')
      const kgClassAssigned = teacher.teacherScope === 'KG_A' && Boolean(await KGClassAssignment.exists({
        schoolId, grade: 0, className: 'KG-A', primaryTeacherId: teacher._id,
      }))
      return ok(res, { role, teacher: { ...teacher.toObject(), kgClassAssigned }, school })
    }
    const student = await Student.findById(id).select('fullName grade className avatar avatarType schoolId status')
    if (!student) throw ApiError.notFound('Student not found')
    const school = await School.findById(schoolId).select('name code')
    if (!school) throw ApiError.notFound('School not found')
    ok(res, { role, student: { ...student.toObject(), ...greetingsReviewFlag(student.id, school.id, student.grade), avatar: student.avatar || `/talkora/characters/students/${(student.avatarType || 'BOY').toLowerCase()}/canonical.png`, avatarType: student.avatarType || 'BOY' }, school })
  }),

  logout: catchAsync(async (req: Request, res: Response) => {
    // Student sessions are revoked at the database as well as cleared in the browser.
    if (req.auth?.role === 'STUDENT') {
      await Student.updateOne({ _id: req.auth.id, schoolId: req.auth.schoolId }, { $inc: { authVersion: 1 } })
      // All KG levels require a fresh introduction on the next visit,
      // including Level 2 and the student-only Levels 3–5 pilot.
      await revokeKGIntroTicketsForStudent(req.auth.id, req.auth.schoolId)
      await LearningEvent.create({ studentId: req.auth.id, type: 'logout' })
    }
    ok(res, { loggedOut: true })
  }),
}
