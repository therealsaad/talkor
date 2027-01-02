
import {
  apiClient,
  apiClientBlob,
  getApiUrl,
  getStoredToken,
  handleUnauthorizedResponse,
} from '@/lib/api-client'

export interface MeasuredLearningTime {
  seconds: number | null
  trackedStudents: number
  firstMeasuredAt: string | null
  lastMeasuredAt: string | null
}

export type StudentPinHealth = 'inactive' | 'missing_lookup' | 'invalid_lookup' | 'legacy_unverified' | 'current_lookup'
export interface StudentPinHealthDetail {
  status: StudentPinHealth
  student: { id: string; fullName: string; rollNumber: string; grade: number }
}
export interface StudentPinRecoveryQueue {
  page: number
  limit: number
  total: number
  students: Array<{ id: string; fullName: string; rollNumber: string; grade: number; className?: string; status: StudentPinHealth }>
}

export interface StudentListItem {
  id: string
  teacherId?: string
  fullName: string
  rollNumber: string
  studentCode?: string
  grade: number
  kgAlphabetPilotEnabled?: boolean
  kgLevel6ReleaseApproved?: boolean
  className?: string
  division?: 'A' | 'B' | 'C' | 'D' | null
  avatar?: string
  avatarType: 'BOY' | 'GIRL'
  status: 'active' | 'inactive'
  progress?: {
    accuracy: number
    attemptCount?: number
    completedLevels: number
    totalLevels?: number
    completedLessons?: number
    completedActivities?: number
    totalXp: number
    learningTimeMinutes: number
    measuredLearningTime?: MeasuredLearningTime
    streak: number
  }
}

export interface TeacherListItem {
  id: string
  name: string
  email: string
  contactNumber?: string
  assignedClasses?: Array<{ classId?: string; grade?: number; className?: string; sectionName?: string; division?: 'A' | 'B' | 'C' | 'D' }>
  assignedClassId?: string
  assignedGrade?: number
  assignedClassName?: string
  status: 'pending' | 'active' | 'suspended'
  teacherScope: 'SCHOOL' | 'KG_A'
  createdAt: string
}

export interface KGRosterStudent {
  id: string
  fullName: string
  rollNumber: string
  status: 'active' | 'inactive'
  createdAt: string
  className: string | null
  teacherId: string | null
  teacherName: string | null
  assignedToPrimaryTeacher: boolean
}

export type KGInvalidRosterRecord = KGRosterStudent & {
  reason: string
}

export interface KGClassAdminView {
  class: { grade: 0; className: 'KG-A' }
  assignmentStatus: 'pending_confirmation' | 'assigned' | 'teacher_unavailable'
  assignmentRevision: number
  primaryTeacher: { id: string; name: string; email: string; status: 'pending' | 'active' | 'suspended' } | null
  teachers: Array<{
    id: string
    name: string
    email: string
    status: 'pending' | 'active' | 'suspended'
    scope: 'KG_A'
    createdAt: string
  }>
  students: KGRosterStudent[]
  studentCount: number
  synchronizedStudentCount: number
  invalidRecords: KGInvalidRosterRecord[]
  invalidRecordCount: number
  migrationRecovery: {
    targetTeacherId: string
    reassignAssignedStudents: boolean
    plannedCount: number
    completedCount: number
    pendingCount: number
    startedAt: string
  } | null
  history: Array<{
    id: string
    action:
      | 'kg_teacher_invited'
      | 'kg_teacher_activated'
      | 'kg_class_teacher_changed'
      | 'kg_student_auto_assigned'
      | 'kg_student_assignment_migrated'
    actorId: string
    teacherId: string | null
    previousTeacherId: string | null
    studentId: string | null
    createdAt: string
  }>
}

export interface KGARosterMigrationPreview {
  class: { grade: 0; className: 'KG-A' }
  assignmentRevision: number
  currentTeacherId: string | null
  targetTeacherId: string
  reassignAssignedStudents: boolean
  totalStudents: number
  alreadyAssignedCount: number
  unassignedCount: number
  assignedElsewhereCount: number
  invalidRecordCount: number
  plannedCount: number
  students: KGRosterStudent[]
  plannedStudents: KGRosterStudent[]
  assignedElsewhereStudents: KGRosterStudent[]
  invalidRecords: KGInvalidRosterRecord[]
  previewToken: string
}

export interface KGTeacherDashboard {
  class: { grade: 0; className: 'KG-A' }
  totalStudents: number
  newlyAddedStudents: number
  activeStudents: number
  unreadNotifications: number
  students: Array<{
    id: string
    fullName: string
    rollNumber: string
    status: 'active' | 'inactive'
    createdAt: string
    levels: Array<{
      level: number
      totalActivities: number
      currentIndex: number | null
      status: 'no_record' | 'completed' | 'in_progress' | 'not_started'
      completedAt: string | null
    }>
    attemptCounts: Array<{
      level: number
      total: number
      correct: number
      incorrect: number
      unclear: number
      supported: number
    }>
    attempts: Array<{
      level: number | 'curriculum'
      letter: string | null
      outcome: 'correct' | 'incorrect' | 'unclear' | 'supported'
      attemptedAt: string
    }>
    lastLearningActivityAt: string | null
    rewards: {
      stars: number
      xp: number
      awarded: Array<{ level: number; awardedAt: string }>
    } | null
  }>
  notifications: Array<{
    studentId: string
    studentName: string
    rollNumber: string
    createdAt: string
    readAt: string | null
    href: string
  }>
}

export type KGTeacherStudentProfile = KGTeacherDashboard['students'][number] & {
  grade: number
  className: string | null
  lastLoginAt: string | null
}

export type KGStudentRecord = KGRosterStudent
export type KGInvalidRecord = KGInvalidRosterRecord

export interface StudentDetail extends StudentListItem {
  createdAt: string
  updatedAt: string

