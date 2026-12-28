import type { Role } from '../utils/jwt'

export type LessonVideoContentType = 'video/mp4' | 'video/webm'

export interface LessonVideoActor {
  id: string
  role: Role
  schoolId: string
}

export type LessonVideoAuthorizer = (actor: LessonVideoActor) => Promise<void>

export interface LessonVideoAsset {
  key: string
  contentType: LessonVideoContentType
  status: 'planned' | 'active'
  authorize: LessonVideoAuthorizer
}
