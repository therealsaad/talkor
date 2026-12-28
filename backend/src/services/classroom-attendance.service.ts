import { Types } from 'mongoose'
import { AcademicPeriod } from '../models/AcademicPeriod'
import { ClassroomAttendanceSession, type ClassroomAttendanceStatus } from '../models/ClassroomAttendanceSession'
import { Student } from '../models/Student'
import { TeacherTeachingPlan } from '../models/TeacherTeachingPlan'
import { TeacherTeachingSession } from '../models/TeacherTeachingSession'
import { ApiError } from '../utils/ApiError'
import {
  getTeacherPortalContext,
  requireAssignedClassroom,
  type TeacherPortalClassroom,
  type TeacherPortalContext,
} from './teacher-portal.service'

type AttendanceRecordInput = {
  studentId: string
  status: ClassroomAttendanceStatus
  note?: string
}

function dateAtStart(value: string) {
  return new Date(`${value}T00:00:00.000Z`)
}

function dateAtEnd(value: string) {
  return new Date(`${value}T23:59:59.999Z`)
}

function safeCsv(value: unknown) {
  const text = String(value ?? '')
  if (/^[=+@\-]/.test(text)) return `'${text}`
  if (text.includes('"') || text.includes(',') || text.includes('\n')) return `"${text.replace(/"/g, '""')}"`
  return text
}

function summary(records: Array<{ status: ClassroomAttendanceStatus }>, eligibleCount: number) {
  const counts = {
    eligible: eligibleCount,
    present: records.filter((record) => record.status === 'present').length,
    absent: records.filter((record) => record.status === 'absent').length,
    late: records.filter((record) => record.status === 'late').length,
    excused: records.filter((record) => record.status === 'excused').length,
    unmarked: records.filter((record) => record.status === 'unmarked').length,
  }
  const denominator = counts.present + counts.late + counts.absent
  return {
    ...counts,
    attendanceRate: denominator ? Math.round(((counts.present + counts.late) / denominator) * 1000) / 10 : null,
  }
}

function sessionView(session: InstanceType<typeof ClassroomAttendanceSession>) {
  return {
    id: session._id.toString(),
    schoolId: session.schoolId.toString(),
    teacherId: session.teacherId.toString(),
    classId: session.classId.toString(),
    grade: session.grade,
    className: session.className,
    sectionName: session.sectionName || null,
    division: session.division || null,
    attendanceDate: session.attendanceDate.toISOString().slice(0, 10),
    academicPeriodId: session.academicPeriodId?.toString() || null,
    teachingSessionId: session.teachingSessionId?.toString() || null,
    teachingPlanId: session.teachingPlanId?.toString() || null,
    sessionStartTime: session.sessionStartTime?.toISOString() || null,
    status: session.status,
    revision: session.revision,
    eligibleRoster: session.eligibleRoster.map((student) => ({
      studentId: student.studentId.toString(),
      fullName: student.fullName,
      rollNumber: student.rollNumber,
    })),
    records: session.records.map((record) => ({
      studentId: record.studentId.toString(),
      fullName: record.fullName,
      rollNumber: record.rollNumber,
      status: record.status,
      note: record.note || '',
      recordedAt: record.recordedAt,
      updatedAt: record.updatedAt,
    })),
    finalizedAt: session.finalizedAt || null,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    summary: summary(session.records, session.eligibleRoster.length),
  }
}

async function authorizedContext(schoolId: string, teacherId: string) {
  return getTeacherPortalContext(schoolId, teacherId)
}

async function authorizedClassroom(
  context: TeacherPortalContext,
  classId: string,
  sectionName?: string,
  division?: 'A' | 'B' | 'C' | 'D',
) {
  return requireAssignedClassroom(context, classId, sectionName, division)
}

async function loadRoster(
  schoolId: string,
  classroom: TeacherPortalClassroom & {
    selectedSectionName: string | null
    selectedDivision: 'A' | 'B' | 'C' | 'D' | null
  },
) {
  const query: Record<string, unknown> = {
    schoolId,
    grade: classroom.grade,
    status: 'active',
  }
  if (classroom.selectedSectionName) query.className = classroom.selectedSectionName
  if (classroom.selectedDivision) query.division = classroom.selectedDivision
  const students = await Student.find(query)
    .select('_id fullName rollNumber')
    .sort({ className: 1, rollNumber: 1, fullName: 1 })
    .lean()
  return students.map((student) => ({
    studentId: student._id,
    fullName: student.fullName,
    rollNumber: student.rollNumber,
  }))
}

