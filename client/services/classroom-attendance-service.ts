import { apiClient, getApiUrl, getStoredToken } from '@/lib/api-client'

export type AttendanceStatus = 'unmarked' | 'present' | 'absent' | 'late' | 'excused'

export type AttendanceClassroom = {
  classId: string
  grade: number
  className: string
  sectionName: string | null
  division: 'A' | 'B' | 'C' | 'D' | null
  sectionOptions: string[]
}

export type AttendanceStudent = {
  studentId: string
  fullName: string
  rollNumber: string
}

export type AttendanceRecord = AttendanceStudent & {
  status: AttendanceStatus
  note: string
  recordedAt: string
  updatedAt: string
}

export type AttendanceSummary = {
  eligible: number
  present: number
  absent: number
  late: number
  excused: number
  unmarked: number
  attendanceRate: number | null
}

export type AttendanceSession = {
  id: string
  classId: string
  grade: number
  className: string
  sectionName: string | null
  division: 'A' | 'B' | 'C' | 'D' | null
  attendanceDate: string
  academicPeriodId: string | null
  teachingSessionId: string | null
  teachingPlanId: string | null
  sessionStartTime: string | null
  status: 'draft' | 'finalized'
  revision: number
  eligibleRoster: AttendanceStudent[]
  records: AttendanceRecord[]
  finalizedAt: string | null
  createdAt: string
  updatedAt: string
  summary: AttendanceSummary
}

export type AttendanceRoster = {
  classId: string
  grade: number
  className: string
  sectionName: string | null
  division: 'A' | 'B' | 'C' | 'D' | null
  students: AttendanceStudent[]
  teachingSessions: Array<{ _id: string; status: string; startedAt: string; completedAt: string | null }>
  teachingPlans: Array<{ _id: string; title: string; plannedAt: string; status: string }>
}

export type AttendanceAnalytics = {
  metricDefinition: string
  sessionsIncluded: number
  observationsIncluded: number
  totals: AttendanceSummary
  dailyTrends: Array<{ date: string; attendanceRate: number | null } & Record<string, number | string | null>>
  weeklyTrends: Array<{ date: string; attendanceRate: number | null } & Record<string, number | string | null>>
  monthlyTrends: Array<{ date: string; attendanceRate: number | null } & Record<string, number | string | null>>
  studentSummaries: Array<{
    studentId: string
    fullName: string
    rollNumber: string
    observations: number
    present: number
    absent: number
    late: number
    excused: number
    unmarked: number
    attendanceRate: number | null
  }>
}

function queryString(params: Record<string, string | number | undefined>) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value))
  }
  const suffix = search.toString()
  return suffix ? `?${suffix}` : ''
}

export const classroomAttendanceService = {
  getClassrooms() {
    return apiClient<AttendanceClassroom[]>('/teacher/classroom-attendance/classrooms')
  },
  getRoster(classId: string, sectionName?: string, division?: 'A' | 'B' | 'C' | 'D' | null) {
    return apiClient<AttendanceRoster>(`/teacher/classroom-attendance/roster${queryString({ classId, sectionName, division: division || undefined })}`)
  },
  createDraft(input: {
    classId: string
    sectionName?: string
    division?: 'A' | 'B' | 'C' | 'D'
    attendanceDate: string
    teachingSessionId?: string
    teachingPlanId?: string
    academicPeriodId?: string
    sessionStartTime?: string
  }) {
    return apiClient<AttendanceSession>('/teacher/classroom-attendance/sessions', {
      method: 'POST',
      body: JSON.stringify(input),
    })
  },
  getSession(id: string) {
    return apiClient<AttendanceSession>(`/teacher/classroom-attendance/sessions/${encodeURIComponent(id)}`)
  },
  updateRecords(id: string, revision: number, records: Array<{ studentId: string; status: AttendanceStatus; note?: string }>) {
    return apiClient<AttendanceSession>(`/teacher/classroom-attendance/sessions/${encodeURIComponent(id)}/records`, {
      method: 'PATCH',
      body: JSON.stringify({ revision, records }),
    })
  },
  finalize(id: string, revision: number) {
    return apiClient<AttendanceSession>(`/teacher/classroom-attendance/sessions/${encodeURIComponent(id)}/finalize`, {
      method: 'POST',
      body: JSON.stringify({ revision }),
    })
  },
  list(filters: {
    classId?: string
    sectionName?: string
    division?: 'A' | 'B' | 'C' | 'D'
    from?: string
    to?: string
    status?: 'draft' | 'finalized'
    studentId?: string
    page?: number
    limit?: number
  } = {}) {
    return apiClient<{ items: AttendanceSession[]; total: number; page: number; limit: number }>(
      `/teacher/classroom-attendance/sessions${queryString(filters)}`,
    )
  },
  getAnalytics(filters: { classId?: string; sectionName?: string; division?: 'A' | 'B' | 'C' | 'D'; from?: string; to?: string } = {}) {
    return apiClient<AttendanceAnalytics>(`/teacher/classroom-attendance/analytics${queryString(filters)}`)
  },
  async downloadCsv(filters: Record<string, string | undefined>) {
    const token = getStoredToken()
    const response = await fetch(getApiUrl(`/teacher/classroom-attendance/export${queryString(filters)}`), {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
    if (!response.ok) throw new Error('The attendance report could not be exported.')
    const blob = await response.blob()
    const disposition = response.headers.get('content-disposition') || ''
    const filenameMatch = disposition.match(/filename="([^"]+)"/)
    const filename = filenameMatch?.[1] || `talkora-attendance-${new Date().toISOString().slice(0, 10)}.csv`
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  },
}
