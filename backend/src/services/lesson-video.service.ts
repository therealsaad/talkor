import { ApiError } from '../utils/ApiError'
import { S3Service } from './S3Service'
import { LESSON_VIDEO_ASSETS } from './lesson-video-assets'
import type { LessonVideoActor, LessonVideoAsset } from './lesson-video.types'

export const DEFAULT_LESSON_VIDEO_URL_TTL_SECONDS = 300
export const MIN_LESSON_VIDEO_URL_TTL_SECONDS = 60
export const MAX_LESSON_VIDEO_URL_TTL_SECONDS = 900

export function lessonVideoUrlTtlSeconds(
  raw: string | undefined = process.env.LESSON_VIDEO_URL_TTL_SECONDS,
): number {
  if (raw === undefined || raw.trim() === '') return DEFAULT_LESSON_VIDEO_URL_TTL_SECONDS
  if (!/^\d+$/.test(raw.trim())) {
    throw ApiError.serviceUnavailable('Lesson video delivery is misconfigured')
  }
  const seconds = Number(raw)
  if (!Number.isSafeInteger(seconds) ||
      seconds < MIN_LESSON_VIDEO_URL_TTL_SECONDS ||
      seconds > MAX_LESSON_VIDEO_URL_TTL_SECONDS) {
    throw ApiError.serviceUnavailable('Lesson video delivery is misconfigured')
  }
  return seconds
}

interface VideoStorage {
  headVideo(key: string): Promise<{
    contentType: string | null
    contentLength: number | null
  } | null>
  createVideoGetUrl(key: string, contentType: string, expiresInSeconds: number): Promise<string>
}

interface LessonVideoDependencies {
  assets?: Readonly<Record<string, LessonVideoAsset>>
  storage?: VideoStorage
  getTtlSeconds?: () => number
  now?: () => number
}

export class LessonVideoService {
  private readonly assets: Readonly<Record<string, LessonVideoAsset>>
  private readonly storage: VideoStorage
  private readonly getTtlSeconds: () => number
  private readonly now: () => number

  constructor(dependencies: LessonVideoDependencies = {}) {
    this.assets = dependencies.assets ?? LESSON_VIDEO_ASSETS
    this.storage = dependencies.storage ?? S3Service
    this.getTtlSeconds = dependencies.getTtlSeconds ?? (() => lessonVideoUrlTtlSeconds())
    this.now = dependencies.now ?? Date.now
  }

  async createPlaybackUrl(assetId: string, actor: LessonVideoActor | undefined) {
    if (!actor) throw ApiError.unauthorized()
    if (actor.role !== 'STUDENT') throw ApiError.forbidden('Student login required')
    if (typeof assetId !== 'string' || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(assetId)) {
      throw ApiError.notFound('Lesson video not found')
    }

    const asset = Object.prototype.hasOwnProperty.call(this.assets, assetId)
      ? this.assets[assetId]
      : undefined
    if (!asset || asset.status !== 'active') throw ApiError.notFound('Lesson video not found')

    await asset.authorize(actor)
    const expiresInSeconds = this.getTtlSeconds()

    let head: Awaited<ReturnType<VideoStorage['headVideo']>>
    try {
      head = await this.storage.headVideo(asset.key)
    } catch {
      throw ApiError.serviceUnavailable('Lesson video storage is temporarily unavailable')
    }
    if (!head) throw ApiError.notFound('Lesson video is not available')

    const objectContentType = head.contentType?.split(';', 1)[0].trim().toLowerCase()
    if (objectContentType !== asset.contentType || !head.contentLength || head.contentLength < 1) {
      throw ApiError.serviceUnavailable('Lesson video is not ready for playback')
    }

    const issuedAt = this.now()
    let url: string
    try {
      url = await this.storage.createVideoGetUrl(
        asset.key,
        asset.contentType,
        expiresInSeconds,
      )
    } catch {
      throw ApiError.serviceUnavailable('Lesson video storage is temporarily unavailable')
    }

    return {
      url,
      contentType: asset.contentType,
      expiresInSeconds,
      expiresAt: new Date(issuedAt + expiresInSeconds * 1000).toISOString(),
    }
  }
}

export const lessonVideoService = new LessonVideoService()