async function validateAttendanceLinks(
  schoolId: string,
  teacherId: string,
  classroom: TeacherPortalClassroom & {
    selectedSectionName: string | null
    selectedDivision: 'A' | 'B' | 'C' | 'D' | null
  },
  input: { teachingSessionId?: string; teachingPlanId?: string; academicPeriodId?: string },
) {
  let teachingSessionId: Types.ObjectId | undefined
  let teachingPlanId: Types.ObjectId | undefined
  let academicPeriodId: Types.ObjectId | undefined
  if (input.teachingSessionId) {
    const session = await TeacherTeachingSession.findOne({
      _id: input.teachingSessionId,
      schoolId,
      teacherId,
      classId: classroom.classId,
      ...(classroom.selectedSectionName ? { sectionName: classroom.selectedSectionName } : {}),
      ...(classroom.selectedDivision ? { division: classroom.selectedDivision } : {}),
    }).select('_id').lean()
    if (!session) throw ApiError.badRequest('Choose a teaching session from this assigned classroom')
    teachingSessionId = session._id
  }
  if (input.teachingPlanId) {
    const plan = await TeacherTeachingPlan.findOne({
      _id: input.teachingPlanId,
      schoolId,
      teacherId,
      classId: classroom.classId,
      ...(classroom.selectedSectionName ? { sectionName: classroom.selectedSectionName } : {}),
      ...(classroom.selectedDivision ? { division: classroom.selectedDivision } : {}),
    }).select('_id').lean()
    if (!plan) throw ApiError.badRequest('Choose a teaching plan from this assigned classroom')
    teachingPlanId = plan._id
  }
  if (input.academicPeriodId) {
    const period = await AcademicPeriod.findOne({ _id: input.academicPeriodId, schoolId })
      .select('_id').lean()
    if (!period) throw ApiError.badRequest('Choose an academic period belonging to this school')
    academicPeriodId = period._id
  }
  return { teachingSessionId, teachingPlanId, academicPeriodId }
}

function attendanceFilters(schoolId: string, filters: {
  classId?: string
  sectionName?: string
  division?: 'A' | 'B' | 'C' | 'D'
  from?: string
  to?: string
  status?: 'draft' | 'finalized'
  studentId?: string
}) {
  const query: Record<string, unknown> = { schoolId }
  if (filters.classId) query.classId = filters.classId
  if (filters.sectionName) query.sectionName = filters.sectionName
  if (filters.division) query.division = filters.division
  if (filters.status) query.status = filters.status
  if (filters.studentId) query['records.studentId'] = filters.studentId
  if (filters.from || filters.to) {
    query.attendanceDate = {
      ...(filters.from ? { $gte: dateAtStart(filters.from) } : {}),
      ...(filters.to ? { $lte: dateAtEnd(filters.to) } : {}),
    }
  }
  return query
}

