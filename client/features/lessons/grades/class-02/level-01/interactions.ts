import type { LevelInteractionConfig } from '../../../types'
import type { JulieVisualState } from '@/components/student/lesson/miss-julie-character'

/** Intentionally non-playable until the backend grants an approved activity scope. */
export const interactions = {
  allowedModes: ['picture-choice', 'guided-dialogue'],
  requireMicrophone: false,
  disableMusicDuringSpeech: true,
  allowReplayCompletedLevels: false,
  teacherStates: ['greeting', 'speaking', 'listening', 'thinking', 'modeling', 'encouraging', 'celebrating'] satisfies JulieVisualState[],
} as const satisfies LevelInteractionConfig