  homePractice?: {
    unitKey?: string
    reflection: string
    submittedAt: string
    hasAudio?: boolean
  } | null

  recentAttempts?: Array<{
    activityId: string
    answer: string
    correct: boolean
    timeTakenSeconds: number
    speakingAccuracy?: number
    score?: number
    createdAt: string
  }>

  memories?: Array<{
    category: string
    fact: string
    confidence: number
  }>

  mistakes?: Array<{
    type: string
    target: string
    userInput: string
    frequency: number
  }>

  weakSkills?: string[]
  strongSkills?: string[]
  aiRecommendation?: string
}

export type StudentListSort =
  | 'fullName'
  | '-fullName'
  | 'grade'
  | '-grade'
  | 'rollNumber'
  | '-rollNumber'
  | 'createdAt'
  | '-createdAt'

export interface SchoolOverview {
  school?: {
    id: string
    name: string
    code: string
    location?: string
  }
  studentCount: number
  activeStudentCount: number
  newlyAddedStudentCount?: number
  teacherCount: number
  averageProgress: number
  totalLearningMinutes: number
  measuredLearningTime?: MeasuredLearningTime
  totalXp?: number
}

export interface ClassRosterSummary {
  totalStudents: number
  classes: Array<{
    grade: number
    totalStudents: number
    activeStudents: number
    inactiveStudents: number
  }>
}

export interface AnalyticsOverview {
  totalAttempts: number
  avgAccuracy: number
  totalLearningTimeMinutes: number
  measuredLearningTime?: MeasuredLearningTime
  classBreakdown?: Array<{ grade: number; className: string | null; division: string | null; studentCount: number; attempts: number; measuredLearningTime: MeasuredLearningTime }>
  activeTodayCount: number

  gradeBreakdown: Array<{
    grade: number
    studentCount: number
    attemptedStudentCount: number
    avgAccuracy: number
    avgLevelsCompleted: number
    measuredLearningTime?: MeasuredLearningTime
  }>

  studentsNeedingAttention?: Array<{
    studentId: string
    fullName: string
    grade: number
    className?: string
    accuracy: number
    completedLevels: number
    attempts: number
    xp: number
  }>
}

export interface ClassActivityItem {
  id: string
  grade: number | null
  className: string | null
  division: 'A' | 'B' | 'C' | 'D' | null
  studentId: string
  studentName: string
  activityTitle: string
  levelTitle: string
  outcome: 'correct' | 'incorrect' | 'unclear' | 'supported'
  source: 'curriculum' | 'kg_alphabet' | 'kg_level2' | 'kg_continuation'
  createdAt: string
}

export type SchoolClassSchedulePlan = {
  id: string
  teacherId: string
  teacherName: string
  classId: string
  grade: number
  className: string
  sectionName: string | null
  division: 'A' | 'B' | 'C' | 'D' | null
  title: string
  objective: string
  plannedAt: string
  durationMinutes: number
  status: 'scheduled'
}

/* ==========================================
   SCHOOL SERVICE - EXISTING API METHODS
   ========================================== */