export const ClassroomAttendanceService = {
  async classrooms(schoolId: string, teacherId: string) {
    const context = await authorizedContext(schoolId, teacherId)
    return context.classrooms.map((classroom) => ({
      classId: classroom.classId,
      grade: classroom.grade,
      className: classroom.className,
      sectionName: classroom.sectionName,
      division: classroom.division,
      sectionOptions: classroom.sectionOptions,
    }))
  },

  async roster(
    schoolId: string,
    teacherId: string,
    classId: string,
    sectionName?: string,
    division?: 'A' | 'B' | 'C' | 'D',
  ) {
    const context = await authorizedContext(schoolId, teacherId)
    const classroom = await authorizedClassroom(context, classId, sectionName, division)
    const eligibleRoster = await loadRoster(schoolId, classroom)
    return {
      classId: classroom.classId,
      grade: classroom.grade,
      className: classroom.className,
      sectionName: classroom.selectedSectionName,
      division: classroom.selectedDivision,
      students: eligibleRoster.map((student) => ({
        studentId: student.studentId.toString(),
        fullName: student.fullName,
        rollNumber: student.rollNumber,
      })),
      teachingSessions: await TeacherTeachingSession.find({
        schoolId,
        teacherId,
        classId: classroom.classId,
        ...(classroom.selectedSectionName ? { sectionName: classroom.selectedSectionName } : {}),
        ...(classroom.selectedDivision ? { division: classroom.selectedDivision } : {}),
      }).select('_id levelId lessonId status startedAt completedAt').sort({ startedAt: -1 }).limit(30).lean(),
      teachingPlans: await TeacherTeachingPlan.find({
        schoolId,
        teacherId,
        classId: classroom.classId,
        ...(classroom.selectedSectionName ? { sectionName: classroom.selectedSectionName } : {}),
        ...(classroom.selectedDivision ? { division: classroom.selectedDivision } : {}),
        status: { $ne: 'cancelled' },
      }).select('_id title plannedAt levelId lessonId status').sort({ plannedAt: -1 }).limit(30).lean(),
    }
  },

  async createDraft(schoolId: string, teacherId: string, input: {
    classId: string
    sectionName?: string
    division?: 'A' | 'B' | 'C' | 'D'
    attendanceDate: string
    teachingSessionId?: string
    teachingPlanId?: string
    academicPeriodId?: string
    sessionStartTime?: string
  }) {
    const context = await authorizedContext(schoolId, teacherId)
    const classroom = await authorizedClassroom(context, input.classId, input.sectionName, input.division)
    const links = await validateAttendanceLinks(schoolId, teacherId, classroom, input)
    const attendanceDate = dateAtStart(input.attendanceDate)
    const eligibleRoster = await loadRoster(schoolId, classroom)
    const sectionKey = classroom.selectedSectionName || 'all'
    const sessionKey = links.teachingSessionId
      ? links.teachingSessionId.toString()
      : `standalone:${input.attendanceDate}:${classroom.classId}:${classroom.selectedDivision || 'all'}:${sectionKey}`
    const attendanceKey = `${schoolId}:${teacherId}:${sessionKey}`

    const existing = await ClassroomAttendanceSession.findOne({ attendanceKey, schoolId, teacherId })
    if (existing) return sessionView(existing)
    const records = eligibleRoster.map((student) => ({
      studentId: student.studentId,
      fullName: student.fullName,
      rollNumber: student.rollNumber,
      status: 'unmarked' as const,
      recordedAt: new Date(),
      updatedAt: new Date(),
    }))
    try {
      const session = await ClassroomAttendanceSession.create({
        schoolId,
        teacherId,
        classId: classroom.classId,
        grade: classroom.grade,
        className: classroom.className,
        ...(classroom.selectedSectionName ? { sectionName: classroom.selectedSectionName } : {}),
        ...(classroom.selectedDivision ? { division: classroom.selectedDivision } : {}),
        attendanceDate,
        ...links,
        ...(input.sessionStartTime ? { sessionStartTime: new Date(input.sessionStartTime) } : {}),
        status: 'draft',
        attendanceKey,
        revision: 0,
        eligibleRoster,
        records,
      })
      return sessionView(session)
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) {
        const duplicate = await ClassroomAttendanceSession.findOne({ attendanceKey, schoolId, teacherId })
        if (duplicate) return sessionView(duplicate)
      }
      throw error
    }
  },

  async get(schoolId: string, teacherId: string, id: string) {
    const session = await ClassroomAttendanceSession.findOne({ _id: id, schoolId, teacherId })
    if (!session) throw ApiError.notFound('Attendance session not found')
    return sessionView(session)
  },

  async update(schoolId: string, teacherId: string, id: string, revision: number, records: AttendanceRecordInput[]) {
    const session = await ClassroomAttendanceSession.findOne({ _id: id, schoolId, teacherId })
    if (!session) throw ApiError.notFound('Attendance session not found')
    if (session.revision !== revision) throw ApiError.conflict('Attendance changed elsewhere. Refresh and retry.')
    const eligible = new Map(session.eligibleRoster.map((student) => [student.studentId.toString(), student]))
    if (records.some((record) => !eligible.has(record.studentId))) {
      throw ApiError.badRequest('Every attendance record must belong to the session roster snapshot')
    }
    const recordMap = new Map(records.map((record) => [record.studentId, record]))
    const now = new Date()
    const nextRecords = session.eligibleRoster.map((student) => {
      const studentId = student.studentId.toString()
      const record = recordMap.get(studentId)
      return {
        studentId: student.studentId,
        fullName: student.fullName,
        rollNumber: student.rollNumber,
        status: record?.status || 'unmarked',
        ...(record?.note ? { note: record.note } : {}),
        recordedAt: session.records.find((item) => item.studentId.toString() === studentId)?.recordedAt || now,
        updatedAt: now,
      }
    })
    const updated = await ClassroomAttendanceSession.findOneAndUpdate(
      { _id: session._id, schoolId, teacherId, revision },
      { $set: { records: nextRecords, revision: revision + 1 } },
      { new: true, runValidators: true },
    )
    if (!updated) throw ApiError.conflict('Attendance changed concurrently. Refresh and retry.')
    return sessionView(updated)
  },

  async finalize(schoolId: string, teacherId: string, id: string, revision: number) {
    const finalized = await ClassroomAttendanceSession.findOneAndUpdate(
      { _id: id, schoolId, teacherId, status: 'draft', revision },
      { $set: { status: 'finalized', finalizedAt: new Date(), revision: revision + 1 } },
      { new: true, runValidators: true },
    )
    if (!finalized) {
      const existing = await ClassroomAttendanceSession.findOne({ _id: id, schoolId, teacherId })
      if (!existing) throw ApiError.notFound('Attendance session not found')
      if (existing.status === 'finalized') return sessionView(existing)
      throw ApiError.conflict('Attendance changed concurrently. Refresh and retry.')
    }
    return sessionView(finalized)
  },

  async list(schoolId: string, teacherId: string, filters: {
    classId?: string
    sectionName?: string
    division?: 'A' | 'B' | 'C' | 'D'
    from?: string
    to?: string
    status?: 'draft' | 'finalized'
    studentId?: string
    page: number
    limit: number
  }) {
    const context = await authorizedContext(schoolId, teacherId)
    if (filters.classId) await authorizedClassroom(context, filters.classId, filters.sectionName, filters.division)
    const query = attendanceFilters(schoolId, filters)
    query.teacherId = teacherId
    const [sessions, total] = await Promise.all([
      ClassroomAttendanceSession.find(query).sort({ attendanceDate: -1, updatedAt: -1 }).skip((filters.page - 1) * filters.limit).limit(filters.limit),
      ClassroomAttendanceSession.countDocuments(query),
    ])
    return {
      items: sessions.map(sessionView),
      total,
      page: filters.page,
      limit: filters.limit,
    }
  },

  async analytics(schoolId: string, teacherId: string, filters: {
    classId?: string
    sectionName?: string
    division?: 'A' | 'B' | 'C' | 'D'
    from?: string
    to?: string
  }) {
    const context = await authorizedContext(schoolId, teacherId)
    if (filters.classId) await authorizedClassroom(context, filters.classId, filters.sectionName, filters.division)
    const query = attendanceFilters(schoolId, filters)
    query.teacherId = teacherId
    query.status = 'finalized'
    const sessions = await ClassroomAttendanceSession.find(query).sort({ attendanceDate: 1 })
    const daily = new Map<string, { date: string; eligible: number; present: number; absent: number; late: number; excused: number; unmarked: number }>()
    const studentMap = new Map<string, {
      studentId: string
      fullName: string
      rollNumber: string
      observations: number
      present: number
      absent: number
      late: number
      excused: number
      unmarked: number
    }>()
    for (const session of sessions) {
      const date = session.attendanceDate.toISOString().slice(0, 10)
      const counts = summary(session.records, session.eligibleRoster.length)
      const day = daily.get(date) || { date, eligible: 0, present: 0, absent: 0, late: 0, excused: 0, unmarked: 0 }
      day.eligible += counts.eligible
      day.present += counts.present
      day.absent += counts.absent
      day.late += counts.late
      day.excused += counts.excused
      day.unmarked += counts.unmarked
      daily.set(date, day)
      for (const record of session.records) {
        const id = record.studentId.toString()
        const item = studentMap.get(id) || {
          studentId: id,
          fullName: record.fullName,
          rollNumber: record.rollNumber,
          observations: 0,
          present: 0,
          absent: 0,
          late: 0,
          excused: 0,
          unmarked: 0,
        }
        item.observations++
        item[record.status]++
        studentMap.set(id, item)
      }
    }
    const dailyTrends = [...daily.values()].map((day) => {
      const denominator = day.present + day.late + day.absent
      return {
        ...day,
        attendanceRate: denominator ? Math.round(((day.present + day.late) / denominator) * 1000) / 10 : null,
      }
    })
    const weekly = new Map<string, { date: string; eligible: number; present: number; absent: number; late: number; excused: number; unmarked: number }>()
    const monthly = new Map<string, { date: string; eligible: number; present: number; absent: number; late: number; excused: number; unmarked: number }>()
    for (const day of daily.values()) {
      const date = new Date(`${day.date}T00:00:00.000Z`)
      const monday = new Date(date)
      monday.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7))
      const weekKey = monday.toISOString().slice(0, 10)
      const week = weekly.get(weekKey) || { date: weekKey, eligible: 0, present: 0, absent: 0, late: 0, excused: 0, unmarked: 0 }
      week.eligible += day.eligible
      week.present += day.present
      week.absent += day.absent
      week.late += day.late
      week.excused += day.excused
      week.unmarked += day.unmarked
      weekly.set(weekKey, week)
      const monthKey = day.date.slice(0, 7)
      const month = monthly.get(monthKey) || { date: monthKey, eligible: 0, present: 0, absent: 0, late: 0, excused: 0, unmarked: 0 }
      month.eligible += day.eligible
      month.present += day.present
      month.absent += day.absent
      month.late += day.late
      month.excused += day.excused
      month.unmarked += day.unmarked
      monthly.set(monthKey, month)
    }
    const trendView = (items: Iterable<{
      date: string
      eligible: number
      present: number
      absent: number
      late: number
      excused: number
      unmarked: number
    }>) => [...items].map((item) => {
      const denominator = item.present + item.late + item.absent
      return {
        ...item,
        attendanceRate: denominator ? Math.round(((item.present + item.late) / denominator) * 1000) / 10 : null,
      }
    })
    const studentSummaries = [...studentMap.values()].map((student) => {
      const denominator = student.present + student.late + student.absent
      return {
        ...student,
        attendanceRate: denominator ? Math.round(((student.present + student.late) / denominator) * 1000) / 10 : null,
      }
    })
    const totals = sessions.reduce((acc, session) => {
      const counts = summary(session.records, session.eligibleRoster.length)
      acc.eligible += counts.eligible
      acc.present += counts.present
      acc.absent += counts.absent
      acc.late += counts.late
      acc.excused += counts.excused
      acc.unmarked += counts.unmarked
      return acc
    }, { eligible: 0, present: 0, absent: 0, late: 0, excused: 0, unmarked: 0 })
    const denominator = totals.present + totals.late + totals.absent
    return {
      metricDefinition: 'Attendance rate = (Present + Late) / (Present + Late + Absent) × 100. Excused and unmarked records are excluded.',
      sessionsIncluded: sessions.length,
      observationsIncluded: studentSummaries.reduce((total, student) => total + student.observations, 0),
      totals: {
        ...totals,
        attendanceRate: denominator ? Math.round(((totals.present + totals.late) / denominator) * 1000) / 10 : null,
      },
      dailyTrends,
      weeklyTrends: trendView(weekly.values()),
      monthlyTrends: trendView(monthly.values()),
      studentSummaries,
    }
  },

  async csv(schoolId: string, teacherId: string, filters: {
    id?: string
    studentId?: string
    classId?: string
    sectionName?: string
    division?: 'A' | 'B' | 'C' | 'D'
    from?: string
    to?: string
  }) {
    const context = await authorizedContext(schoolId, teacherId)
    if (filters.classId) await authorizedClassroom(context, filters.classId, filters.sectionName, filters.division)
    let sessions: InstanceType<typeof ClassroomAttendanceSession>[] = []
    if (filters.id) {
      const session = await ClassroomAttendanceSession.findOne({ _id: filters.id, schoolId, teacherId })
      if (!session) throw ApiError.notFound('Attendance session not found')
      sessions = [session]
    } else {
      const query = attendanceFilters(schoolId, filters)
      query.teacherId = teacherId
      sessions = await ClassroomAttendanceSession.find(query).sort({ attendanceDate: -1 }).limit(500)
    }
    const rows: string[][] = [[
      'Attendance Date', 'Class', 'Section', 'Status', 'Student Name', 'Roll Number',
      'Attendance Status', 'Note', 'Eligible Students', 'Present', 'Absent', 'Late', 'Excused', 'Unmarked', 'Attendance Rate',
    ]]
    for (const session of sessions) {
      const counts = summary(session.records, session.eligibleRoster.length)
      const records = filters.studentId
        ? session.records.filter((record) => record.studentId.toString() === filters.studentId)
        : session.records
      for (const record of records) {
        rows.push([
          session.attendanceDate.toISOString().slice(0, 10),
          session.className,
          session.sectionName || '',
          session.status,
          record.fullName,
          record.rollNumber,
          record.status,
          record.note || '',
          String(counts.eligible),
          String(counts.present),
          String(counts.absent),
          String(counts.late),
          String(counts.excused),
          String(counts.unmarked),
          counts.attendanceRate === null ? 'Unavailable' : `${counts.attendanceRate}%`,
        ])
      }
      if (!records.length && session.eligibleRoster.length === 0) {
        rows.push([
          session.attendanceDate.toISOString().slice(0, 10),
          session.className,
          session.sectionName || '',
          session.status,
          '',
          '',
          '',
          '',
          '0', '0', '0', '0', '0', '0', 'Unavailable',
        ])
      }
    }
    return rows.map((row) => row.map(safeCsv).join(',')).join('\r\n') + '\r\n'
  },

  summaryContract(session: InstanceType<typeof ClassroomAttendanceSession>) {
    return {
      sessionId: session._id.toString(),
      attendanceDate: session.attendanceDate.toISOString().slice(0, 10),
      status: session.status,
      summary: summary(session.records, session.eligibleRoster.length),
    }
  },
}
