import { Types } from 'mongoose'
import { ClassroomAttendanceSession, type ClassroomAttendanceStatus } from '../models/ClassroomAttendanceSession'
import { Student } from '../models/Student'
import { Teacher } from '../models/Teacher'
import { CurriculumClass } from '../models/CurriculumClass'
import { AcademicPeriod } from '../models/AcademicPeriod'
import { ApiError } from '../utils/ApiError'
import { csvRow } from './report-csv.service'
import { CLASS_DIVISIONS, type ClassDivision } from '../constants/class-division'

type Filters = {
  from?: string
  to?: string
  academicPeriodId?: string
  grade?: number
  classId?: string
  sectionName?: string
  division?: ClassDivision
  teacherId?: string
  sessionStatus?: 'draft' | 'finalized'
  attendanceStatus?: ClassroomAttendanceStatus
}

function start(value: string) {
  return new Date(`${value}T00:00:00.000Z`)
}

function end(value: string) {
  return new Date(`${value}T23:59:59.999Z`)
}

function recordQuery(schoolId: string, filters: Filters) {
  const query: Record<string, unknown> = { schoolId }
  if (filters.academicPeriodId) query.academicPeriodId = filters.academicPeriodId
  if (filters.grade !== undefined) query.grade = filters.grade
  if (filters.classId) query.classId = filters.classId
  if (filters.sectionName) query.sectionName = filters.sectionName
  if (filters.division) query.division = filters.division
  if (filters.teacherId) query.teacherId = filters.teacherId
  if (filters.sessionStatus) query.status = filters.sessionStatus
  if (filters.attendanceStatus) query.records = { $elemMatch: { status: filters.attendanceStatus } }
  if (filters.from || filters.to) {
    query.attendanceDate = {
      ...(filters.from ? { $gte: start(filters.from) } : {}),
      ...(filters.to ? { $lte: end(filters.to) } : {}),
    }
  }
  return query
}

function attendanceSummary(records: Array<{ studentId?: Types.ObjectId | string; status: ClassroomAttendanceStatus }>) {
  const present = records.filter((record) => record.status === 'present').length
  const absent = records.filter((record) => record.status === 'absent').length
  const late = records.filter((record) => record.status === 'late').length
  const excused = records.filter((record) => record.status === 'excused').length
  const unmarked = records.filter((record) => record.status === 'unmarked').length
  const denominator = present + late + absent
  return {
    present,
    absent,
    late,
    excused,
    unmarked,
    records: records.length,
    uniqueStudents: records.some((record) => record.studentId !== undefined)
      ? new Set(records.map((record) => String(record.studentId))).size
      : records.length,
    attendanceRate: denominator ? Math.round(((present + late) / denominator) * 1000) / 10 : null,
  }
}

function sessionView(session: InstanceType<typeof ClassroomAttendanceSession>) {
  const records = session.records as Array<{ studentId: Types.ObjectId; status: ClassroomAttendanceStatus }>
  return {
    id: session._id.toString(),
    classId: session.classId.toString(),
    teacherId: session.teacherId.toString(),
    grade: session.grade,
    className: session.className,
    sectionName: session.sectionName || null,
    division: session.division || null,
    attendanceDate: session.attendanceDate.toISOString().slice(0, 10),
    academicPeriodId: session.academicPeriodId?.toString() || null,
    teachingSessionId: session.teachingSessionId?.toString() || null,
    teachingPlanId: session.teachingPlanId?.toString() || null,
    status: session.status,
    finalizedAt: session.finalizedAt?.toISOString() || null,
    revision: session.revision,
    eligibleStudents: session.eligibleRoster.length,
    summary: attendanceSummary(records),
  }
}

