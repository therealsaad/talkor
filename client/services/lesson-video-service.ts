import { apiClient } from '@/lib/api-client'

export interface LessonVideoPlayback {
  url: string
  contentType: 'video/mp4' | 'video/webm'
  expiresInSeconds: number
  expiresAt: string
}

const ASSET_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,79}$/

export function getLessonVideoPlayback(assetId: string): Promise<LessonVideoPlayback> {
  if (!ASSET_ID_PATTERN.test(assetId)) {
    throw new Error('Invalid lesson video identifier')
  }
  return apiClient<LessonVideoPlayback>(
    `/lesson-videos/${encodeURIComponent(assetId)}/playback`,
    { cache: 'no-store' },
  )
}
