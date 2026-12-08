import { Types } from 'mongoose'
import { TeacherTeachingSession } from '../models/TeacherTeachingSession'
import { ApiError } from '../utils/ApiError'
import {
  getPublishedLesson,
  getTeacherPortalContext,
  listPublishedCurriculum,
  requireAssignedClassroom,
} from './teacher-portal.service'

function isDuplicateKey(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000
}

function sessionView(session: {
  _id: Types.ObjectId
  classId: Types.ObjectId
  grade: number
  className: string
  sectionName?: string
  division?: 'A' | 'B' | 'C' | 'D'
  levelId: Types.ObjectId
  lessonId: Types.ObjectId
  currentActivityId?: Types.ObjectId
  notes?: string
  status: 'active' | 'completed' | 'cancelled'
  reportedCoverage: boolean
  startedAt: Date
  completedAt?: Date
  updatedAt: Date
}) {
  return {
    id: session._id.toString(),
    classId: session.classId.toString(),
    grade: session.grade,
    className: session.className,
    sectionName: session.sectionName || null,
    division: session.division || null,
    levelId: session.levelId.toString(),
    lessonId: session.lessonId.toString(),
    currentActivityId: session.currentActivityId?.toString() || null,
    notes: session.notes || '',
    status: session.status,
    reportedCoverage: session.reportedCoverage,
    startedAt: session.startedAt,
    completedAt: session.completedAt || null,
    updatedAt: session.updatedAt,
  }
}

export const TeacherStudioService = {
  async classrooms(schoolId: string, teacherId: string) {
    const context = await getTeacherPortalContext(schoolId, teacherId)
    return context.classrooms
  },

  async curriculum(schoolId: string, teacherId: string, classId: string, division?: 'A' | 'B' | 'C' | 'D') {
    const context = await getTeacherPortalContext(schoolId, teacherId)
    return listPublishedCurriculum(context, classId, false, division)
  },

  async lesson(schoolId: string, teacherId: string, classId: string, lessonId: string, division?: 'A' | 'B' | 'C' | 'D') {
    const context = await getTeacherPortalContext(schoolId, teacherId)
    return getPublishedLesson(context, classId, lessonId, division)
  },

  async listSessions(
    schoolId: string,
    teacherId: string,
    status?: 'active' | 'completed' | 'cancelled',
  ) {
    await getTeacherPortalContext(schoolId, teacherId)
    const query: Record<string, unknown> = { schoolId, teacherId }
    if (status) query.status = status
    const sessions = await TeacherTeachingSession.find(query).sort({ startedAt: -1 }).limit(30)
    return sessions.map(sessionView)
  },

  async getSession(schoolId: string, teacherId: string, id: string) {
    await getTeacherPortalContext(schoolId, teacherId)
    const session = await TeacherTeachingSession.findOne({ _id: id, schoolId, teacherId })
    if (!session) throw ApiError.notFound('Teaching session not found')
    return sessionView(session)
  },

  async startSession(
    schoolId: string,
    teacherId: string,
    input: { classId: string; sectionName?: string; division?: 'A' | 'B' | 'C' | 'D'; lessonId: string },
  ) {
    const context = await getTeacherPortalContext(schoolId, teacherId)
    const classroom = await requireAssignedClassroom(context, input.classId, input.sectionName, input.division)
    const lesson = await getPublishedLesson(context, classroom.classId, input.lessonId, classroom.selectedDivision || undefined)
    const existing = await TeacherTeachingSession.findOne({ schoolId, teacherId, status: 'active' })
      .select('_id').lean()
    if (existing) throw ApiError.conflict('Resume or finish your active classroom session before starting another')
    try {
      const session = await TeacherTeachingSession.create({
        schoolId,
        teacherId,
        classId: classroom.classId,
        grade: classroom.grade,
        className: classroom.className,
        ...(classroom.selectedSectionName ? { sectionName: classroom.selectedSectionName } : {}),
        ...(classroom.selectedDivision ? { division: classroom.selectedDivision } : {}),
        levelId: lesson.level.id,
        lessonId: lesson.lesson.id,
        ...(lesson.lesson.activities?.[0] ? { currentActivityId: lesson.lesson.activities[0].id } : {}),
        status: 'active',
        reportedCoverage: false,
        startedAt: new Date(),
      })
      return sessionView(session)
    } catch (error) {
      if (isDuplicateKey(error)) {
        throw ApiError.conflict('Resume or finish your active classroom session before starting another')
      }
      throw error
    }
  },

  async updatePosition(
    schoolId: string,
    teacherId: string,
    id: string,
    activityId: string | null,
  ) {
    const session = await TeacherTeachingSession.findOne({ _id: id, schoolId, teacherId, status: 'active' })
    if (!session) throw ApiError.notFound('Active teaching session not found')
    const lesson = await getPublishedLesson(
      await getTeacherPortalContext(schoolId, teacherId),
      session.classId.toString(),
      session.lessonId.toString(),
      session.division,
    )
    const activity = activityId
      ? lesson.lesson.activities?.find((item) => item.id === activityId)
      : undefined
    if (activityId && !activity) throw ApiError.badRequest('Choose an activity from this published lesson')
    session.currentActivityId = activity ? new Types.ObjectId(activity.id) : undefined
    await session.save()
    return sessionView(session)
  },

  async completeSession(schoolId: string, teacherId: string, id: string) {
    const context = await getTeacherPortalContext(schoolId, teacherId)
    const session = await TeacherTeachingSession.findOne({ _id: id, schoolId, teacherId, status: 'active' })
    if (!session) throw ApiError.notFound('Active teaching session not found')
    await requireAssignedClassroom(context, session.classId.toString(), session.sectionName, session.division)
    const completed = await TeacherTeachingSession.findOneAndUpdate(
      { _id: session._id, schoolId, teacherId, status: 'active' },
      { $set: { status: 'completed', reportedCoverage: true, completedAt: new Date() } },
      { new: true, runValidators: true },
    )
    if (!completed) throw ApiError.conflict('This teaching session has already ended')
    return sessionView(completed)
  },

  async saveNotes(schoolId: string, teacherId: string, id: string, notes: string) {
    const context = await getTeacherPortalContext(schoolId, teacherId)
    const session = await TeacherTeachingSession.findOne({ _id: id, schoolId, teacherId, status: 'active' })
    if (!session) throw ApiError.notFound('Active teaching session not found')
    await requireAssignedClassroom(context, session.classId.toString(), session.sectionName, session.division)
    session.notes = notes
    await session.save()
    return sessionView(session)
  },

  async cancelSession(schoolId: string, teacherId: string, id: string) {
    await getTeacherPortalContext(schoolId, teacherId)
    const session = await TeacherTeachingSession.findOne({ _id: id, schoolId, teacherId, status: 'active' })
    if (!session) throw ApiError.notFound('Active teaching session not found')
    session.status = 'cancelled'
    session.reportedCoverage = false
    session.completedAt = undefined
    await session.save()
    return sessionView(session)
  },
}
