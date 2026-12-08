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
  type: 'MCQ' | 'LISTENING_CHOICE' | 'MISSING_LETTER' | 'LETTER_ORDER' | 'MULTIPLE_SELECT' | 'MATCHING' | 'SENTENCE_COMPLETION' | 'SPEAK_PROMPT' | 'SEQUENTIAL_SPEAK'
  title: string
  prompt: string
  choices?: Array<string | { id: string; label: string }>
  phrase?: string
  spokenPrompt?: string
  pattern?: string
  letters?: string[]
  sentenceParts?: readonly [string, string]
  pairs?: Array<{ id: string; left: string; right: string }>
  matchingLefts?: string[]
  matchingRights?: string[]
  phrases?: string[]
  required: boolean
}

export interface Class1VolumePackage extends Class1VolumeSummary {
  playbackId: string
  contentVersion: string | null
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

  completeVideo(volumeId: string, input: { playbackId: string; watchedSeconds: number; durationSeconds: number; checkpoints?: number[] }): Promise<Class1VolumePackage> {
    return apiClient<Class1VolumePackage>(`${volumePath(volumeId)}/video-completed`, {
      method: 'POST',
      body: JSON.stringify({ ...input, videoEnded: true }),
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
