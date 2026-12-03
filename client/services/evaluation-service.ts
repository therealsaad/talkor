import { apiClient, apiClientBlob } from '@/lib/api-client'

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
  excusedCount?: number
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
  assessmentType?: string | null
  status: 'draft' | 'scheduled' | 'published' | 'completed' | 'archived'
  participatingCount: number
  eligibleCount: number
  availableResults: number
  pendingGrading: number
  averagePercentage: number | null
}

export type Paginated<T> = {
  rows: T[]
  pagination: { page: number; limit: number; total: number; pages: number }
}

export type EvaluationAssignmentDetail = {
  id: string
  title: string
  description: string | null
  instructions: string
  assignmentType: string | null
  grade: number
  className: string | null
  teacherName: string | null
  assignedAt: string
  dueAt: string
  status: string
  maximumMarks: number | null
  summary: { eligible: number; submitted: number; pending: number; overdue: number; excused: number; reviewed: number }
  submissions: Array<{
    student: { id: string; name: string; grade: number; className: string | null; rollNumber: string }
    status: string
    submittedAt: string | null
    reviewedAt: string | null
    score: number | null
    revisionRequested: boolean
  }>
}

export type EvaluationAssessmentDetail = {
  id: string
  title: string
  description: string | null
  instructions: string | null
  topic: string
  assessmentType: string | null
  grade: number
  className: string | null
  teacherName: string | null
  scheduledAt: string
  durationMinutes: number
  maximumMarks: number
  status: string
  questions: Array<{ id: string; type: string; prompt: string; options: string[]; marks: number }>
  summary: { eligible: number; attempted: number; graded: number; pendingGrading: number; excused: number; averagePercentage: number | null }
  scoreBands: Array<{ band: string; count: number }>
  results: Array<{
    student: { id: string; name: string; grade: number; className: string | null; rollNumber: string }
    status: string
    submittedAt: string | null
    gradedAt: string | null
    score: number | null
    percentage: number | null
  }>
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
  overview: (params: Record<string, string | number | undefined> = {}) => apiClient<{
    totalAssignments: number
    publishedAssignments: number
    activeAssignments: number
    completedAssignments: number
    pendingSubmissions: number
    overdueSubmissions: number
    submittedSubmissions: number
    assignmentParticipationRate: number | null
    totalAssessments: number
    upcomingAssessments: number
    completedAssessments: number
    pendingGrading: number
    assessmentParticipationRate: number | null
    averageAssessmentPerformance: number | null
    gradedAssessmentCount: number
    assignmentStatuses: Array<{ status: string; count: number }>
    assessmentStatuses: Array<{ status: string; count: number }>
    teacherSummaries: Array<{ teacherId: string; teacherName: string; assignments: number; submissions: number; eligible: number; assessments: number; pendingGrading: number }>
    definitions: Record<string, string>
  }>(`/school/evaluation/overview${queryString(params)}`),
  assignments: (params: Record<string, string | number | undefined> = {}) =>
    apiClient<Paginated<EvaluationAssignment>>(`/school/evaluation/assignments${queryString(params)}`),
  assessments: (params: Record<string, string | number | undefined> = {}) =>
    apiClient<Paginated<EvaluationAssessment>>(`/school/evaluation/assessments${queryString(params)}`),
  assignmentDetail: (id: string) => apiClient<EvaluationAssignmentDetail>(`/school/evaluation/assignments/${encodeURIComponent(id)}`),
  assessmentDetail: (id: string) => apiClient<EvaluationAssessmentDetail>(`/school/evaluation/assessments/${encodeURIComponent(id)}`),
  exportCsv: async (kind: 'assignments' | 'assessments', params: Record<string, string | number | undefined> = {}) => {
    const blob = await apiClientBlob(`/school/evaluation/${kind}/export.csv${queryString(params)}`)
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `talkora-school-${kind}.csv`
    anchor.click()
    URL.revokeObjectURL(url)
  },
}
