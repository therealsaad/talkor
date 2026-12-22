import { apiClient } from '@/lib/api-client'

export type LearningOverview = {
  activeLearners: number
  studentsWithEvidence: number
  studentsWithoutSufficientEvidence: number
  recordedActivities: number
  kgAlphabetAttempts: number
  verifiedCompletions: number
  averageAccuracy: number | null
  learningTimeMinutes: number | null
  studentsRequiringPractice: number
  unresolvedMistakeRecords: number
  assessmentParticipationRate: number | null
  gradedAssessmentAverage: number | null
  pendingGrading: number
  assignmentParticipationRate: number | null
  activeInterventions: number
  overdueInterventionReviews: number
  completedInterventions: number
  activeLearningPlans: number
  evidenceAvailable: boolean
  definitions: Record<string, unknown>
}

export type SkillEvidence = {
  skill: string
  attempts: number
  averageAccuracy: number | null
}

export type LearningDifficulty = {
  skill: string
  occurrences: number
  studentCount: number
  lastOccurredAt: string
}

function queryString(params: Record<string, string | number | undefined>) {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') query.set(key, String(value))
  const text = query.toString()
  return text ? `?${text}` : ''
}

export type AICurriculumReadiness = {
  guidedAdapters: number
  staffSemanticAdapters: number
  nonKgAddresses: number
  studentReleaseCertified: false
  levels: { address: string; title: string; totalSpeakingSteps: number; modelSupportedSpeakingSteps: number; localOnlySpeakingSteps: number }[]
}

export const learningIntelligenceService = {
  aiCurriculumReadiness: () => apiClient<AICurriculumReadiness>('/school/learning-intelligence/ai-curriculum-readiness'),
  overview: (params: Record<string, string | number | undefined> = {}) =>
    apiClient<LearningOverview>(`/school/learning-intelligence/overview${queryString(params)}`),
  skills: (params: Record<string, string | number | undefined> = {}) =>
    apiClient<{ evidenceAvailable: boolean; skills: SkillEvidence[] }>(`/school/learning-intelligence/skills${queryString(params)}`),
  difficulties: (params: Record<string, string | number | undefined> = {}) =>
    apiClient<LearningDifficulty[]>(`/school/learning-intelligence/difficulties${queryString(params)}`),
  trends: (params: Record<string, string | number | undefined> = {}) =>
    apiClient<{ evidenceAvailable: boolean; period: 'weekly' | 'monthly'; data: Array<{ period: string; attempts: number; averageAccuracy: number | null }> }>(`/school/learning-intelligence/trends${queryString(params)}`),
  interventions: (params: Record<string, string | number | undefined> = {}) =>
    apiClient<{ rows: Record<string, unknown>[]; pagination: { page: number; limit: number; total: number; pages: number } }>(`/school/learning-intelligence/interventions${queryString(params)}`),
}