export const schoolService = {
  async listTeachers(params?: { grade?: number }): Promise<TeacherListItem[]> {
    const query = params?.grade === undefined ? '' : `?grade=${encodeURIComponent(String(params.grade))}`
    const teachers = await apiClient<
      Array<Omit<TeacherListItem, 'id'> & {
        id?: string
        _id?: string
      }>
    >(`/teachers${query}`)

    return teachers.map((teacher) => ({
      ...teacher,
      id: teacher.id || teacher._id || '',
    }))
  },

  async resendTeacherInvitation({ name, email }: TeacherListItem) {
    return apiClient('/teachers/invitations', { method: 'POST', body: JSON.stringify({ name, email }) })
  },

  async inviteTeacher(data: {
    name: string
    email: string
    contactNumber: string
    assignedClasses: Array<{ classId: string; division?: 'A' | 'B' | 'C' | 'D' }>
  }) {
    return apiClient('/teachers/invitations', { method: 'POST', body: JSON.stringify(data) })
  },

  async updateTeacher(
    id: string,
    data: {
      name?: string
      email?: string
      status?: 'active' | 'suspended'
      contactNumber?: string
      assignedClasses?: Array<{ classId: string; sectionName?: string; division?: 'A' | 'B' | 'C' | 'D' }>
    },
  ): Promise<TeacherListItem> {
    return apiClient<TeacherListItem>(`/teachers/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    })
  },

  async getOverview(): Promise<SchoolOverview> {
    return apiClient<SchoolOverview>('/schools/overview')
  },
  async getClassRosterSummary(): Promise<ClassRosterSummary> {
    return apiClient<ClassRosterSummary>('/schools/classes/summary')
  },
  async getClassSchedule(params: {
    grade: number
    division?: 'A' | 'B' | 'C' | 'D'
    from?: string
    to?: string
  }): Promise<SchoolClassSchedulePlan[]> {
    return apiClient<SchoolClassSchedulePlan[]>(`/schools/classes/schedule${queryString(params)}`)
  },
  async getKGClass(): Promise<KGClassAdminView> {
    return apiClient<KGClassAdminView>('/schools/kg-a-class')
  },
  async assignKGTeacher(input: {
    teacherId: string
    reassignAssignedStudents: boolean
    previewToken: string
  }): Promise<KGClassAdminView & { migration: { applied: boolean; targetTeacherId: string; assignedCount: number; alreadyAssignedCount: number; skippedAssignedElsewhereCount: number; invalidRecordCount: number } }> {
    return apiClient('/schools/kg-a-class/teacher', {
      method: 'PUT', body: JSON.stringify(input),
    })
  },
  async reconcileKGAAuditEvents(): Promise<{ checked: number; repaired: number }> {
    return apiClient('/schools/kg-a-class/audit-reconcile', { method: 'POST' })
  },
  async previewKGARosterMigration(
    targetTeacherId: string,
    reassignAssignedStudents: boolean,
  ): Promise<KGARosterMigrationPreview> {
    const query = new URLSearchParams({
      targetTeacherId,
      reassignAssignedStudents: String(reassignAssignedStudents),
    })
    return apiClient<KGARosterMigrationPreview>(`/schools/kg-a-class/roster-migration/preview?${query}`)
  },
  async inviteKGTeacher(data: { name: string; email: string; contactNumber?: string }): Promise<{ teacher: { id: string; name: string; email: string; status: string } }> {
    return apiClient('/teachers/kg-invitations', { method: 'POST', body: JSON.stringify(data) })
  },
  async getKGTeacherDashboard(): Promise<KGTeacherDashboard> {
    return apiClient<KGTeacherDashboard>('/kg-teacher/dashboard')
  },
  async getKGTeacherStudent(studentId: string): Promise<KGTeacherStudentProfile> {
    return apiClient<KGTeacherStudentProfile>(`/kg-teacher/students/${encodeURIComponent(studentId)}`)
  },
  async markKGNotificationRead(studentId: string): Promise<{ read: boolean }> {
    return apiClient(`/kg-teacher/notifications/${encodeURIComponent(studentId)}/read`, { method: 'PATCH' })
  },
  async resetKGStudentPin(studentId: string): Promise<{ studentId: string; studentCode: string }> {
    return apiClient(`/kg-teacher/students/${encodeURIComponent(studentId)}/reset-pin`, { method: 'POST', body: JSON.stringify({ confirmed: true }) })
  },
  async activateKGTeacher(token: string, password: string): Promise<{ activated: boolean }> {
    return apiClient('/auth/teacher/activate', { method: 'POST', body: JSON.stringify({ token, password }) })
  },

  /* ==========================================
     STUDENT MANAGEMENT
     ========================================== */

  async listStudents(params?: {
    grade?: number
    className?: string
    division?: 'A' | 'B' | 'C' | 'D'
    search?: string
    status?: 'active' | 'inactive'
    page?: number
    limit?: number
    sort?: StudentListSort
  }): Promise<{
    students: StudentListItem[]
    total: number
    page: number
    limit: number
  }> {
    const query = new URLSearchParams()

    if (params?.status) {
      query.set('status', params.status)
    }

    if (params?.sort) {
      query.set('sort', params.sort)
    }

    if (params?.grade !== undefined) {
      query.set('grade', String(params.grade))
    }

    if (params?.className) {
      query.set('className', params.className)
    }
    if (params?.division) {
      query.set('division', params.division)
    }

    if (params?.search) {
      query.set('search', params.search)
    }

    if (params?.page) {
      query.set('page', String(params.page))
    }

    if (params?.limit) {
      query.set('limit', String(params.limit))
    }

    const qs = query.toString()

    const roster = await apiClient<{
      students: StudentListItem[]
      total: number
      page: number
      limit: number
    }>(`/students${qs ? `?${qs}` : ''}`)

    // A malformed response is unavailable data, not an empty roster.
    if (!roster || !Array.isArray(roster.students) ||
      !Number.isInteger(roster.total) || !Number.isInteger(roster.page) ||
      !Number.isInteger(roster.limit)) {
      throw new Error('The student roster response is invalid. Please retry or contact support.')
    }
    return roster
  },

  async getStudent(id: string): Promise<StudentDetail> {
    return apiClient<StudentDetail>(`/students/${id}`)
  },

  async getHomePracticeAudio(
    id: string,
    unit: 'favourites' | 'class1-first-day' = 'favourites'
  ): Promise<Blob> {
    return apiClientBlob(
      `/students/${encodeURIComponent(id)}/home-practice/${unit}/audio`
    )
  },

  async createStudent(data: {
    fullName: string
    rollNumber: string
    grade: number
    className?: string
    division?: 'A' | 'B' | 'C' | 'D'
    teacherId?: string
    studentCode?: string
    kgAlphabetPilotEnabled?: boolean
    avatarType: 'BOY' | 'GIRL'
  }): Promise<{
    student: StudentListItem
    studentCode: string
    assignmentWarning?: string
  }> {
    return apiClient<{
      student: StudentListItem
      studentCode: string
      assignmentWarning?: string
    }>('/students', {
      method: 'POST',
      body: JSON.stringify(data),
    })
  },

  async updateStudent(
    id: string,
    data: {
      fullName?: string
      rollNumber?: string
      grade?: number
      className?: string
      division?: 'A' | 'B' | 'C' | 'D' | null
      teacherId?: string | null
      status?: 'active' | 'inactive'
      avatarType?: 'BOY' | 'GIRL'
    }
  ): Promise<StudentListItem> {
    return apiClient<StudentListItem>(
      `/students/${id}`,
      {
        method: 'PATCH',
        body: JSON.stringify(data),
      }
    )
  },

  async deleteStudent(
    id: string
  ): Promise<{ success: boolean }> {
    return apiClient(`/students/${id}`, {
      method: 'DELETE',
    })
  },

  async setKGAlphabetPilot(
    id: string,
    enabled: boolean
  ): Promise<{
    studentId: string
    enabled: boolean
  }> {
    return apiClient(
      `/students/${encodeURIComponent(id)}/kg-alphabet-pilot`,
      {
        method: 'PATCH',
        body: JSON.stringify({ enabled }),
      }
    )
  },

  async setKGLevel6Release(
    id: string,
    enabled: boolean
  ): Promise<{ studentId: string; enabled: boolean }> {
    return apiClient(
      `/students/${encodeURIComponent(id)}/kg-level6-release`,
      {
        method: 'PATCH',
        body: JSON.stringify({ enabled }),
      }
    )
  },

  async resetCode(
    id: string
  ): Promise<{ studentCode: string }> {
    return apiClient(`/students/${id}/reset-code`, {
      method: 'POST',
      body: JSON.stringify({ confirmed: true }),
    })
  },

  async getPinHealth(id: string): Promise<StudentPinHealthDetail> {
    return apiClient(`/students/${encodeURIComponent(id)}/pin-health`)
  },

  async getPinRecoveryQueue(page = 1): Promise<StudentPinRecoveryQueue> {
    return apiClient(`/students/pin-recovery?page=${page}`)
  },

  async repairPin(id: string, pin: string): Promise<{ repaired: boolean }> {
    return apiClient(`/students/${encodeURIComponent(id)}/repair-pin`, {
      method: 'POST', body: JSON.stringify({ pin }),
    })
  },

  async deactivateStudent(
    id: string
  ): Promise<{ status: string }> {
    return apiClient(`/students/${id}/deactivate`, {
      method: 'POST',
    })
  },

  /* ==========================================
     ANALYTICS
     ========================================== */

  async getAnalytics(params?: { grade?: number; division?: 'A' | 'B' | 'C' | 'D' }): Promise<AnalyticsOverview> {
    const queryParams = new URLSearchParams()
    if (params?.grade !== undefined) queryParams.set('grade', String(params.grade))
    if (params?.division) queryParams.set('division', params.division)
    const query = queryParams.toString()
    return apiClient<AnalyticsOverview>(
      `/analytics/overview${query ? `?${query}` : ''}`
    )
  },

  async getClassActivities(grade?: number, division?: 'A' | 'B' | 'C' | 'D'): Promise<ClassActivityItem[]> {
    const query = new URLSearchParams()
    if (grade !== undefined) query.set('grade', String(grade))
    if (division) query.set('division', division)
    const suffix = query.toString()
    return apiClient<ClassActivityItem[]>(`/schools/classes/activities${suffix ? `?${suffix}` : ''}`)
  },

  async getWeakestSkills(params?: { grade?: number; division?: 'A' | 'B' | 'C' | 'D' }): Promise<any> {
    const queryParams = new URLSearchParams()
    if (params?.grade !== undefined) queryParams.set('grade', String(params.grade))
    if (params?.division) queryParams.set('division', params.division)
    const query = queryParams.toString()
    return apiClient(`/analytics/weakest-skills${query ? `?${query}` : ''}`)
  },

  /* ==========================================
     REAL STUDENT LEARNING PROGRESS
     ========================================== */

  async getLearningProgressOverview(
    params?: LearningProgressQuery
  ): Promise<LearningProgressOverview> {
    return apiClient(
      `/analytics/learning-progress/overview${toQuery(params)}`
    )
  },

  async getLearningProgressLevels(
    grade: number
  ): Promise<LearningProgressLevelsForGrade> {
    return apiClient(
      `/analytics/learning-progress/grades/${grade}/levels`
    )
  },

  async getLearningProgressLevelReport(
    levelId: string,
    params?: LearningProgressQuery
  ): Promise<LearningProgressLevelReport> {
    return apiClient(
      `/analytics/learning-progress/levels/${encodeURIComponent(levelId)}${toQuery(params)}`
    )
  },

  async getLearningProgressStudent(
    studentId: string
  ): Promise<LearningProgressStudentDetail> {
    return apiClient(
      `/analytics/learning-progress/students/${encodeURIComponent(studentId)}`
    )
  },

  async downloadLearningProgressLevelCsv(
    levelId: string,
    params?: LearningProgressQuery
  ): Promise<Blob> {
    const token = getStoredToken()

    if (!token) {
      throw new Error('Sign in required to export')
    }

    const response = await fetch(
      getApiUrl(
        `/analytics/learning-progress/levels/${encodeURIComponent(levelId)}/export.csv${toQuery(params)}`
      ),
      {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cache: 'no-store',
      }
    )

    if (!response.ok) {
      handleUnauthorizedResponse(
        response.status,
        token
      )

      throw new Error(
        `Export failed (${response.status})`
      )
    }

    return response.blob()
  },

  async listAcademicPeriods(params?: { status?: 'active' | 'archived'; academicYear?: string }): Promise<AcademicPeriodView[]> {
    return apiClient(`/schools/academic-planner/periods${queryString(params || {})}`)
  },

  async createAcademicPeriod(input: AcademicPeriodInput): Promise<AcademicPeriodView> {
    return apiClient('/schools/academic-planner/periods', {
      method: 'POST',
      body: JSON.stringify(input),
    })
  },

  async updateAcademicPeriod(id: string, input: Partial<AcademicPeriodInput>): Promise<AcademicPeriodView> {
    return apiClient(`/schools/academic-planner/periods/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    })
  },

  async listAcademicEvents(params?: {
    from?: string; to?: string; category?: AcademicEventCategory
    status?: AcademicEventStatus; periodId?: string
  }): Promise<AcademicEventView[]> {
    return apiClient(`/schools/academic-planner/events${queryString(params || {})}`)
  },

  async createAcademicEvent(input: AcademicEventInput): Promise<AcademicEventView> {
    return apiClient('/schools/academic-planner/events', {
      method: 'POST',
      body: JSON.stringify(input),
    })
  },

  async updateAcademicEvent(id: string, input: AcademicEventUpdateInput): Promise<AcademicEventView> {
    return apiClient(`/schools/academic-planner/events/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    })
  },

  async archiveAcademicEvent(id: string): Promise<AcademicEventView> {
    return apiClient(`/schools/academic-planner/events/${encodeURIComponent(id)}`, { method: 'DELETE' })
  },

  async listCurriculumMilestones(params?: {
    grade?: number; className?: string; periodId?: string
    status?: CurriculumMilestoneStatus; from?: string; to?: string
  }): Promise<CurriculumMilestoneView[]> {
    return apiClient(`/schools/academic-planner/milestones${queryString(params || {})}`)
  },

  async createCurriculumMilestone(input: CurriculumMilestoneInput): Promise<CurriculumMilestoneView> {
    return apiClient('/schools/academic-planner/milestones', {
      method: 'POST',
      body: JSON.stringify(input),
    })
  },

  async updateCurriculumMilestone(id: string, input: CurriculumMilestoneUpdateInput): Promise<CurriculumMilestoneView> {
    return apiClient(`/schools/academic-planner/milestones/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    })
  },

  async cancelCurriculumMilestone(id: string): Promise<CurriculumMilestoneView> {
    return apiClient(`/schools/academic-planner/milestones/${encodeURIComponent(id)}`, { method: 'DELETE' })
  },

  async getClassroomAllocation(): Promise<ClassroomAllocationView> {
    return apiClient('/schools/classroom-allocation')
  },

  async assignClassroom(input: {
    teacherId: string; classId: string; sectionName?: string; division?: 'A' | 'B' | 'C' | 'D'; replaceConflicts?: boolean
  }): Promise<ClassroomAllocationView> {
    return apiClient('/schools/classroom-allocation/assignments', {
      method: 'POST',
      body: JSON.stringify(input),
    })
  },

  async unassignClassroom(input: {
    teacherId: string; classId: string; sectionName?: string; division?: 'A' | 'B' | 'C' | 'D'
  }): Promise<ClassroomAllocationView> {
    return apiClient('/schools/classroom-allocation/assignments', {
      method: 'DELETE',
      body: JSON.stringify(input),
    })
  },

  async getCurriculumMonitoringOverview(params?: {
    grade?: number; className?: string; periodId?: string
  }): Promise<CurriculumMonitoringOverview> {
    return apiClient(`/schools/curriculum-monitoring/overview${queryString(params || {})}`)
  },

  async getCurriculumGradeDetail(grade: number, periodId?: string): Promise<CurriculumGradeDetail> {
    return apiClient(`/schools/curriculum-monitoring/grades/${grade}${queryString({ periodId })}`)
  },

  async getCurriculumClassroomReport(grade: number, className: string, periodId?: string): Promise<CurriculumClassroomReport> {
    return apiClient(`/schools/curriculum-monitoring/classroom${queryString({ grade, className, periodId })}`)
  },

  async getCurriculumLevelDetail(levelId: string, className?: string, periodId?: string): Promise<CurriculumLevelDetail> {
    return apiClient(`/schools/curriculum-monitoring/levels/${encodeURIComponent(levelId)}${queryString({ className, periodId })}`)
  },

  async downloadAcademicScheduleCsv(params: {
    from?: string
    to?: string
    category?: AcademicEventCategory
    status?: AcademicEventStatus
    periodId?: string
  } = {}): Promise<void> {
    return downloadCsvFile(
      `/schools/academic-planner/events/export.csv${queryString(params)}`,
      'talkora-academic-schedule.csv',
    )
  },

  async downloadClassroomAllocationCsv(): Promise<void> {
    return downloadCsvFile('/schools/classroom-allocation/export.csv', 'talkora-teacher-classroom-allocation.csv')
  },

  async downloadCurriculumMonitoringCsv(params: {
    grade?: number
    className?: string
    periodId?: string
  } = {}): Promise<void> {
    return downloadCsvFile(
      `/schools/curriculum-monitoring/export.csv${queryString(params)}`,
      'talkora-curriculum-monitoring.csv',
    )
  },

  async getAttendanceFilters(): Promise<SchoolAttendanceFilterOptions> {
    return apiClient<SchoolAttendanceFilterOptions>('/schools/attendance-monitoring/filters')
  },

  async getSchoolAttendanceOverview(params: SchoolAttendanceQuery = {}): Promise<SchoolAttendanceOverview> {
    return apiClient<SchoolAttendanceOverview>(
      `/schools/attendance-monitoring/overview${queryString(params)}`,
    )
  },

  async getSchoolAttendanceSession(id: string): Promise<SchoolAttendanceSessionDetail> {
    return apiClient<SchoolAttendanceSessionDetail>(
      `/schools/attendance-monitoring/sessions/${encodeURIComponent(id)}`,
    )
  },

  async getSchoolAttendanceStudent(
    studentId: string,
    params: Pick<SchoolAttendanceQuery, 'from' | 'to'> = {},
  ): Promise<SchoolStudentAttendanceHistory> {
    return apiClient<SchoolStudentAttendanceHistory>(
      `/schools/attendance-monitoring/students/${encodeURIComponent(studentId)}${queryString(params)}`,
    )
  },

  async downloadSchoolAttendanceCsv(params: SchoolAttendanceQuery = {}): Promise<void> {
    return downloadCsvFile(
      `/schools/attendance-monitoring/export.csv${queryString(params)}`,
      'talkora-school-attendance.csv',
    )
  },
}

