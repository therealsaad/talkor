import { ApiError } from '../../src/utils/ApiError'
import { buildVideoGetObjectInput } from '../../src/services/S3Service'
import {
  createKGLevelVideoAuthorizer,
  type KGLevelVideoAccessStore,
} from '../../src/services/lesson-video-access.service'
import { LESSON_VIDEO_ASSETS } from '../../src/services/lesson-video-assets'
import {
  DEFAULT_LESSON_VIDEO_URL_TTL_SECONDS,
  LessonVideoService,
  lessonVideoUrlTtlSeconds,
} from '../../src/services/lesson-video.service'
import type { LessonVideoActor, LessonVideoAsset } from '../../src/services/lesson-video.types'

const actor: LessonVideoActor = {
  id: '64b000000000000000000001',
  schoolId: '64b000000000000000000002',
  role: 'STUDENT',
}
const activeAsset: LessonVideoAsset = {
  key: 'lessons/kg/level-06/vowels-introduction.mp4',
  contentType: 'video/mp4',
  status: 'active',
  authorize: async () => undefined,
}

function makeService(overrides: {
  assets?: Readonly<Record<string, LessonVideoAsset>>
  headVideo?: jest.Mock
  createVideoGetUrl?: jest.Mock
  getTtlSeconds?: () => number
  now?: () => number
} = {}) {
  const storage = {
    headVideo: overrides.headVideo ?? jest.fn().mockResolvedValue({
      contentType: 'video/mp4',
      contentLength: 1024,
    }),
    createVideoGetUrl: overrides.createVideoGetUrl ?? jest.fn().mockResolvedValue('https://signed.example.invalid/video'),
  }
  const assets = overrides.assets ?? { 'kg-level-06-vowels-introduction': activeAsset }
  const service = new LessonVideoService({
    assets,
    storage,
    getTtlSeconds: overrides.getTtlSeconds ?? (() => 300),
    now: overrides.now ?? (() => 1_800_000_000_000),
  })
  return { service, storage }
}

describe('private lesson video delivery', () => {
  it('creates an authorized short-lived URL for the server-mapped object and MIME type', async () => {
    const authorize = jest.fn().mockResolvedValue(undefined)
    const asset = { ...activeAsset, authorize }
    const { service, storage } = makeService({
      assets: { 'kg-level-06-vowels-introduction': asset },
    })

    await expect(service.createPlaybackUrl('kg-level-06-vowels-introduction', actor)).resolves.toEqual({
      url: 'https://signed.example.invalid/video',
      contentType: 'video/mp4',
      expiresInSeconds: 300,
      expiresAt: '2027-01-15T08:05:00.000Z',
    })
    expect(authorize).toHaveBeenCalledWith(actor)
    expect(storage.headVideo).toHaveBeenCalledWith('lessons/kg/level-06/vowels-introduction.mp4')
    expect(storage.createVideoGetUrl).toHaveBeenCalledWith(
      'lessons/kg/level-06/vowels-introduction.mp4',
      'video/mp4',
      300,
    )
  })

  it('rejects unauthenticated and non-student callers before touching storage', async () => {
    const { service, storage } = makeService()

    await expect(service.createPlaybackUrl('kg-level-06-vowels-introduction', undefined))
      .rejects.toMatchObject({ statusCode: 401 })
    await expect(service.createPlaybackUrl('kg-level-06-vowels-introduction', {
      ...actor, role: 'TEACHER',
    })).rejects.toMatchObject({ statusCode: 403 })
    expect(storage.headVideo).not.toHaveBeenCalled()
  })

  it('does not expose unknown, malformed, or planned identifiers', async () => {
    const { service, storage } = makeService()

    await expect(service.createPlaybackUrl('../private-key', actor))
      .rejects.toMatchObject({ statusCode: 404 })
    await expect(service.createPlaybackUrl('not-registered', actor))
      .rejects.toMatchObject({ statusCode: 404 })
    await expect(new LessonVideoService().createPlaybackUrl('kg-level-06-vowels-introduction', actor))
      .rejects.toMatchObject({ statusCode: 404 })
    expect(LESSON_VIDEO_ASSETS['kg-level-06-vowels-introduction']).toMatchObject({
      key: 'lessons/kg/level-06/vowels-introduction.mp4',
      contentType: 'video/mp4',
      status: 'planned',
    })
    expect(storage.headVideo).not.toHaveBeenCalled()
  })

  it('returns not found for a missing object and never signs it', async () => {
    const createVideoGetUrl = jest.fn()
    const { service } = makeService({
      headVideo: jest.fn().mockResolvedValue(null),
      createVideoGetUrl,
    })

    await expect(service.createPlaybackUrl('kg-level-06-vowels-introduction', actor))
      .rejects.toMatchObject({ statusCode: 404 })
    expect(createVideoGetUrl).not.toHaveBeenCalled()
  })

  it('fails safely on object metadata mismatch and AWS failures', async () => {
    const mismatched = makeService({
      headVideo: jest.fn().mockResolvedValue({ contentType: 'application/octet-stream', contentLength: 10 }),
    })
    await expect(mismatched.service.createPlaybackUrl('kg-level-06-vowels-introduction', actor))
      .rejects.toMatchObject({ statusCode: 503 })
    expect(mismatched.storage.createVideoGetUrl).not.toHaveBeenCalled()

    const failed = makeService({
      headVideo: jest.fn().mockRejectedValue(new Error('internal S3 diagnostic')),
    })
    await expect(failed.service.createPlaybackUrl('kg-level-06-vowels-introduction', actor))
      .rejects.toMatchObject({
        statusCode: 503,
        message: 'Lesson video storage is temporarily unavailable',
      })
    await expect(failed.service.createPlaybackUrl('kg-level-06-vowels-introduction', actor))
      .rejects.not.toThrow('internal S3 diagnostic')

    const signingFailed = makeService({
      createVideoGetUrl: jest.fn().mockRejectedValue(new Error('signing diagnostic')),
    })
    await expect(signingFailed.service.createPlaybackUrl('kg-level-06-vowels-introduction', actor))
      .rejects.toMatchObject({
        statusCode: 503,
        message: 'Lesson video storage is temporarily unavailable',
      })
  })

  it('validates configurable URL expiry bounds', () => {
    expect(lessonVideoUrlTtlSeconds(undefined)).toBe(DEFAULT_LESSON_VIDEO_URL_TTL_SECONDS)
    expect(lessonVideoUrlTtlSeconds('120')).toBe(120)
    expect(() => lessonVideoUrlTtlSeconds('59')).toThrow(ApiError)
    expect(() => lessonVideoUrlTtlSeconds('901')).toThrow(ApiError)
    expect(() => lessonVideoUrlTtlSeconds('not-a-number')).toThrow(ApiError)
  })

  it('builds a private GetObject response without signing a fixed Range header', () => {
    const input = buildVideoGetObjectInput(
      'talkora-private-bucket',
      activeAsset.key,
      activeAsset.contentType,
    )
    expect(input).toMatchObject({
      Bucket: 'talkora-private-bucket',
      Key: 'lessons/kg/level-06/vowels-introduction.mp4',
      ResponseContentType: 'video/mp4',
      ResponseContentDisposition: 'inline',
      ResponseCacheControl: 'private, no-store',
    })
    expect(input).not.toHaveProperty('Range')
  })
})