export const SchoolAttendanceMonitoringService = {
  async filters(schoolId: string) {
    const [periods, classes, teachers] = await Promise.all([
      AcademicPeriod.find({ schoolId }).select('_id label academicYear startDate endDate status').sort({ startDate: -1 }).lean(),
      CurriculumClass.find({ grade: { $gt: 0 }, status: 'active' }).select('_id grade name').sort({ grade: 1, name: 1 }).lean(),
      Teacher.find({ schoolId, status: 'active' }).select('_id name').sort({ name: 1 }).lean(),
    ])
    const sections = await Student.aggregate<{ grade: number; className: string; division: ClassDivision | null }>([
      { $match: { schoolId: new Types.ObjectId(schoolId), status: 'active', grade: { $gt: 0 }, className: { $type: 'string', $ne: '' } } },
      { $group: { _id: { grade: '$grade', className: '$className', division: { $ifNull: ['$division', null] } } } },
      { $project: { _id: 0, grade: '$_id.grade', className: '$_id.className', division: '$_id.division' } },
      { $sort: { grade: 1, division: 1, className: 1 } },
    ])
    return {
      periods: periods.map((period) => ({
        id: period._id.toString(), label: period.label, academicYear: period.academicYear,
        startDate: period.startDate.toISOString().slice(0, 10), endDate: period.endDate.toISOString().slice(0, 10),
        status: period.status,
      })),
      classes: classes.map((klass) => ({ id: klass._id.toString(), grade: klass.grade, name: klass.name })),
      sections,
      divisions: CLASS_DIVISIONS,
      teachers: teachers.map((teacher) => ({ id: teacher._id.toString(), name: teacher.name })),
    }
  },

  async overview(schoolId: string, filters: Filters) {
    const query = recordQuery(schoolId, filters)
    const sessions = await ClassroomAttendanceSession.find(query).sort({ attendanceDate: -1, updatedAt: -1 })
    const finalized = sessions.filter((session) => session.status === 'finalized')
    const drafts = sessions.filter((session) => session.status === 'draft')
    const records = finalized.flatMap((session) => session.records.map((record) => ({
      studentId: record.studentId,
      status: record.status,
    })))
    const summary = attendanceSummary(records)
    const uniqueStudentIds = new Set(records.map((record) => record.studentId.toString()))

    const teacherIds = [...new Set(sessions.map((session) => session.teacherId.toString()))]
    const teachers = await Teacher.find({ _id: { $in: teacherIds }, schoolId }).select('_id name').lean()
    const teacherNames = new Map(teachers.map((teacher) => [teacher._id.toString(), teacher.name]))
    const classroomMap = new Map<string, {
      classId: string
      grade: number
      className: string
      sectionName: string | null
      division: ClassDivision | null
      teacherIds: Set<string>
      finalizedSessions: number
      draftSessions: number
      records: Array<{ studentId: Types.ObjectId; status: ClassroomAttendanceStatus }>
    }>()
    for (const session of sessions) {
      const key = `${session.classId.toString()}::${session.sectionName || ''}::${session.division || ''}`
      const item = classroomMap.get(key) || {
        classId: session.classId.toString(),
        grade: session.grade,
        className: session.className,
        sectionName: session.sectionName || null,
        division: session.division || null,
        teacherIds: new Set<string>(),
        finalizedSessions: 0,
        draftSessions: 0,
        records: [],
      }
      item.teacherIds.add(session.teacherId.toString())
      if (session.status === 'finalized') {
        item.finalizedSessions++
        item.records.push(...session.records.map((record) => ({ studentId: record.studentId, status: record.status })))
      } else {
        item.draftSessions++
      }
      classroomMap.set(key, item)
    }

    const dateMap = new Map<string, Array<{ studentId: Types.ObjectId; status: ClassroomAttendanceStatus }>>()
    for (const session of finalized) {
      const key = session.attendanceDate.toISOString().slice(0, 10)
      dateMap.set(key, [...(dateMap.get(key) || []), ...session.records.map((record) => ({
        studentId: record.studentId,
        status: record.status,
      }))])
    }

    return {
      filters,
      totals: {
        ...summary,
        uniqueStudents: uniqueStudentIds.size,
        finalizedSessions: finalized.length,
        pendingSessions: drafts.length,
        attendanceRecords: summary.records,
      },
      trends: [...dateMap.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([date, rows]) => ({
        date,
        ...attendanceSummary(rows),
      })),
      classrooms: [...classroomMap.values()].map((item) => ({
        classId: item.classId,
        grade: item.grade,
        className: item.className,
        sectionName: item.sectionName,
        division: item.division,
        teacherNames: [...item.teacherIds].map((id) => teacherNames.get(id) || 'Unknown teacher'),
        finalizedSessions: item.finalizedSessions,
        pendingSessions: item.draftSessions,
        ...attendanceSummary(item.records),
      })),
      sessions: sessions.map(sessionView),
    }
  },

  async classroom(schoolId: string, id: string) {
    if (!Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid attendance session ID')
    const session = await ClassroomAttendanceSession.findOne({ _id: id, schoolId })
    if (!session) throw ApiError.notFound('Attendance session not found')
    const [teacher] = await Teacher.find({ _id: session.teacherId, schoolId }).select('_id name email').lean()
    return {
      ...sessionView(session),
      teacherName: teacher?.name || 'Unknown teacher',
      records: session.records.map((record) => ({
        studentId: record.studentId.toString(),
        fullName: record.fullName,
        rollNumber: record.rollNumber,
        status: record.status,
        note: record.note || '',
        recordedAt: record.recordedAt,
        updatedAt: record.updatedAt,
      })),
    }
  },

  async studentHistory(schoolId: string, studentId: string, filters: { from?: string; to?: string }) {
    if (!Types.ObjectId.isValid(studentId)) throw ApiError.badRequest('Invalid student ID')
    const student = await Student.findOne({ _id: studentId, schoolId })
      .select('_id fullName rollNumber grade className division status')
      .lean()
    if (!student) throw ApiError.notFound('Student not found in this school')
    const query: Record<string, unknown> = {
      schoolId,
      status: 'finalized',
      'records.studentId': new Types.ObjectId(studentId),
      ...(filters.from || filters.to ? {
        attendanceDate: {
          ...(filters.from ? { $gte: start(filters.from) } : {}),
          ...(filters.to ? { $lte: end(filters.to) } : {}),
        },
      } : {}),
    }
    const sessions = await ClassroomAttendanceSession.find(query).sort({ attendanceDate: -1 })
    const history = sessions.map((session) => {
      const record = session.records.find((item) => item.studentId.toString() === studentId)
      return {
        sessionId: session._id.toString(),
        attendanceDate: session.attendanceDate.toISOString().slice(0, 10),
        className: session.className,
        sectionName: session.sectionName || null,
        division: session.division || null,
        status: record?.status || 'unmarked',
        note: record?.note || '',
      }
    })
    const records = history.map((item) => ({ status: item.status as ClassroomAttendanceStatus }))
    return {
      student: {
        id: student._id.toString(),
        fullName: student.fullName,
        rollNumber: student.rollNumber,
        grade: student.grade,
        className: student.className || null,
        division: student.division || null,
        status: student.status,
      },
      summary: attendanceSummary(records),
      history,
    }
  },

  async exportCsv(schoolId: string, filters: Filters) {
    const overview = await SchoolAttendanceMonitoringService.overview(schoolId, filters)
    let csv = csvRow([
      'Attendance Date', 'Grade', 'Class', 'Section', 'Division', 'Teacher',
      'Session Status', 'Eligible Students', 'Present', 'Absent', 'Late', 'Excused', 'Unmarked', 'Attendance Rate',
    ])
    for (const session of overview.sessions) {
      const teacher = overview.classrooms.find((classroom) =>
        classroom.classId === session.classId &&
        classroom.sectionName === session.sectionName &&
        classroom.division === session.division,
      )
      csv += csvRow([
        session.attendanceDate,
        session.grade,
        session.className,
        session.sectionName || '',
        session.division || '',
        teacher?.teacherNames.join('; ') || '',
        session.status,
        session.eligibleStudents,
        session.summary.present,
        session.summary.absent,
        session.summary.late,
        session.summary.excused,
        session.summary.unmarked,
        session.summary.attendanceRate === null ? 'Unavailable' : `${session.summary.attendanceRate}%`,
      ])
    }
    return csv
  },
}