/* ==========================================
   LEARNING PROGRESS TYPES
   ========================================== */

export type LearningProgressState =
  | 'completed'
  | 'in_progress'
  | 'not_started'

export type LearningProgressQuery = {
  grade?: number
  className?: string
  division?: 'A' | 'B' | 'C' | 'D'
  from?: string
  to?: string
  search?: string
  state?: LearningProgressState
  page?: number
  limit?: number
}

export type LearningProgressOverview = {
  scope: {
    schoolId: string
    teacherId: string | null
  }

  filters: {
    grade: number | null
    className: string | null
    division: 'A' | 'B' | 'C' | 'D' | null
    from: string | null
    to: string | null
  }

  definitions: Record<string, string>

  metrics: {
    enrolledStudents: number
    teacherCount: number
    studentsWithLearningActivity: number
    uniqueVerifiedLevelCompletions: number
    studentsWhoCompletedAtLeastOneLevel: number
    studentsInProgress: number
    activeLearnersInPeriod: number
    timeSpentMinutes: number | null
    measuredLearningTime?: MeasuredLearningTime
  }

  recentCompletions: Array<{
    studentId: string
    fullName: string
    rollNumber: string
    grade: number | null
    className: string | null
    division: 'A' | 'B' | 'C' | 'D' | null
    levelId: string
    levelNumber: number | null
    levelTitle: string
    completedAt: string | null
    totalTimeMs: number | null
    source: 'progress' | 'kg_alphabet' | 'kg_level2' | 'kg_continuation'
  }>

  gradeBreakdown: Array<{
    grade: number
    enrolledStudents: number
    studentsWithLearningActivity: number
    uniqueVerifiedLevelCompletions: number
    studentsWhoCompletedAtLeastOneLevel: number
    studentsInProgress: number
    studentsNotStarted: number
  }>
}