describe('KG lesson video access policy', () => {
  function makeStore(overrides: Partial<KGLevelVideoAccessStore> = {}): KGLevelVideoAccessStore {
    return {
      findStudent: jest.fn().mockResolvedValue({
        id: actor.id, grade: 0, status: 'active', kgAlphabetPilotEnabled: true,
        kgLevel6ReleaseApproved: true,
      }),
      getKG1CurrentIndex: jest.fn().mockResolvedValue(8),
      getKG2CurrentIndex: jest.fn().mockResolvedValue(6),
      getContinuationProgress: jest.fn().mockResolvedValue({
        currentIndex: 4, completedAt: new Date('2026-01-01T00:00:00Z'),
      }),
      ...overrides,
    }
  }

  it('checks Level 6 eligibility and Level 5 completion for the same student and school', async () => {
    const store = makeStore()
    await expect(createKGLevelVideoAuthorizer(6, store)(actor)).resolves.toBeUndefined()
    expect(store.findStudent).toHaveBeenCalledWith(actor.id, actor.schoolId)
    expect(store.getContinuationProgress).toHaveBeenCalledWith(actor.id, actor.schoolId, 5)
  })

  it('rejects a different school/student identity and incomplete prerequisites', async () => {
    const absentStudentStore = makeStore({
      findStudent: jest.fn().mockResolvedValue(null),
    })
    await expect(createKGLevelVideoAuthorizer(6, absentStudentStore)({
      ...actor, schoolId: '64b000000000000000000099',
    })).rejects.toMatchObject({ statusCode: 403 })
    expect(absentStudentStore.getKG1CurrentIndex).not.toHaveBeenCalled()

    const incompleteStore = makeStore({
      getContinuationProgress: jest.fn().mockResolvedValue({
        currentIndex: 3, completedAt: undefined,
      }),
    })
    await expect(createKGLevelVideoAuthorizer(6, incompleteStore)(actor))
      .rejects.toMatchObject({ statusCode: 403 })
  })

  it('rejects students without the KG pilot entitlement', async () => {
    const store = makeStore({
      findStudent: jest.fn().mockResolvedValue({
        id: actor.id, grade: 1, status: 'active', kgAlphabetPilotEnabled: false,
      }),
    })
    await expect(createKGLevelVideoAuthorizer(6, store)(actor))
      .rejects.toMatchObject({ statusCode: 403 })
  })

  it('requires explicit Level 6 release approval even after Level 5 completion', async () => {
    const store = makeStore({
      findStudent: jest.fn().mockResolvedValue({
        id: actor.id, grade: 0, status: 'active', kgAlphabetPilotEnabled: true,
        kgLevel6ReleaseApproved: false,
      }),
    })
    await expect(createKGLevelVideoAuthorizer(6, store)(actor))
      .rejects.toMatchObject({ statusCode: 403, message: 'Kindergarten Level 6 has not been released for this student' })
    expect(store.getContinuationProgress).toHaveBeenCalledWith(actor.id, actor.schoolId, 5)
  })
})
