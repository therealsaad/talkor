import { apiClient } from '@/lib/api-client'

export type TeacherClassroom = {
  classId: string
  grade: number
  className: string
  sectionName: string | null
  division: 'A' | 'B' | 'C' | 'D' | null
  sectionOptions: string[]
}

export type TeacherCurriculumActivity = {
  id: string
  type: string
  stage: string
  title: string
  prompt: string
  instruction: string
  teacherPrompt: string
  order: number
}

export type TeacherLesson = {
  id: string
  levelId: string
  title: string
  subtitle: string
  order: number
  estimatedMinutes: number
  teacherIntroduction: string
  activityCount: number
  activities?: TeacherCurriculumActivity[]
}

export type TeacherCurriculumLevel = {
  id: string
  classId: string
  grade: number
  number: number
  term: number
  title: string
  description: string
  order: number
  learningObjectives: string[]
  lessons: TeacherLesson[]
}

export type TeacherCurriculum = {
  classroom: TeacherClassroom
  levels: TeacherCurriculumLevel[]
}

export type TeacherLessonDetail = {
  classroom: TeacherClassroom
  level: TeacherCurriculumLevel
  lesson: TeacherLesson
}

export type TeacherTeachingPlan = {
  id: string
  classId: string
  grade: number
  className: string
  sectionName: string | null
  division: 'A' | 'B' | 'C' | 'D' | null
  levelId: string | null
  lessonId: string | null
  periodId: string | null
  title: string
  objective: string
  notes: string
  plannedAt: string
  durationMinutes: number
  status: 'draft' | 'scheduled' | 'completed' | 'cancelled'
  createdAt: string
  updatedAt: string
}

export type TeacherSchoolEvent = {
  id: string
  title: string
  description: string
  category: 'academic' | 'assessment' | 'holiday' | 'meeting' | 'school'
  startsAt: string
  endsAt: string
  allDay: boolean
  location: string
  status: 'scheduled' | 'completed'
  periodId: string | null
  classroomKeys: string[]
}

export type TeacherMilestone = {
  id: string
  title: string
  description: string
  grade: number
  classId: string
  levelId: string | null
  lessonId: string | null
  sectionName: string | null
  targetDate: string
  periodId: string | null
  status: 'planned' | 'completed'
}

export type TeacherAcademicPeriod = {
  id: string
  label: string
  academicYear: string
  startDate: string
  endDate: string
}

export type TeacherCalendar = {
  range: { from: string; to: string; periodId: string | null }
  classrooms: TeacherClassroom[]
  plans: TeacherTeachingPlan[]
  events: TeacherSchoolEvent[]
  milestones: TeacherMilestone[]
  periods: TeacherAcademicPeriod[]
}

export type TeacherTeachingSession = {
  id: string
  classId: string
  grade: number
  className: string
  sectionName: string | null
  division: 'A' | 'B' | 'C' | 'D' | null
  levelId: string
  lessonId: string
  currentActivityId: string | null
  notes: string
  status: 'active' | 'completed' | 'cancelled'
  reportedCoverage: boolean
  startedAt: string
  completedAt: string | null
  updatedAt: string
}

export type TeacherResourceType = 'lesson' | 'activity'

export type TeacherResourceReference = {
  resourceKey: string
  title: string
  category: TeacherResourceType
  grade: number
  levelId: string
  levelNumber: number
  levelTitle: string
  lessonId: string
  lessonTitle: string
  publicationStatus: 'published'
  previewAvailable: true
  downloadAvailable: false
}

export type TeacherResource = {
  resourceKey: string
  type: TeacherResourceType
  title: string
  description: string
  grade: number
  classId: string
  className: string
  sectionName: string | null
  levelId: string
  levelNumber: number
  levelTitle: string
  lessonId: string
  lessonTitle: string
  activityId: string | null
  activityType: string | null
  activityStage: string | null
  teacherIntroduction: string
  teacherPrompt: string
  instruction: string
  prompt: string
  learningObjectives: string[]
  publicationStatus: 'published'
  reference: TeacherResourceReference
  favorite: boolean
  lastUsedAt: string | null
  useCount: number
}

export type TeacherResourceList = {
  items: TeacherResource[]
  total: number
  page: number
  limit: number
}

function queryString(params: Record<string, string | number | undefined>) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value))
  }
  const suffix = search.toString()
  return suffix ? `?${suffix}` : ''
}