/* ==========================================
   PUBLISHED CURRICULUM LEVELS
   ========================================== */

export type LearningProgressLevelsForGrade = {
  grade: number
  classId: string | null

  levels: Array<{
    id: string
    number: number
    title: string
    place?: string
    order: number
  }>
}

/* ==========================================
   LEVEL-WISE REPORT
   ========================================== */

export type LearningProgressLevelReport = {
  level: {
    id: string
    number: number
    title: string
    place?: string
    curriculumVersion?: string
    grade: number
    availability?: string
  }

  filters: {
    grade: number | null
    className: string | null
    division: 'A' | 'B' | 'C' | 'D' | null
    state: LearningProgressState | null
    from: string | null
    to: string | null
  }

  definitions: Record<string, string>

  summary: {
    eligibleStudents: number
    completed: number
    inProgress: number
    notStarted: number
    completionRate: number | null
  }

  students: Array<{
    studentId: string
    fullName: string
    rollNumber: string
    grade: number
    className: string | null
    state: LearningProgressState
    completedAt: string | null
    totalTimeMs: number | null
  }>

  pagination: {
    page: number
    limit: number
    total: number
    pages: number
  }
}

/* ==========================================
   STUDENT PROGRESS DETAIL
   ========================================== */

export type LearningProgressStudentDetail = {

  /* Published curriculum and lesson status */

  curriculum?: {
    grade: number

    levels: Array<{
      levelId: string
      levelNumber: number
      levelTitle: string

      lessons: Array<{
        lessonId: string
        title: string
        order: number
        state: LearningProgressState
        completedAt: string | null
        completedActivities: number
        attemptCount: number
      }>
    }>
  }

  /* ======================================
     NEW: REAL ACTIVITY ATTEMPT HISTORY
     ====================================== */

  recentAttempts?: {
    total: number

    items: Array<{
      id: string

      levelId: string
      levelTitle: string | null

      lessonId: string
      lessonTitle: string | null

      activityId: string
      activityTitle: string | null
      activityType: string | null

      correct: boolean
      score: number

      attemptNumber: number
      submittedAt: string | null

      timeTakenMs: number
      hintsUsed: number
    }>
  }


recordedLessons?: Array<{
  levelId: string
  levelNumber: number | null
  levelTitle: string

  lessonId: string
  lessonTitle: string
  lessonOrder: number | null

  state: LearningProgressState
  completedAt: string | null
  completedActivities: number
  attemptCount: number
  lastAttemptAt: string | null
}>

  /* Existing student details */

  student: {
    id: string
    fullName: string
    rollNumber: string
    grade: number
    className: string | null
    status: string
  }

  definitions: Record<string, string>

  summary: {
    verifiedLevelCompletions: number
    inProgressLevels: number
    totalXp: number
    lastActivityAt: string | null
  }

  /* Existing level history */

  levels: Array<{
    levelId: string
    levelNumber: number | null
    levelTitle: string
    state: LearningProgressState
    completedAt: string | null
    totalTimeMs: number | null
    attemptCount: number
    curriculumVersion: string
    source: 'progress' | 'kg_alphabet' | 'kg_level2' | 'kg_continuation'
  }>
}

