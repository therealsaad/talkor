import type { LevelInteractionConfig } from '../../../types'

export const interactions: LevelInteractionConfig = {
  "allowedModes": [
    "conversation",
    "role-play",
    "sentence-builder",
    "listen-and-answer",
    "speaking-reflection"
  ],
  "requireMicrophone": true,
  "disableMusicDuringSpeech": true,
  "allowReplayCompletedLevels": true,
  "teacherStates": [
    "idle",
    "greeting",
    "speaking",
    "listening",
    "thinking",
    "pointing",
    "modeling",
    "teaching",
    "encouraging",
    "retry",
    "celebrating"
  ]
}
