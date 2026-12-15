import { createKGLevelVideoAuthorizer } from './lesson-video-access.service'
import type { LessonVideoAsset } from './lesson-video.types'

export const LESSON_VIDEO_ASSETS: Readonly<Record<string, LessonVideoAsset>> = Object.freeze({
  'kg-level-06-vowels-introduction': Object.freeze({
    key: 'lessons/kg/level-06/vowels-introduction.mp4',
    contentType: 'video/mp4',
    status: 'planned',
    authorize: createKGLevelVideoAuthorizer(6),
  }),
})
