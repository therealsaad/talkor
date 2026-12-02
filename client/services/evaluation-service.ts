import { apiClient } from '@/lib/api-client'

export type EvaluationAssignment = {
  id: string
  title: string
  grade: number
  className: string | null
  teacherName: string | null
  assignedAt: string
  dueAt: string
  eligibleCount: number
  submittedCount: number
  pendingCount: number
  overdueCount: number
  status: 'draft' | 'published' | 'closed' | 'archived'
}

export type EvaluationAssessment = {
  id: string
  title: string
  grade: number
  className: string | null
  teacherName: string | null
  scheduledAt: string
  durationMinutes: number
  maximumMarks: number
  status: 'draft' | 'scheduled' | 'published' | 'completed' | 'archived'
  participatingCount: number
  eligibleCount: number
  availableResults: number
}

export type Paginated<T> = {
  rows: T[]
  pagination: { page: number; limit: number; total: number; pages: number }
}

function queryString(params: Record<string, string | number | undefined>) {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') query.set(key, String(value))
  const text = query.toString()
  return text ? `?${text}` : ''
}

export const evaluationService = {
  options: () => apiClient<{
    grades: Array<{ value: string; label: string }>
    classrooms: Array<{ value: string; label: string }>
    teachers: Array<{ value: string; label: string }>
  }>('/school/evaluation/options'),
  overview: () => apiClient<{
    totalAssignments: number
    activeAssignments: number
    pendingSubmissions: number
    overdueSubmissions: number
    upcomingAssessments: number
    completedAssessments: number
    averageAssessmentPerformance: number | null
  }>('/school/evaluation/overview'),
  assignments: (params: Record<string, string | number | undefined> = {}) =>
    apiClient<Paginated<EvaluationAssignment>>(`/school/evaluation/assignments${queryString(params)}`),
  assessments: (params: Record<string, string | number | undefined> = {}) =>
    apiClient<Paginated<EvaluationAssessment>>(`/school/evaluation/assessments${queryString(params)}`),
  assignmentDetail: (id: string) => apiClient<Record<string, unknown>>(`/school/evaluation/assignments/${encodeURIComponent(id)}`),
  assessmentDetail: (id: string) => apiClient<Record<string, unknown>>(`/school/evaluation/assessments/${encodeURIComponent(id)}`),
}
