import { normalizeSpokenWords } from '@/lib/lesson-voice-choices'

export type Level7Activity = {
  id: string
  kind: 'listen-and-find' | 'repeat-after-julie' | 'speak-word' | 'match-picture' | 'missing-letter' | 'identify-word'
  prompt: string
  word: string
  meaning: string
  example: string
  spokenExample: string
  context: string
  picture: string
  pictureLabel: string
  narration: {
    introduction: string
    explanation: string
    prompt: string
  }
}

export type Level7WordStage = 'first-letter' | 'second-letter' | 'whole-word'
export type Level7SpeechLanguage = 'auto' | 'en-IN' | 'hi-IN' | 'mr-IN'

export const LEVEL7_SPEECH_LANGUAGES: ReadonlyArray<{ value: Level7SpeechLanguage; label: string }> = [
  { value: 'auto', label: 'Auto-detect' },
  { value: 'en-IN', label: 'English' },
  { value: 'hi-IN', label: 'Hindi' },
  { value: 'mr-IN', label: 'Marathi' },
]

export function level7StageTarget(word: string, stage: Level7WordStage): string {
  if (stage === 'first-letter') return word.slice(0, 1)
  if (stage === 'second-letter') return word.slice(1, 2)
  return word
}

export const LEVEL7_CORRECT_NARRATION_ID = 'kg07-correct'
export const LEVEL7_RETRY_NARRATION_ID = 'kg07-retry'
export const LEVEL7_GREETING_NARRATION_ID = 'kg07-greeting'
export const LEVEL7_LANGUAGE_SWITCH_NARRATION_ID = 'kg07-language-switch'

export const LEVEL7_ACTIVITIES: readonly Level7Activity[] = [
  {
    id: 'kg07-listen-find-my',
    kind: 'listen-and-find',
    prompt: 'Listen carefully, then say the word MY.',
    word: 'MY',
    meaning: 'MY tells us that something belongs to me.',
    example: 'MY book',
    spokenExample: 'This is MY book!',
    context: 'A child has a book that belongs to them.',
    picture: '🧒🏽📘',
    pictureLabel: 'A child with their book',
    narration: {
      introduction: 'kg07-teach-my',
      explanation: 'kg07-explain-my',
      prompt: 'kg07-prompt-my',
    },
  },
  {
    id: 'kg07-repeat-no',
    kind: 'repeat-after-julie',
    prompt: 'Listen to Miss Julie, then say NO.',
    word: 'NO',
    meaning: 'NO is a word we use when we do not want something.',
    example: 'NO, thank you.',
    spokenExample: 'We can say, NO, thank you.',
    context: 'NO, thank you.',
    picture: '🖐️🚫',
    pictureLabel: 'A kind stop hand',
    narration: {
      introduction: 'kg07-teach-no',
      explanation: 'kg07-explain-no',
      prompt: 'kg07-prompt-no',
    },
  },
  {
    id: 'kg07-speak-of',
    kind: 'speak-word',
    prompt: 'Say the little word in the sentence.',
    word: 'OF',
    meaning: 'OF joins words to tell us about something.',
    example: 'A cup OF tea',
    spokenExample: 'A cup OF tea!',
    context: 'A cup ___ tea',
    picture: '🍵',
    pictureLabel: 'A cup of tea',
    narration: {
      introduction: 'kg07-teach-of',
      explanation: 'kg07-explain-of',
      prompt: 'kg07-prompt-of',
    },
  },
  {
    id: 'kg07-match-so',
    kind: 'match-picture',
    prompt: 'Look at the happy face, then say SO.',
    word: 'SO',
    meaning: 'SO can tell us how someone feels.',
    example: 'I am SO happy!',
    spokenExample: 'I am SO happy!',
    context: 'I am SO happy!',
    picture: '😊✨',
    pictureLabel: 'A happy smiling face',
    narration: {
      introduction: 'kg07-teach-so',
      explanation: 'kg07-explain-so',
      prompt: 'kg07-prompt-so',
    },
  },
  {
    id: 'kg07-missing-to',
    kind: 'missing-letter',
    prompt: 'Say the little word in the sentence.',
    word: 'TO',
    meaning: 'TO can show where someone is going.',
    example: 'We go TO school.',
    spokenExample: 'We go TO school.',
    context: 'We go ___ school.',
    picture: '🧒🏽➡️🏫',
    pictureLabel: 'A child going to school',
    narration: {
      introduction: 'kg07-teach-to',
      explanation: 'kg07-explain-to',
      prompt: 'kg07-prompt-to',
    },
  },
  {
    id: 'kg07-identify-we',
    kind: 'identify-word',
    prompt: 'Say the word that means you and I together.',
    word: 'WE',
    meaning: 'WE means you and I together.',
    example: 'WE play together.',
    spokenExample: 'WE play together!',
    context: 'WE play together.',
    picture: '🧒🏽👧🏻',
    pictureLabel: 'Two children together',
    narration: {
      introduction: 'kg07-teach-we',
      explanation: 'kg07-explain-we',
      prompt: 'kg07-prompt-we',
    },
  },
]

export function matchesLevel7SpokenWord(transcript: string, expectedWord: string): boolean {
  const spoken = normalizeSpokenWords(transcript)
  const expected = normalizeSpokenWords(expectedWord)
  return spoken.length > 0 && spoken === expected
}