/* ==========================================
   QUERY STRING BUILDER
   ========================================== */

function toQuery(
  params?: LearningProgressQuery
): string {
  if (!params) return ''

  const query = new URLSearchParams()

  if (params.grade !== undefined) {
    query.set('grade', String(params.grade))
  }

  if (params.className) {
    query.set('className', params.className)
  }

  if (params.division) {
    query.set('division', params.division)
  }

  if (params.from) {
    query.set('from', params.from)
  }

  if (params.to) {
    query.set('to', params.to)
  }

  if (params.search) {
    query.set('search', params.search)
  }

  if (params.state) {
    query.set('state', params.state)
  }

  if (params.page) {
    query.set('page', String(params.page))
  }

  if (params.limit) {
    query.set('limit', String(params.limit))
  }

  const qs = query.toString()

  return qs ? `?${qs}` : ''
}

function queryString(params: object): string {
  const query = new URLSearchParams()
  const entries: Array<[string, unknown]> = Object.entries(params)
  for (const [key, value] of entries) {
    if ((typeof value === 'string' && value !== '') || typeof value === 'number') {
      query.set(key, String(value))
    }
  }
  const suffix = query.toString()
  return suffix ? `?${suffix}` : ''
}

function attachmentFilename(disposition: string | null): string | undefined {
  if (!disposition) return undefined

  const extended = disposition.match(/filename\*\s*=\s*([^;]+)/i)?.[1]?.trim().replace(/^"|"$/g, '')
  if (extended) {
    const encoded = extended.replace(/^UTF-8''/i, '')
    try {
      return decodeURIComponent(encoded) || undefined
    } catch {
      return encoded || undefined
    }
  }

  const filename = disposition.match(/filename\s*=\s*(?:"([^"]+)"|([^;]+))/i)
  const value = (filename?.[1] || filename?.[2])?.trim()
  return value ? value.split(/[\\/]/).pop() : undefined
}

