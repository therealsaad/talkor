import type { Class1VolumeActivity, Class1VolumeDefinition } from './types'

const vowels = ['A', 'E', 'I', 'O', 'U'] as const
const lowercaseVowels = vowels.map((letter) => letter.toLowerCase())

function activityId(order: number): string {
  return `g01-v01-a${String(order).padStart(2, '0')}`
}

function multipleChoice(
  order: number,
  title: string,
  prompt: string,
  choices: readonly string[],
  answer: string,
  difficulty: Class1VolumeActivity['difficulty'] = 'easy',
): Class1VolumeActivity {
  return {
    id: activityId(order),
    order,
    type: 'MCQ',
    stage: 'INTERACT',
    title,
    prompt,
    choices,
    answer,
    difficulty,
    expectedSeconds: 15,
    required: true,
  }
}

const recognitionActivities = vowels.map((letter, index) =>
  multipleChoice(
    index + 1,
    `Find the vowel ${letter}`,
    `Tap the letter ${letter}.`,
    [letter, ['B', 'D', 'F', 'G', 'K'][index], ['C', 'H', 'L', 'P', 'T'][index]],
    letter,
  ),
)

const matchingActivities = vowels.map((letter, index) =>
  multipleChoice(
    index + 6,
    `Match ${letter} to its small letter`,
    `Which small letter matches ${letter}?`,
    lowercaseVowels,
    letter.toLowerCase(),
  ),
)

const groupActivities = [
  { letter: 'A', choices: ['S', 'A', 'T'] },
  { letter: 'E', choices: ['M', 'R', 'E'] },
  { letter: 'I', choices: ['I', 'P', 'N'] },
  { letter: 'O', choices: ['C', 'O', 'H'] },
  { letter: 'U', choices: ['G', 'U', 'L'] },
] as const

const groupPracticeActivities = groupActivities.map(({ letter, choices }, index) =>
  multipleChoice(
    index + 11,
    `Spot ${letter} in a group`,
    `Tap the vowel in this group: ${choices.join(', ')}.`,
    choices,
    letter,
  ),
)

const speakingActivities: Class1VolumeActivity[] = vowels.map((letter, index) => ({
  id: activityId(index + 16),
  order: index + 16,
  type: 'SPEAK_PROMPT',
  stage: 'SPEAK',
  title: `Say the letter ${letter}`,
  prompt: `Say the vowel letter ${letter} aloud.`,
  phrase: letter,
  acceptedAnswers: [
    letter.toLowerCase(),
    ['ay', 'ee', 'eye', 'oh', 'you'][index],
    `letter ${letter.toLowerCase()}`,
    `the letter ${letter.toLowerCase()}`,
  ],
  difficulty: 'easy',
  expectedSeconds: 10,
  required: true,
}))

const reviewActivities = vowels.map((letter, index) =>
  multipleChoice(
    index + 21,
    `Vowel check: ${letter}`,
    `Choose ${letter} from the mixed letters.`,
    [
      ['R', 'C', 'S', 'M', 'P'][index],
      letter.toLowerCase(),
      ['T', 'G', 'N', 'H', 'L'][index],
      letter,
    ],
    letter,
    'medium',
  ),
)

export const vowelsVolume: Class1VolumeDefinition = {
  id: 'g01-v01',
  contentVersion: 'g01-v01-v1',
  order: 1,
  title: 'Vowels',
  description: 'Meet, recognize, match, and say the five vowel letters: A, E, I, O, U.',
  status: 'published',
  video: {
    src: '/lessons/class-01/volumes/g01-v01/vowels.mp4',
    mimeType: 'video/mp4',
    durationSeconds: 100,
  },
  learningObjectives: [
    'Recognize the uppercase vowel letters A, E, I, O, and U.',
    'Match each uppercase vowel to its lowercase form.',
    'Identify vowels among other letters.',
    'Say the names of the five vowel letters.',
  ],
  activities: [
    ...recognitionActivities,
    ...matchingActivities,
    ...groupPracticeActivities,
    ...speakingActivities,
    ...reviewActivities,
  ],
}
