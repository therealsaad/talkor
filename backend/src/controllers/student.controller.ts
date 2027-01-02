import { Request, Response } from 'express'
import { catchAsync } from '../utils/catchAsync'
import { ok } from '../utils/ApiResponse'
import { StudentService } from '../services/student.service'
import { ProgressService } from '../services/progress.service'
import { ApiError } from '../utils/ApiError'
import { AnalyticsService } from '../services/analytics.service'
import { StudentCurriculumService } from '../services/student-curriculum.service'
import { StudentLessonFastService } from '../services/student-lesson-fast.service'
import { Progress } from '../models/Progress'
import { CurriculumAccessService } from '../services/curriculum-access.service'
import { Student } from '../models/Student'
import { School } from '../models/School'
import { HomePractice, homePracticeUnitKey } from '../models/HomePractice'
import { Types } from 'mongoose'
import { teacherStudentFilter } from '../services/teacher-student-access.service'

export const StudentController = {
  list: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth) throw ApiError.unauthorized()
    const { search, grade, className, division, status, page, limit, sort } = req.query as unknown as {
      search?: string; grade?: number; className?: string; division?: 'A' | 'B' | 'C' | 'D'; status?: 'active' | 'inactive'; page: number; limit: number; sort?: string
    }
    const { students, total } = await StudentService.list({ schoolId: req.auth.schoolId, search, grade, className, division, status, page, limit, sort, teacherId: req.auth.role === 'TEACHER' ? req.auth.id : undefined })
    ok(res, { students, total, page, limit })
  }),

  get: catchAsync(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'private, no-store')
    if (!req.auth) throw ApiError.unauthorized()
    const detail = await AnalyticsService.studentDetail(req.auth.schoolId, req.params.id, req.auth.role === 'TEACHER' ? req.auth.id : undefined)
    if (!detail) throw ApiError.notFound('Student not found')
    const progressDocs = await Progress.find({ studentId: req.params.id }).select('levels').lean()
    const completedActivities = progressDocs.reduce((total, doc) => total + doc.levels.reduce(
      (levelTotal, level) => levelTotal + level.lessons.reduce((lessonTotal, lesson) => lessonTotal + lesson.completedActivityIds.length, 0), 0,
    ), 0)
    const completedLessons = progressDocs.reduce((total, doc) => total + doc.levels.reduce(
      (levelTotal, level) => levelTotal + level.lessons.filter((lesson) => lesson.completed).length, 0,
    ), 0)
    if (req.auth.role === 'TEACHER') await teacherStudentFilter(req.auth.schoolId, req.auth.id)
    ok(res, { ...detail.student, progress: { ...detail.progress, completedActivities, completedLessons }, recentAttempts: detail.recentAttempts, homePractice: detail.homePractice })
  }),

  homePracticeAudio: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth) throw ApiError.unauthorized()
    if (!Types.ObjectId.isValid(req.params.id)) throw ApiError.notFound('Student not found')
    const unitKey = homePracticeUnitKey(req.params.unitKey)
    if (!unitKey) throw ApiError.notFound('Home practice recording not found')
    const student = await StudentService.getById(
      req.auth.schoolId, req.params.id, req.auth.role === 'TEACHER' ? req.auth.id : undefined,
    )
    if (unitKey === 'CLASS1_L01_FIRST_DAY' && student.grade !== 1) {
      throw ApiError.notFound('Home practice recording not found')
    }
    const submission = await HomePractice.findOne({ studentId: student._id, unitKey })
      .select('audioData audioContentType')
    if (!submission?.audioData) throw ApiError.notFound('Home practice recording not found')
    if (req.auth.role === 'TEACHER') await teacherStudentFilter(req.auth.schoolId, req.auth.id)
    res.setHeader('Content-Type', submission.audioContentType || 'application/octet-stream')
    res.setHeader('Content-Length', submission.audioData.length)
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.send(submission.audioData)
  }),

  create: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth) throw ApiError.unauthorized()
    if (req.auth.role === 'TEACHER' && req.body.division !== undefined) {
      throw ApiError.forbidden('Only a school administrator can assign a student division')
    }
    if (req.body.grade === 0 && req.auth.role !== 'SCHOOL_ADMIN') {
      throw ApiError.forbidden('Only a school administrator can create a Kindergarten preview student')
    }
    if (req.body.kgAlphabetPilotEnabled && (req.auth.role !== 'SCHOOL_ADMIN' || req.body.grade !== 0)) {
      throw ApiError.forbidden('Only a school administrator can enable the KG alphabet pilot for Grade 0')
    }
    const { student, studentCode, assignmentWarning } = await StudentService.create(
      req.auth.schoolId,
      { ...req.body, teacherId: req.auth.role === 'TEACHER' ? req.auth.id : req.body.teacherId },
      req.auth.id,
    )
    // studentCode is only ever returned here, at creation, in plaintext — like a one-time temporary password.
    ok(res, {
      student: {
        id: student._id.toString(), fullName: student.fullName, rollNumber: student.rollNumber,
        grade: student.grade, className: student.className, division: student.division || null, teacherId: student.teacherId?.toString(),
        avatar: student.avatar, avatarType: student.avatarType, status: student.status,
      },
      studentCode,
      ...(assignmentWarning ? { assignmentWarning } : {}),
    }, 201)
  }),

  update: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth) throw ApiError.unauthorized()
    if (req.body.grade === 0 && req.auth.role !== 'SCHOOL_ADMIN') {
      throw ApiError.forbidden('Only a school administrator can assign a student to Kindergarten')
    }
    const student = await StudentService.update(req.auth.schoolId, req.params.id, req.body, req.auth.role === 'TEACHER' ? req.auth.id : undefined)
    ok(res, student)
  }),

  deactivate: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth) throw ApiError.unauthorized()
    const student = await StudentService.deactivate(req.auth.schoolId, req.params.id, req.auth.role === 'TEACHER' ? req.auth.id : undefined)
    ok(res, student)
  }),

  remove: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth) throw ApiError.unauthorized()
    await StudentService.remove(req.auth.schoolId, req.params.id, req.auth.role === 'TEACHER' ? req.auth.id : undefined)
    ok(res, { deleted: true })
  }),

  resetCode: catchAsync(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'private, no-store')
    if (!req.auth) throw ApiError.unauthorized()
    if (!(await School.exists({ _id: req.auth.schoolId, status: 'active' }))) throw ApiError.forbidden()
    const { student, studentCode } = await StudentService.resetCode(req.auth.schoolId, req.params.id, req.auth.role === 'TEACHER' ? req.auth.id : undefined)
    ok(res, { student, studentCode })
  }),

  pinHealth: catchAsync(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'private, no-store')
    if (req.auth?.role !== 'SCHOOL_ADMIN' || req.auth.id !== req.auth.schoolId) throw ApiError.forbidden()
    if (!(await School.exists({ _id: req.auth.schoolId, status: 'active' }))) throw ApiError.forbidden()
    ok(res, await StudentService.pinHealth(req.auth.schoolId, req.params.id))
  }),

  pinRecoveryQueue: catchAsync(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'private, no-store')
    if (req.auth?.role !== 'SCHOOL_ADMIN' || req.auth.id !== req.auth.schoolId) throw ApiError.forbidden()
    if (!(await School.exists({ _id: req.auth.schoolId, status: 'active' }))) throw ApiError.forbidden()
    const page = Number(req.query.page ?? 1)
    if (!Number.isSafeInteger(page) || page < 1 || page > 10000) throw ApiError.badRequest('Invalid page')
    ok(res, await StudentService.pinRecoveryQueue(req.auth.schoolId, page))
  }),

  repairPin: catchAsync(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'private, no-store')
    if (req.auth?.role !== 'SCHOOL_ADMIN' || req.auth.id !== req.auth.schoolId) throw ApiError.forbidden()
    const school = await School.exists({ _id: req.auth.schoolId, status: 'active' })
    if (!school) throw ApiError.forbidden()
    ok(res, await StudentService.repairPin(req.auth.schoolId, req.params.id, req.body.pin))
  }),

  /** Explicit school-admin approval for the NEW ABCD pilot, not the old unpublished KG syllabus. */
  setKGAlphabetPilot: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || req.auth.role !== 'SCHOOL_ADMIN') throw ApiError.forbidden('School administrator required')
    const studentId = String(req.params.id || '')
    if (!Types.ObjectId.isValid(studentId)) throw ApiError.badRequest('Invalid student ID')
    const enabled = req.body?.enabled
    if (typeof enabled !== 'boolean') throw ApiError.badRequest('enabled must be a boolean')
    const student = await Student.findOneAndUpdate(
      { _id: studentId, schoolId: req.auth.schoolId, grade: 0 },
      { $set: { kgAlphabetPilotEnabled: enabled } },
      { new: true, runValidators: true },
    ).select('fullName grade kgAlphabetPilotEnabled')
    if (!student) throw ApiError.notFound('KG student not found in your school')
    ok(res, { studentId: student._id.toString(), enabled: student.kgAlphabetPilotEnabled === true })
  }),

  setKGLevel6Release: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || req.auth.role !== 'SCHOOL_ADMIN') throw ApiError.forbidden('School administrator required')
    const studentId = String(req.params.id || '')
    if (!Types.ObjectId.isValid(studentId)) throw ApiError.badRequest('Invalid student ID')
    const enabled = req.body?.enabled
    if (typeof enabled !== 'boolean') throw ApiError.badRequest('enabled must be a boolean')
    const student = await Student.findOneAndUpdate(
      { _id: studentId, schoolId: req.auth.schoolId, grade: 0 },
      { $set: { kgLevel6ReleaseApproved: enabled } },
      { new: true, runValidators: true },
    ).select('fullName grade kgLevel6ReleaseApproved')
    if (!student) throw ApiError.notFound('KG student not found in your school')
    ok(res, { studentId: student._id.toString(), enabled: student.kgLevel6ReleaseApproved === true })
  }),

  // One-call lesson loading and automatic resumption (server-derived grade).
  nextLesson: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth) throw ApiError.unauthorized()
    ok(res, await StudentLessonFastService.next(req.auth.id))
  }),

  myLesson: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth) throw ApiError.unauthorized()
    ok(res, await StudentLessonFastService.lesson(req.auth.id, req.params.lessonId))
  }),

  // --- Self-service (student role) ---

  myProfile: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth) throw ApiError.unauthorized()
    const student = await StudentService.getById(req.auth.schoolId, req.auth.id)
    ok(res, student)
  }),

  updateMyAvatar: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth) throw ApiError.unauthorized()
    const student = await StudentService.update(req.auth.schoolId, req.auth.id, {
      avatar: req.body.avatar,
      avatarType: req.body.avatarType,
    })
    ok(res, student)
  }),

  // myProgress: catchAsync(async (req: Request, res: Response) => {
  //   if (!req.auth) throw ApiError.unauthorized()
  //   const klass = await CurriculumClass.findOne({ grade: req.query.grade ? Number(req.query.grade) : undefined })
  //   const student = await StudentService.getById(req.auth.schoolId, req.auth.id)
  //   const resolvedClass = klass ?? (await CurriculumClass.findOne({ grade: student.grade }))
  //   if (!resolvedClass) throw ApiError.notFound('No curriculum found for this grade yet')
  //   const progress = await ProgressService.getForStudent(req.auth.id, resolvedClass._id.toString())
  //   ok(res, progress)
  // }),
  myProgress: catchAsync(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized()

  const { curriculumClass } = await CurriculumAccessService.context(req.auth.id)

  const progress = await ProgressService.getForStudent(
    req.auth.id,
    curriculumClass._id.toString()
  )

  ok(res, progress)
}),
  myCurriculum: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth) throw ApiError.unauthorized()
    ok(res, await StudentCurriculumService.get(req.auth.id))
  }),
  myCurrentCurriculum: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth) throw ApiError.unauthorized()
    ok(res, await StudentCurriculumService.current(req.auth.id))
  }),
}
