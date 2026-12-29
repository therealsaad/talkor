import type { LevelActivity, SuggestedActivity } from '../../../types'

/** Add reviewed, working exercises. Empty means NOT student-playable.
 * The full 16-session curriculum lives in backend/src/curriculum/spoken-v2/describing-people.json
 * and powers the interactive staff classroom preview. */
export const activities: LevelActivity[] = []

/** Editorial ideas aligned to Maharashtra CEFR A2 Unit 1: Describing People. */
export const suggestedActivities: SuggestedActivity[] = [
  {
    "label": "Week 1 (Learn): Welcome to Friendship Campus & Core Descriptors",
    "mode": "conversation",
    "educatorNote": "Neutral illustrated characters introduce tall, short, curly, kind, funny, shy, friendly, honest, strong, helpful."
  },
  {
    "label": "Week 2 (Use): Sentence Building & Comparatives",
    "mode": "sentence-builder",
    "educatorNote": "Guided sentence blanks build complete sentences, -er + than, and more + adjective + than."
  },
  {
    "label": "Week 3 (Perform): TH Sounds, Word Stress & Role-Play",
    "mode": "role-play",
    "educatorNote": "Sound Studio (/θ/ vs /ð/), animated syllable stress, Guess the Character, and Meet a New Classmate."
  },
  {
    "label": "Week 4 (Review): Describe & Compare Two People in Six Sentences",
    "mode": "speaking-reflection",
    "educatorNote": "4-part rubric (1-4 scale). Pronunciation remains unverified until acoustic scoring or educator review."
  }
]
