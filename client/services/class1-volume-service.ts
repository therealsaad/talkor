import { apiClient } from '@/lib/api-client'

export interface Class1VolumeSummary {
  id: string
  order: number
  title: string
  description: string
  status: 'locked' | 'unlocked' | 'in-progress' | 'completed'
  activityCount: number
  completedActivityCount: number
  completedActivityIds: string[]
  attemptCount: number
  accuracy: number
  totalTimeMs: number
  videoCompletedAt: string | null
  unlockedAt: string | null
  completedAt: string | null
}

export interface Class1VolumeActivity {
  id: string
  order: number
  type: 'MCQ' | 'SPEAK_PROMPT'
  title: string
  prompt: string
  choices?: string[]
  phrase?: string
  required: boolean
}

export interface Class1VolumePackage extends Class1VolumeSummary {
  video: {
    src: string
    mimeType: 'video/mp4'
  }
  learningObjectives: string[]
  activities: Class1VolumeActivity[]
}

export interface Class1VolumeAttemptResult {
  attempt: {
    activityId: string
    correct: boolean
    score: number
    attemptNumber: number
    feedback: string
  }
  progress: Class1VolumeSummary
  alreadyProcessed: boolean
  xpAwarded: number
  score: number
}

const volumePath = (volumeId: string) => `/progress/class1/volumes/${encodeURIComponent(volumeId)}`

export const class1VolumeService = {
  getCatalog(): Promise<Class1VolumeSummary[]> {
    return apiClient<Class1VolumeSummary[]>('/progress/class1/volumes')
  },

  getVolume(volumeId: string): Promise<Class1VolumePackage> {
    return apiClient<Class1VolumePackage>(volumePath(volumeId))
  },

  completeVideo(volumeId: string): Promise<Class1VolumePackage> {
    return apiClient<Class1VolumePackage>(`${volumePath(volumeId)}/video-completed`, {
      method: 'POST',
    })
  },

  submitAttempt(
    volumeId: string,
    activityId: string,
    input: { answer: string; startedAt: string; hintsUsed: number; idempotencyKey: string },
  ): Promise<Class1VolumeAttemptResult> {
    return apiClient<Class1VolumeAttemptResult>(
      `${volumePath(volumeId)}/activities/${encodeURIComponent(activityId)}/attempts`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    )
  },
}
