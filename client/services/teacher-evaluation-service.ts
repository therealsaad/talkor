import { apiClient, apiClientBlob } from '@/lib/api-client'

export type AssignmentSummary = {
  id: string; title: string; grade: number; className: string | null
  assignedAt: string; dueAt: string; eligibleCount: number; submittedCount: number
  pendingCount: number; reviewedCount: number; overdueCount: number
  status: 'draft' | 'scheduled' | 'published' | 'closed' | 'archived'
}
export type AssessmentSummary = {
  id: string; title: string; grade: number; className: string | null; topic: string
  assessmentType?: string; scheduledAt: string; durationMinutes: number; maximumMarks: number
  eligibleCount: number; submittedCount: number; pendingGrading: number
  status: 'draft' | 'scheduled' | 'published' | 'completed' | 'archived'
}

function query(params: Record<string, string | number | undefined>) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') search.set(key, String(value))
  const text = search.toString()
  return text ? `?${text}` : ''
}

export async function downloadTeacherCsv(endpoint: string, filename: string) {
  const blob = await apiClientBlob(endpoint)
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

export const teacherEvaluationService = {
  assignmentOverview: () => apiClient<Record<string, unknown>>('/teacher/assignments/overview'),
  assignmentOptions: () => apiClient<{ grades: any[]; classrooms: any[]; students: any[] }>('/teacher/assignments/options'),
  assignments: (params: Record<string, string | number | undefined> = {}) =>
    apiClient<{ rows: AssignmentSummary[]; pagination: { page: number; limit: number; total: number; pages: number } }>('/teacher/assignments' + query(params)),
  exportAssignments: (params: Record<string, string | number | undefined> = {}) =>
    downloadTeacherCsv('/teacher/assignments/export.csv' + query(params), 'talkora-assignment-summary.csv'),
  assignmentDetail: (id: string) => apiClient<any>('/teacher/assignments/' + id),
  createAssignment: (body: Record<string, unknown>) => apiClient<{ id: string; status: string }>('/teacher/assignments', { method: 'POST', body: JSON.stringify(body) }),
  transitionAssignment: (id: string, action: string, body: Record<string, unknown> = {}) =>
    apiClient<any>('/teacher/assignments/' + id + '/transition', { method: 'POST', body: JSON.stringify({ action, ...body }) }),
  deleteAssignment: (id: string) => apiClient<any>('/teacher/assignments/' + id, { method: 'DELETE' }),
  updateAssignment: (id: string, body: Record<string, unknown>) => apiClient<any>('/teacher/assignments/' + id, { method: 'PATCH', body: JSON.stringify(body) }),
  reviewAssignment: (assignmentId: string, studentId: string, body: Record<string, unknown>) =>
    apiClient<any>('/teacher/assignments/' + assignmentId + '/submissions/' + studentId + '/review', { method: 'POST', body: JSON.stringify(body) }),
  assessmentOverview: () => apiClient<Record<string, unknown>>('/teacher/assessments/overview'),
  assessmentOptions: () => apiClient<{ grades: any[]; classrooms: any[]; students: any[] }>('/teacher/assessments/options'),
  assessments: (params: Record<string, string | number | undefined> = {}) =>
    apiClient<{ rows: AssessmentSummary[]; pagination: { page: number; limit: number; total: number; pages: number } }>('/teacher/assessments' + query(params)),
  exportAssessmentResults: (params: Record<string, string | number | undefined> = {}) =>
    downloadTeacherCsv('/teacher/assessments/export.csv' + query(params), 'talkora-assessment-results.csv'),
  assessmentDetail: (id: string) => apiClient<any>('/teacher/assessments/' + id),
  createAssessment: (body: Record<string, unknown>) => apiClient<{ id: string; status: string }>('/teacher/assessments', { method: 'POST', body: JSON.stringify(body) }),
  transitionAssessment: (id: string, action: string, body: Record<string, unknown> = {}) =>
    apiClient<any>('/teacher/assessments/' + id + '/transition', { method: 'POST', body: JSON.stringify({ action, ...body }) }),
  deleteAssessment: (id: string) => apiClient<any>('/teacher/assessments/' + id, { method: 'DELETE' }),
  updateAssessment: (id: string, body: Record<string, unknown>) => apiClient<any>('/teacher/assessments/' + id, { method: 'PATCH', body: JSON.stringify(body) }),
  gradeAssessment: (assessmentId: string, studentId: string, body: Record<string, unknown>) =>
    apiClient<any>('/teacher/assessments/' + assessmentId + '/attempts/' + studentId + '/grade', { method: 'POST', body: JSON.stringify(body) }),
  learningOverview: (params: Record<string, string | number | undefined> = {}) =>
    apiClient<any>('/teacher/learning-insights/overview' + query(params)),
  exportClassroomLearning: (params: Record<string, string | number | undefined> = {}) =>
    downloadTeacherCsv('/teacher/learning-insights/classrooms/export.csv' + query(params), 'talkora-classroom-learning-summary.csv'),
  exportStudentLearning: (id: string, params: Record<string, string | number | undefined> = {}) =>
    downloadTeacherCsv('/teacher/learning-insights/students/' + id + '/export.csv' + query(params), 'talkora-student-learning-summary.csv'),
  studentInsight: (id: string, params: Record<string, string | number | undefined> = {}) =>
    apiClient<any>('/teacher/learning-insights/students/' + id + query(params)),
  interventions: (params: Record<string, string | number | undefined> = {}) =>
    apiClient<any>('/teacher/learning-insights/interventions' + query(params)),
  createIntervention: (body: Record<string, unknown>) =>
    apiClient<any>('/teacher/learning-insights/interventions', { method: 'POST', body: JSON.stringify(body) }),
  updateIntervention: (id: string, body: Record<string, unknown>) =>
    apiClient<any>('/teacher/learning-insights/interventions/' + id, { method: 'PATCH', body: JSON.stringify(body) }),
}