export const teacherPortalService = {
  getClassrooms() {
    return apiClient<TeacherClassroom[]>('/teacher/classroom-studio/classrooms')
  },

  getCurriculum(classId: string, division?: 'A' | 'B' | 'C' | 'D' | null) {
    return apiClient<TeacherCurriculum[]>(`/teacher/classroom-studio/curriculum${queryString({ classId, division: division || undefined })}`)
  },

  getLesson(classId: string, lessonId: string, division?: 'A' | 'B' | 'C' | 'D' | null) {
    return apiClient<TeacherLessonDetail>(
      `/teacher/classroom-studio/lessons/${encodeURIComponent(lessonId)}${queryString({ classId, division: division || undefined })}`,
    )
  },

  getSessions(status?: TeacherTeachingSession['status']) {
    return apiClient<TeacherTeachingSession[]>(
      `/teacher/classroom-studio/sessions${queryString({ status })}`,
    )
  },

  getSession(id: string) {
    return apiClient<TeacherTeachingSession>(`/teacher/classroom-studio/sessions/${encodeURIComponent(id)}`)
  },

  startSession(input: { classId: string; sectionName?: string; division?: 'A' | 'B' | 'C' | 'D'; lessonId: string }) {
    return apiClient<TeacherTeachingSession>('/teacher/classroom-studio/sessions', {
      method: 'POST',
      body: JSON.stringify(input),
    })
  },

  setSessionPosition(id: string, activityId: string | null) {
    return apiClient<TeacherTeachingSession>(
      `/teacher/classroom-studio/sessions/${encodeURIComponent(id)}/position`,
      { method: 'PATCH', body: JSON.stringify({ activityId }) },
    )
  },

  completeSession(id: string) {
    return apiClient<TeacherTeachingSession>(
      `/teacher/classroom-studio/sessions/${encodeURIComponent(id)}/complete`,
      { method: 'POST', body: JSON.stringify({ reportedCoverage: true }) },
    )
  },

  cancelSession(id: string) {
    return apiClient<TeacherTeachingSession>(
      `/teacher/classroom-studio/sessions/${encodeURIComponent(id)}/cancel`,
      { method: 'POST' },
    )
  },

  saveSessionNotes(id: string, notes: string) {
    return apiClient<TeacherTeachingSession>(
      `/teacher/classroom-studio/sessions/${encodeURIComponent(id)}/notes`,
      { method: 'PATCH', body: JSON.stringify({ notes }) },
    )
  },

  getCalendar(from: string, to: string, periodId?: string, status?: TeacherTeachingPlan['status']) {
    return apiClient<TeacherCalendar>(
      `/teacher/teaching-planner/calendar${queryString({ from, to, periodId, status })}`,
    )
  },

  listPlans(filters: { from?: string; to?: string; status?: TeacherTeachingPlan['status'] } = {}) {
    return apiClient<TeacherTeachingPlan[]>(
      `/teacher/teaching-planner/plans${queryString(filters)}`,
    )
  },

  createPlan(input: {
    classId: string
    sectionName?: string
    division?: 'A' | 'B' | 'C' | 'D'
    levelId?: string
    lessonId?: string
    periodId?: string
    title: string
    objective?: string
    notes?: string
    plannedAt: string
    durationMinutes: number
    status: 'draft' | 'scheduled'
  }) {
    return apiClient<TeacherTeachingPlan>('/teacher/teaching-planner/plans', {
      method: 'POST',
      body: JSON.stringify(input),
    })
  },

  updatePlan(id: string, input: Partial<Pick<
    TeacherTeachingPlan,
    'title' | 'objective' | 'notes' | 'plannedAt' | 'durationMinutes' | 'status'
  >>) {
    return apiClient<TeacherTeachingPlan>(
      `/teacher/teaching-planner/plans/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(input) },
    )
  },

  deleteDraft(id: string) {
    return apiClient<{ id: string }>(
      `/teacher/teaching-planner/plans/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    )
  },

  listResources(filters: {
    grade?: number
    levelId?: string
    lessonId?: string
    type?: 'all' | TeacherResourceType
    collection?: 'all' | 'favorites' | 'recent'
    q?: string
    page?: number
    limit?: number
  } = {}) {
    return apiClient<TeacherResourceList>(`/teacher/resource-library${queryString(filters)}`)
  },

  openResource(resourceKey: string) {
    return apiClient<TeacherResource>(
      `/teacher/resource-library/${encodeURIComponent(resourceKey)}/open`,
      { method: 'POST' },
    )
  },

  getResourceReference(resourceKey: string) {
    return apiClient<TeacherResourceReference>(
      `/teacher/resource-library/${encodeURIComponent(resourceKey)}/reference`,
    )
  },

  setFavorite(resourceKey: string, favorite: boolean) {
    return apiClient<{ resourceKey: string; favorite: boolean }>(
      `/teacher/resource-library/${encodeURIComponent(resourceKey)}/favorite`,
      { method: 'PATCH', body: JSON.stringify({ favorite }) },
    )
  },
}
