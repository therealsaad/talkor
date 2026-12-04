import { apiClient, apiClientBlob } from '@/lib/api-client'

export type MonitoringParams = Record<string, string | number | undefined>

export interface MonitoringOptions {
  grades: Array<{ value: number; label: string }>
  classrooms: string[]
  teachers: Array<{ id: string; name: string }>
}

export interface LearningPlanSummaryMetrics {
  studentsWithActivePlans: number
  activePlans: number
  draftPlans: number
  completedPlans: number
  plansRequiringReview: number
  overdueReviews: number
  overdueTargets: number
  activeInterventions: number
  completedInterventions: number
  studentsWithInsufficientEvidence: number
  definitions: Record<string, string>
}

export interface MonitoringEvidence {
  recordedAt: string | null
  source: string
  observations: number
  value: number | null
}

export interface LearningPlanMonitoringRow {
  id: string
  student: { id: string; name: string; grade: number; className: string | null }
  teacher: { id: string; name: string } | null
  title: string
  status: string
  goalCount: number
  achievedGoals: number
  goalProgressPercent: number | null
  targetAt: string
  reviewAt: string
  latestProgressEvidence: (MonitoringEvidence & { goal: string }) | null
  linkedInterventionStatus: string | null
}

export interface LearningPlanDetail extends Omit<LearningPlanMonitoringRow, 'teacher'> {
  teacher: { id: string; name: string }
  description: string
  learningObjective: string
  teacherRecommendations: string
  startAt: string
  goals: Array<{
    goalId: string
    skill: string
    description: string
    successCriteria: string
    metric: string
    targetValue?: number
    status: string
    progressPercent: number | null
    baseline: { value?: number; observations: number; source: string; recordedAt: string }
    currentEvidence: { recordedAt: string | null; source: string; observations: number; value: number | null }
    linkedAssignments: Array<{ id: string; title: string; status: string; dueAt: string }>
    linkedActivities: Array<{ id: string; title: string; type: string }>
    reviewHistory: Array<Record<string, unknown> & { reviewerName: string; reviewedAt: string }>
  }>
  linkedIntervention: {
    id: string
    concern: string
    recommendedPractice: string
    followUpAt: string
    status: string
    recordedOutcomeOrNotes: string | null
    evidenceAvailable: boolean
    evidenceNote: string
  } | null
  assessmentEvidence: Array<{ goal: string; metric: string; evidence: MonitoringEvidence }>
  assessmentLinkNote: string
  reviewHistory: Array<Record<string, unknown> & { reviewerName: string; reviewedAt: string }>
}

export interface MonitoringIntervention {
  id: string
  student: { id: string; name: string; grade: number; className: string | null } | null
  grade: number | null
  className: string | null
  teacher: { id: string; name: string } | null
  concern: string
  objectives: string
  status: string
  followUpAt: string
  recordedOutcomeOrNotes: string | null
  evidenceAvailable: boolean
  evidenceNote: string
  updatedAt: string
}

export interface PagedResult<T> {
  rows: T[]
  pagination: { page: number; limit: number; total: number; pages: number }
}

export interface MonitoringAnalytics {
  planStatuses: Array<{ status: string; count: number }>
  goalStatuses: Array<{ status: string; count: number }>
  interventionStatuses: Array<{ status: string; count: number }>
  reviewActivity: Array<{ month: string; reviews: number }>
}

function queryString(params: MonitoringParams) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value))
  }
  const value = search.toString()
  return value ? `?${value}` : ''
}

async function downloadCsv(params: MonitoringParams, filename: string) {
  const blob = await apiClientBlob(`/school/learning-plan-monitoring/export.csv${queryString(params)}`)
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

export const schoolLearningPlanMonitoringService = {
  options: () => apiClient<MonitoringOptions>('/school/learning-plan-monitoring/options'),
  summary: (params: MonitoringParams = {}) =>
    apiClient<LearningPlanSummaryMetrics>(`/school/learning-plan-monitoring/summary${queryString(params)}`),
  analytics: (params: MonitoringParams = {}) =>
    apiClient<MonitoringAnalytics>(`/school/learning-plan-monitoring/analytics${queryString(params)}`),
  plans: (params: MonitoringParams = {}) =>
    apiClient<PagedResult<LearningPlanMonitoringRow>>(`/school/learning-plan-monitoring/plans${queryString(params)}`),
  detail: (id: string) =>
    apiClient<LearningPlanDetail>(`/school/learning-plan-monitoring/plans/${encodeURIComponent(id)}`),
  interventions: (params: MonitoringParams = {}) =>
    apiClient<PagedResult<MonitoringIntervention>>(`/school/learning-plan-monitoring/interventions${queryString(params)}`),
  exportCsv: (params: MonitoringParams, filename: string) => downloadCsv(params, filename),
}