async function downloadCsvFile(endpoint: string, fallbackFilename: string): Promise<void> {
  let filename = fallbackFilename
  let contentType = 'text/csv;charset=utf-8'
  const blob = await apiClientBlob(endpoint, {}, (headers) => {
    filename = attachmentFilename(headers.get('content-disposition')) || fallbackFilename
    contentType = headers.get('content-type') || contentType
  })

  const url = URL.createObjectURL(new Blob([blob], { type: contentType }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

export type AcademicPeriodInput = {
  label: string
  academicYear: string
  startDate: string
  endDate: string
  status?: 'active' | 'archived'
}

export type AcademicPeriodView = AcademicPeriodInput & {
  id: string
  status: 'active' | 'archived'
  createdAt: string
  updatedAt: string
}

export type AcademicEventCategory =
  | 'academic'
  | 'assessment'
  | 'holiday'
  | 'meeting'
  | 'school'
  | 'term'
  | 'examination'
  | 'assignment_deadline'
  | 'curriculum_milestone'
  | 'teacher_meeting'
  | 'parent_meeting'
  | 'academic_review'
  | 'other'
export type AcademicEventStatus = 'scheduled' | 'completed' | 'cancelled' | 'archived'

export type AcademicEventInput = {
  title: string
  description?: string
  category: AcademicEventCategory
  startsAt: string
  endsAt: string
  allDay?: boolean
  location?: string
  status?: AcademicEventStatus
  periodId?: string
  grades?: number[]
  sections?: Array<{ grade: number; className: string }>
  teacherIds?: string[]
}

export type AcademicEventView = Omit<AcademicEventInput, 'startsAt' | 'endsAt' | 'periodId' | 'description' | 'allDay' | 'location' | 'status' | 'grades' | 'sections' | 'teacherIds'> & {
  id: string
  startsAt: string
  endsAt: string
  description: string
  allDay: boolean
  location: string
  status: AcademicEventStatus
  periodId: string | null
  grades: number[]
  sections: Array<{ grade: number; className: string }>
  teacherIds: string[]
  createdAt: string
  updatedAt: string
}

export type AcademicEventUpdateInput = Omit<Partial<AcademicEventInput>, 'periodId'> & { periodId?: string | null }

export type CurriculumMilestoneStatus = 'planned' | 'completed' | 'cancelled'
export type CurriculumMilestoneInput = {
  title: string
  description?: string
  grade: number
  levelId?: string
  lessonId?: string
  sectionName?: string
  targetDate: string
  periodId?: string
  status?: CurriculumMilestoneStatus
}

export type CurriculumMilestoneUpdateInput = Omit<Partial<CurriculumMilestoneInput>, 'levelId' | 'lessonId' | 'sectionName' | 'periodId'> & {
  levelId?: string | null
  lessonId?: string | null
  sectionName?: string | null
  periodId?: string | null
}

export type CurriculumMilestoneView = CurriculumMilestoneInput & {
  id: string
  classId: string
  levelId: string | null
  lessonId: string | null
  sectionName: string
  periodId: string | null
  status: CurriculumMilestoneStatus
  completedAt: string | null
  createdAt: string
  updatedAt: string
}

export type ClassroomAllocationView = {
  classDivisions: Array<{
    grade: number
    division: 'A' | 'B' | 'C' | 'D'
  }>
  classes: Array<{
    id: string
    grade: number
    name: string
    sections: Array<{
      grade: number
      className: string | null
      division: 'A' | 'B' | 'C' | 'D' | null
      studentCount: number
      activeStudentCount: number
    }>
  }>
  sections: Array<{
    grade: number
    className: string | null
    division: 'A' | 'B' | 'C' | 'D' | null
    studentCount: number
    activeStudentCount: number
  }>
  teachers: Array<{
    id: string
    name: string
    email: string
    contactNumber: string
    status: 'pending' | 'active' | 'suspended'
    assignedClasses: Array<{
      classId: string
      grade: number
      className: string
      sectionName: string | null
      division: 'A' | 'B' | 'C' | 'D' | null
    }>
  }>
  history: Array<{
    id: string
    actorId: string
    teacherId: string | null
    teacherName: string | null
    previousTeacherId: string | null
    previousTeacherName: string | null
    classId: string | null
    grade: number | null
    className: string | null
    sectionName: string | null
    division: 'A' | 'B' | 'C' | 'D' | null
    operation: 'assigned' | 'unassigned' | 'reassigned'
    createdAt: string
  }>
  note: string
}

export type CurriculumMonitoringOverview = {
  filters: { grade: number | null; className: string | null; periodId: string | null }
  period: { id: string; label: string; academicYear: string; startDate: string; endDate: string } | null
  definitions: Record<string, string>
  metrics: LearningProgressOverview['metrics']
  gradeBreakdown: LearningProgressOverview['gradeBreakdown']
  grades: Array<{
    grade: number
    classId: string
    className: string
    curriculumStatus: 'active' | 'draft'
    curriculum: {
      levels: number
      draftLevels: number
      activeLevels: number
      publishedLevels: number
      upcomingLevels: number
      archivedLevels: number
    }
    classrooms: Array<{ className: string | null; studentCount: number; activeStudentCount: number }>
    milestones: Record<string, number>
    teacherReportedSessions: number
  }>
  upcomingMilestones: Array<{
    id: string
    title: string
    grade: number
    sectionName: string | null
    targetDate: string
    levelId: string | null
    lessonId: string | null
    periodId: string | null
  }>
  deliveryTracking: {
    available: boolean
    metric: string
    totalReportedSessions: number
    byGrade: Array<{ grade: number; reportedSessions: number }>
  }
}

export type CurriculumGradeDetail = {
  grade: number
  classId: string
  className: string
  curriculumStatus: 'active' | 'draft'
  period: { id: string; label: string } | null
  levels: Array<{
    id: string
    number: number
    title: string
    term: number
    order: number
    curriculumStatus: 'active' | 'draft'
    availability: 'PUBLISHED' | 'UPCOMING' | 'ARCHIVED'
    curriculumVersion: string
    lessonCount: number
    teacherReportedSessions: number
    deliveryStatus: 'teacher_reported' | 'not_tracked'
  }>
  classrooms: Array<{
    className: string | null
    studentCount: number
    activeStudentCount: number
    teachers: Array<{ teacherId: string; teacherName: string; sectionName: string | null }>
  }>
  milestones: Array<{
    id: string
    title: string
    description: string
    levelId: string | null
    lessonId: string | null
    sectionName: string | null
    targetDate: string
    status: CurriculumMilestoneStatus
  }>
  metrics: LearningProgressOverview['metrics'] | null
  definitions: Record<string, string>
  deliveryTracking: { available: boolean; reportedSessions: number; metric: string }
}

export type CurriculumClassroomReport = {
  grade: number
  className: string
  activeStudents: number
  period: { id: string; label: string } | null
  metrics: LearningProgressOverview['metrics']
  definitions: Record<string, string>
  deliveryTracking: { available: boolean; reportedSessions: number; metric: string }
}

export type SchoolAttendanceSummary = {
  present: number
  absent: number
  late: number
  excused: number
  unmarked: number
  records: number
  uniqueStudents: number
  attendanceRate: number | null
}

export type SchoolAttendanceQuery = {
  from?: string
  to?: string
  academicPeriodId?: string
  grade?: number
  classId?: string
  sectionName?: string
  division?: 'A' | 'B' | 'C' | 'D'
  teacherId?: string
  sessionStatus?: 'draft' | 'finalized'
  attendanceStatus?: 'unmarked' | 'present' | 'absent' | 'late' | 'excused'
}

export interface SchoolAttendanceFilterOptions {
  periods: Array<{
    id: string
    label: string
    academicYear: string
    startDate: string
    endDate: string
    status: 'active' | 'archived'
  }>
  classes: Array<{ id: string; grade: number; name: string }>
  sections: Array<{ grade: number; className: string; division: 'A' | 'B' | 'C' | 'D' | null }>
  divisions: Array<'A' | 'B' | 'C' | 'D'>
  teachers: Array<{ id: string; name: string }>
}

export type SchoolAttendanceSessionSummary = {
  id: string
  classId: string
  teacherId: string
  grade: number
  className: string
  sectionName: string | null
  division: 'A' | 'B' | 'C' | 'D' | null
  attendanceDate: string
  academicPeriodId: string | null
  teachingSessionId: string | null
  teachingPlanId: string | null
  status: 'draft' | 'finalized'
  finalizedAt: string | null
  revision: number
  eligibleStudents: number
  summary: SchoolAttendanceSummary
}

export type SchoolAttendanceOverview = {
  filters: SchoolAttendanceQuery
  totals: SchoolAttendanceSummary & {
    finalizedSessions: number
    pendingSessions: number
    attendanceRecords: number
  }
  trends: Array<{ date: string } & SchoolAttendanceSummary>
  classrooms: Array<{
    classId: string
    grade: number
    className: string
    sectionName: string | null
    division: 'A' | 'B' | 'C' | 'D' | null
    teacherNames: string[]
    finalizedSessions: number
    pendingSessions: number
  } & SchoolAttendanceSummary>
  sessions: SchoolAttendanceSessionSummary[]
}

export type SchoolAttendanceSessionDetail = SchoolAttendanceSessionSummary & {
  teacherName: string
  records: Array<{
    studentId: string
    fullName: string
    rollNumber: string
    status: 'unmarked' | 'present' | 'absent' | 'late' | 'excused'
    note: string
    recordedAt: string
    updatedAt: string
  }>
}

export type SchoolStudentAttendanceHistory = {
  student: {
    id: string
    fullName: string
    rollNumber: string
    grade: number
    className: string | null
    division: 'A' | 'B' | 'C' | 'D' | null
    status: 'active' | 'inactive'
  }
  summary: SchoolAttendanceSummary
  history: Array<{
    sessionId: string
    attendanceDate: string
    className: string
    sectionName: string | null
    division: 'A' | 'B' | 'C' | 'D' | null
    status: 'unmarked' | 'present' | 'absent' | 'late' | 'excused'
    note: string
  }>
}

export type CurriculumLevelDetail = {
  level: {
    id: string
    grade: number
    className: string
    number: number
    title: string
    term: number
    curriculumStatus: 'active' | 'draft'
    availability: 'PUBLISHED' | 'UPCOMING' | 'ARCHIVED'
    curriculumVersion: string
    description: string
  }
  period: { id: string; label: string } | null
  lessons: Array<{
    id: string
    title: string
    subtitle: string
    order: number
    estimatedMinutes: number
    xpReward: number
    curriculumStatus: 'active' | 'draft'
    activities: { total: number; active: number; draft: number; core: number; required: number }
  }>
  progress: {
    eligibleStudents: number
    completed: number
    inProgress: number
    notStarted: number
    completionRate: number | null
  } | null
  progressEvidence: {
    available: boolean
    source: 'separate_kg_tracks' | 'verified_curriculum_progress'
    message: string
  }
  definitions: Record<string, string>
  milestones: Array<{
    id: string
    title: string
    targetDate: string
    status: CurriculumMilestoneStatus
    sectionName: string | null
    lessonId: string | null
  }>
  deliveryTracking: {
    available: boolean
    reportedSessions: number
    metric: string
    message: string
  }
}
