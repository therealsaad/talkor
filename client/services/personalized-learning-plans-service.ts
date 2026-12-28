import { apiClient, apiClientBlob } from '@/lib/api-client'

export type PlanStatus = 'draft' | 'active' | 'under_review' | 'completed' | 'cancelled' | 'archived'
export type GoalStatus = 'not_started' | 'in_progress' | 'achieved' | 'needs_review' | 'cancelled'
export type GoalMetric =
  | 'activity_accuracy'
  | 'activity_count'
  | 'alphabet_accuracy'
  | 'completed_levels'
  | 'assessment_percentage'
  | 'assignment_percentage'
  | 'teacher_review'

export interface PlanGoal {
  goalId: string
  skill: string
  description: string
  metric: GoalMetric
  successCriteria: string
  targetValue?: number
  status: GoalStatus
  progressPercent?: number | null
  baseline?: { value: number | null; observations: number; source: string; recordedAt?: string }
  currentEvidence?: { value: number | null; observations: number; source: string; lastRecordedAt?: string }
  activityIds: string[]
  assignmentIds: string[]
  reviewHistory?: Array<Record<string, unknown>>
}

export interface LearningPlan {
  id: string
  student: { id: string; name: string; grade: number; className: string | null }
  title: string
  learningObjective: string
  description?: string
  teacherInstructions?: string
  teacherNotes?: string
  status: PlanStatus
  startAt: string
  reviewAt: string
  targetAt: string
  goals: PlanGoal[]
  linkedInterventionId: string | null
  updatedAt: string
}

export interface PlanListResult {
  rows: LearningPlan[]
  pagination: { page: number; limit: number; total: number; pages: number }
}

function query(params: Record<string, string | number | undefined>) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value))
  }
  const text = search.toString()
  return text ? `?${text}` : ''
}

async function downloadCsv(params: Record<string, string | number | undefined>, filename: string) {
  const blob = await apiClientBlob('/teacher/personalized-learning-plans/export.csv' + query(params))
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

export const personalizedLearningPlansService = {
  options: () => apiClient<{
    grades: Array<{ value: number; label: string }>
    classrooms: string[]
    students: Array<{ id: string; name: string; rollNumber: string; grade: number; className: string | null }>
    integrations: { resourcesAvailable: boolean; attendanceAvailable: boolean; aiMode: string }
  }>('/teacher/personalized-learning-plans/options'),
  summary: () => apiClient<{
    activeLearningPlans: number
    studentsReceivingSupport: number
    goalsAchieved: number
    upcomingReviews: number
    plansRequiringReview: number
    definitions: Record<string, string>
  }>('/teacher/personalized-learning-plans/summary'),
  list: (params: Record<string, string | number | undefined> = {}) =>
    apiClient<PlanListResult>('/teacher/personalized-learning-plans' + query(params)),
  profile: (studentId: string, params: Record<string, string | number | undefined> = {}) =>
    apiClient<any>(`/teacher/personalized-learning-plans/students/${studentId}/profile${query(params)}`),
  recommendations: (studentId: string) =>
    apiClient<{ recommendations: Array<Record<string, any>>; method: string }>(
      '/teacher/personalized-learning-plans/recommendations' + query({ studentId }),
    ),
  create: (body: Record<string, unknown>) =>
    apiClient<{ id: string; status: PlanStatus }>('/teacher/personalized-learning-plans', { method: 'POST', body: JSON.stringify(body) }),
  detail: (id: string) => apiClient<LearningPlan & Record<string, any>>(`/teacher/personalized-learning-plans/${id}`),
  updateDraft: (id: string, body: Record<string, unknown>) =>
    apiClient<Record<string, unknown>>(`/teacher/personalized-learning-plans/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  addGoal: (id: string, body: Record<string, unknown>) =>
    apiClient<Record<string, unknown>>(`/teacher/personalized-learning-plans/${id}/goals`, { method: 'POST', body: JSON.stringify(body) }),
  removeGoal: (id: string, goalId: string) =>
    apiClient<Record<string, unknown>>(`/teacher/personalized-learning-plans/${id}/goals/${goalId}`, { method: 'DELETE' }),
  activate: (id: string) =>
    apiClient<Record<string, unknown>>(`/teacher/personalized-learning-plans/${id}/activate`, { method: 'POST' }),
  transition: (id: string, status: PlanStatus) =>
    apiClient<Record<string, unknown>>(`/teacher/personalized-learning-plans/${id}/transition`, { method: 'POST', body: JSON.stringify({ status }) }),
  reviewGoal: (id: string, goalId: string, body: Record<string, unknown>) =>
    apiClient<Record<string, unknown>>(`/teacher/personalized-learning-plans/${id}/goals/${goalId}/review`, { method: 'POST', body: JSON.stringify(body) }),
  reviewPlan: (id: string, body: Record<string, unknown>) =>
    apiClient<Record<string, unknown>>(`/teacher/personalized-learning-plans/${id}/reviews`, { method: 'POST', body: JSON.stringify(body) }),
  assignmentOptions: (id: string) =>
    apiClient<Array<{ id: string; title: string; status: string; dueAt: string; availableGoalIds: string[] }>>(
      `/teacher/personalized-learning-plans/${id}/assignments/options`,
    ),
  linkAssignment: (id: string, goalId: string, assignmentId: string) =>
    apiClient<Record<string, unknown>>(`/teacher/personalized-learning-plans/${id}/goals/${goalId}/assignments`, {
      method: 'POST',
      body: JSON.stringify({ assignmentId }),
    }),
  interventionOptions: (id: string) =>
    apiClient<Array<{ id: string; concern: string; recommendedPractice: string; reviewAt: string; status: string }>>(
      `/teacher/personalized-learning-plans/${id}/interventions/options`,
    ),
  linkIntervention: (id: string, interventionId: string) =>
    apiClient<Record<string, unknown>>(`/teacher/personalized-learning-plans/${id}/intervention`, {
      method: 'POST',
      body: JSON.stringify({ interventionId }),
    }),
  updateLinkedIntervention: (id: string, body: Record<string, unknown>) =>
    apiClient<Record<string, unknown>>(`/teacher/personalized-learning-plans/${id}/intervention`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  exportCsv: (params: Record<string, string | number | undefined>, filename = 'talkora-personalized-learning-plans.csv') =>
    downloadCsv(params, filename),
}
