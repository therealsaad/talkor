
import {
  apiClient,
  apiClientBlob,
  getApiUrl,
  getStoredToken,
  handleUnauthorizedResponse,
} from '@/lib/api-client'

export interface StudentListItem {
  id: string
  teacherId?: string
  fullName: string
  rollNumber: string
  studentCode: string
  grade: number
  kgAlphabetPilotEnabled?: boolean
  kgLevel6ReleaseApproved?: boolean
  className?: string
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
    streak: number
  }
}

export interface TeacherListItem {
  id: string
  name: string
  email: string
  contactNumber?: string
  assignedClasses?: Array<{ classId?: string; grade?: number; className?: string; sectionName?: string }>
  assignedClassId?: string
  assignedGrade?: number
  assignedClassName?: string
  status: 'pending' | 'active' | 'suspended'
  teacherScope: 'SCHOOL' | 'KG_A'
  createdAt: string
}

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
  activeTodayCount: number

  gradeBreakdown: Array<{
    grade: number
    studentCount: number
    attemptedStudentCount: number
    avgAccuracy: number
    avgLevelsCompleted: number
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
  studentId: string
  studentName: string
  activityTitle: string
  levelTitle: string
  outcome: 'correct' | 'incorrect' | 'unclear' | 'supported'
  source: 'curriculum' | 'kg_alphabet' | 'kg_level2' | 'kg_continuation'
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

export interface KGInvalidRosterRecord extends KGRosterStudent {
  reason: string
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

export interface KGClassAdminView {
  class: { grade: 0; className: 'KG-A' }
  assignmentStatus: 'pending_confirmation' | 'assigned' | 'teacher_unavailable'
  assignmentRevision: number
  primaryTeacher: {
    id: string
    name: string
    email: string
    status: TeacherListItem['status']
  } | null
  teachers: Array<{
    id: string
    name: string
    email: string
    status: TeacherListItem['status']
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
    action: string
    actorId: string
    teacherId: string | null
    previousTeacherId: string | null
    studentId: string | null
    createdAt: string
  }>
}

export interface KGTeacherStudent {
  id: string
  fullName: string
  rollNumber: string
  status: 'active' | 'inactive'
  createdAt: string
  levels?: Array<{
    level: number
    totalActivities: number
    currentIndex: number | null
    status: 'no_record' | 'completed' | 'in_progress' | 'not_started'
    completedAt: string | null
  }>
  attemptCounts?: Array<{
    level: number
    total: number
    correct: number
    incorrect: number
    unclear: number
    supported: number
  }>
  attempts?: Array<{
    level: number | 'curriculum'
    letter: string | null
    outcome: 'correct' | 'incorrect' | 'unclear' | 'supported'
    attemptedAt: string
  }>
  lastLearningActivityAt?: string | null
  rewards?: {
    stars: number
    xp: number
    awarded: Array<{ level: number; awardedAt: string }>
  } | null
}

export interface KGTeacherDashboard {
  class: { grade: 0; className: 'KG-A' }
  totalStudents: number
  newlyAddedStudents: number
  activeStudents: number
  unreadNotifications: number
  students: KGTeacherStudent[]
  notifications: Array<{
    studentId: string
    studentName: string
    rollNumber: string
    createdAt: string
    readAt: string | null
    href: string
  }>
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

  async createTeacher(data: {
    name: string
    email: string
    password: string
    contactNumber: string
    assignedClasses: Array<{ classId: string; sectionName?: string }>
  }): Promise<{
    id: string
    name: string
    email: string
    contactNumber?: string
    assignedClasses?: TeacherListItem['assignedClasses']
  }> {
    return apiClient('/teachers', {
      method: 'POST',
      body: JSON.stringify(data),
    })
  },
  async updateTeacher(
    id: string,
    data: {
      contactNumber?: string
      assignedClasses: Array<{ classId: string; sectionName?: string }>
    },
  ): Promise<Pick<TeacherListItem, 'id' | 'name' | 'email' | 'contactNumber' | 'assignedClasses' | 'status' | 'createdAt'>> {
    return apiClient(`/teachers/${encodeURIComponent(id)}`, {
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
  async inviteKGTeacher(data: { name: string; email: string }): Promise<{ teacher: { id: string; name: string; email: string; status: string }; invitationSent: boolean }> {
    return apiClient('/teachers/kg-invitations', { method: 'POST', body: JSON.stringify(data) })
  },
  async getKGTeacherDashboard(): Promise<KGTeacherDashboard> {
    return apiClient<KGTeacherDashboard>('/kg-teacher/dashboard')
  },
  async getKGTeacherStudent(studentId: string): Promise<KGTeacherDashboard['students'][number]> {
    return apiClient(`/kg-teacher/students/${encodeURIComponent(studentId)}`)
  },
  async markKGNotificationRead(studentId: string): Promise<{ read: boolean }> {
    return apiClient(`/kg-teacher/notifications/${encodeURIComponent(studentId)}/read`, { method: 'PATCH' })
  },
  async resetKGStudentPin(studentId: string): Promise<{ studentId: string; studentCode: string }> {
    return apiClient(`/kg-teacher/students/${encodeURIComponent(studentId)}/reset-pin`, { method: 'POST' })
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

    return apiClient(
      `/students${qs ? `?${qs}` : ''}`
    )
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
      teacherId?: string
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
  ): Promise<{
    studentId: string
    enabled: boolean
  }> {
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

  async getAnalytics(params?: { grade?: number }): Promise<AnalyticsOverview> {
    const query = params?.grade === undefined ? '' : `?grade=${encodeURIComponent(String(params.grade))}`
    return apiClient<AnalyticsOverview>(
      `/analytics/overview${query}`
    )
  },

  async getClassActivities(grade?: number): Promise<ClassActivityItem[]> {
    const query = grade === undefined ? '' : `?grade=${encodeURIComponent(String(grade))}`
    return apiClient<ClassActivityItem[]>(`/schools/classes/activities${query}`)
  },

  async getWeakestSkills(params?: { grade?: number }): Promise<any> {
    const query = params?.grade === undefined ? '' : `?grade=${encodeURIComponent(String(params.grade))}`
    return apiClient(`/analytics/weakest-skills${query}`)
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
  }

  recentCompletions: Array<{
    studentId: string
    fullName: string
    rollNumber: string
    grade: number | null
    className: string | null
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
