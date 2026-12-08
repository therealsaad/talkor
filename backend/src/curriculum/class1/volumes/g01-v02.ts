import type { Class1VolumeActivity, Class1VolumeDefinition, StructuredChoice } from './types'

const id = (order: number) => `g01-v02-a${String(order).padStart(2, '0')}`
const choice = (id: string, label: string): StructuredChoice => ({ id, label })

const listening: Class1VolumeActivity[] = [
  { id: id(1), order: 1, type: 'LISTENING_CHOICE', stage: 'INTERACT', title: 'Listen and choose', prompt: 'Which word did you hear?', spokenPrompt: 'MY', choices: [choice('we', 'WE'), choice('my', 'MY'), choice('no', 'NO')], answerOptionId: 'my', expectedSeconds: 15, difficulty: 'easy', required: true },
  { id: id(2), order: 2, type: 'LISTENING_CHOICE', stage: 'INTERACT', title: 'Listen and choose', prompt: 'Which word did you hear?', spokenPrompt: 'NO', choices: [choice('so', 'SO'), choice('to', 'TO'), choice('no', 'NO')], answerOptionId: 'no', expectedSeconds: 15, difficulty: 'easy', required: true },
  { id: id(3), order: 3, type: 'LISTENING_CHOICE', stage: 'INTERACT', title: 'Listen and choose', prompt: 'Which word did you hear?', spokenPrompt: 'OF', choices: [choice('of', 'OF'), choice('we', 'WE'), choice('my', 'MY')], answerOptionId: 'of', expectedSeconds: 15, difficulty: 'easy', required: true },
  { id: id(4), order: 4, type: 'LISTENING_CHOICE', stage: 'INTERACT', title: 'Listen and choose', prompt: 'Which word did you hear?', spokenPrompt: 'SO', choices: [choice('no', 'NO'), choice('so', 'SO'), choice('to', 'TO')], answerOptionId: 'so', expectedSeconds: 15, difficulty: 'easy', required: true },
  { id: id(5), order: 5, type: 'LISTENING_CHOICE', stage: 'INTERACT', title: 'Listen and choose', prompt: 'Which word did you hear?', spokenPrompt: 'TO', choices: [choice('so', 'SO'), choice('no', 'NO'), choice('to', 'TO')], answerOptionId: 'to', expectedSeconds: 15, difficulty: 'easy', required: true },
  { id: id(6), order: 6, type: 'LISTENING_CHOICE', stage: 'INTERACT', title: 'Listen and choose', prompt: 'Which word did you hear?', spokenPrompt: 'WE', choices: [choice('my', 'MY'), choice('we', 'WE'), choice('of', 'OF')], answerOptionId: 'we', expectedSeconds: 15, difficulty: 'easy', required: true },
]

const missing: Class1VolumeActivity[] = [
  { id: id(7), order: 7, type: 'MISSING_LETTER', stage: 'INTERACT', title: 'Complete the word', prompt: 'Choose the missing letter.', pattern: 'M_', spokenPrompt: 'MY', choices: [choice('e', 'E'), choice('y', 'Y'), choice('o', 'O')], answerOptionId: 'y', expectedSeconds: 15, difficulty: 'easy', required: true },
  { id: id(8), order: 8, type: 'MISSING_LETTER', stage: 'INTERACT', title: 'Complete the word', prompt: 'Choose the missing letter.', pattern: '_O', spokenPrompt: 'NO', choices: [choice('n', 'N'), choice('w', 'W'), choice('m', 'M')], answerOptionId: 'n', expectedSeconds: 15, difficulty: 'easy', required: true },
  { id: id(9), order: 9, type: 'MISSING_LETTER', stage: 'INTERACT', title: 'Complete the word', prompt: 'Choose the missing letter.', pattern: 'O_', spokenPrompt: 'OF', choices: [choice('y', 'Y'), choice('e', 'E'), choice('f', 'F')], answerOptionId: 'f', expectedSeconds: 15, difficulty: 'easy', required: true },
  { id: id(10), order: 10, type: 'MISSING_LETTER', stage: 'INTERACT', title: 'Complete the word', prompt: 'Choose the missing letter.', pattern: 'S_', spokenPrompt: 'SO', choices: [choice('a', 'A'), choice('e', 'E'), choice('o', 'O')], answerOptionId: 'o', expectedSeconds: 15, difficulty: 'easy', required: true },
  { id: id(11), order: 11, type: 'MISSING_LETTER', stage: 'INTERACT', title: 'Complete the word', prompt: 'Choose the missing letter.', pattern: '_O', spokenPrompt: 'TO', choices: [choice('m', 'M'), choice('t', 'T'), choice('w', 'W')], answerOptionId: 't', expectedSeconds: 15, difficulty: 'easy', required: true },
  { id: id(12), order: 12, type: 'MISSING_LETTER', stage: 'INTERACT', title: 'Complete the word', prompt: 'Choose the missing letter.', pattern: 'W_', spokenPrompt: 'WE', choices: [choice('e', 'E'), choice('o', 'O'), choice('y', 'Y')], answerOptionId: 'e', expectedSeconds: 15, difficulty: 'easy', required: true },
]

const construction: Class1VolumeActivity[] = [
  { id: id(13), order: 13, type: 'LETTER_ORDER', stage: 'INTERACT', title: 'Build MY', prompt: 'Arrange the letters to make a word.', spokenPrompt: 'MY', letters: ['Y', 'M'], answer: 'MY', expectedSeconds: 20, difficulty: 'easy', required: true },
  { id: id(14), order: 14, type: 'LETTER_ORDER', stage: 'INTERACT', title: 'Build OF', prompt: 'Arrange the letters to make a word.', spokenPrompt: 'OF', letters: ['F', 'O'], answer: 'OF', expectedSeconds: 20, difficulty: 'easy', required: true },
  { id: id(15), order: 15, type: 'LETTER_ORDER', stage: 'INTERACT', title: 'Build WE', prompt: 'Arrange the letters to make a word.', spokenPrompt: 'WE', letters: ['E', 'W'], answer: 'WE', expectedSeconds: 20, difficulty: 'easy', required: true },
  { id: id(16), order: 16, type: 'MULTIPLE_SELECT', stage: 'INTERACT', title: 'Find words ending in O', prompt: 'Select all three words ending in O.', choices: [choice('my', 'MY'), choice('no', 'NO'), choice('of', 'OF'), choice('so', 'SO'), choice('to', 'TO'), choice('we', 'WE')], answerOptionIds: ['no', 'so', 'to'], expectedSeconds: 20, difficulty: 'medium', required: true },
  { id: id(17), order: 17, type: 'MATCHING', stage: 'INTERACT', title: 'Match the words', prompt: 'Match each uppercase word to its lowercase partner.', pairs: [
    { id: 'my', left: 'MY', right: 'my' }, { id: 'no', left: 'NO', right: 'no' }, { id: 'we', left: 'WE', right: 'we' },
  ], expectedSeconds: 30, difficulty: 'medium', required: true },
]

const sentences: Class1VolumeActivity[] = [
  { id: id(18), order: 18, type: 'SENTENCE_COMPLETION', stage: 'INTERACT', title: 'Complete the sentence', prompt: 'Choose the word that completes the sentence.', spokenPrompt: 'This is my bag.', sentenceParts: ['This is ', ' bag.'], choices: [choice('my', 'my'), choice('of', 'of'), choice('we', 'we')], answerOptionId: 'my', expectedSeconds: 15, difficulty: 'easy', required: true },
  { id: id(19), order: 19, type: 'SENTENCE_COMPLETION', stage: 'INTERACT', title: 'Complete the sentence', prompt: 'Choose the word that completes the sentence.', spokenPrompt: 'We are friends.', sentenceParts: ['', ' are friends.'], choices: [choice('my', 'my'), choice('to', 'to'), choice('we', 'we')], answerOptionId: 'we', expectedSeconds: 15, difficulty: 'easy', required: true },
  { id: id(20), order: 20, type: 'SENTENCE_COMPLETION', stage: 'INTERACT', title: 'Complete the sentence', prompt: 'Choose the word that completes the sentence.', spokenPrompt: 'I go to school.', sentenceParts: ['I go ', ' school.'], choices: [choice('of', 'of'), choice('to', 'to'), choice('my', 'my')], answerOptionId: 'to', expectedSeconds: 15, difficulty: 'easy', required: true },
  { id: id(21), order: 21, type: 'SENTENCE_COMPLETION', stage: 'INTERACT', title: 'Complete the sentence', prompt: 'Choose the word that completes the sentence.', spokenPrompt: 'A cup of milk.', sentenceParts: ['A cup ', ' milk.'], choices: [choice('we', 'we'), choice('my', 'my'), choice('of', 'of')], answerOptionId: 'of', expectedSeconds: 15, difficulty: 'easy', required: true },
  { id: id(22), order: 22, type: 'SENTENCE_COMPLETION', stage: 'INTERACT', title: 'Complete the sentence', prompt: 'Choose the word that completes the sentence.', spokenPrompt: 'I am so happy.', sentenceParts: ['I am ', ' happy!'], choices: [choice('so', 'so'), choice('of', 'of'), choice('no', 'no')], answerOptionId: 'so', expectedSeconds: 15, difficulty: 'easy', required: true },
]

const speaking: Class1VolumeActivity[] = [
  { id: id(23), order: 23, type: 'SEQUENTIAL_SPEAK', stage: 'SPEAK', title: 'Read MY and NO', prompt: 'Read one word at a time.', spokenPrompt: 'MY, then NO', phrases: ['MY', 'NO'], acceptedAnswers: [['my', 'the word my'], ['no', 'the word no']], expectedSeconds: 30, difficulty: 'easy', required: true },
  { id: id(24), order: 24, type: 'SEQUENTIAL_SPEAK', stage: 'SPEAK', title: 'Read OF and SO', prompt: 'Read one word at a time.', spokenPrompt: 'OF, then SO', phrases: ['OF', 'SO'], acceptedAnswers: [['of', 'the word of'], ['so', 'the word so']], expectedSeconds: 30, difficulty: 'easy', required: true },
  { id: id(25), order: 25, type: 'SEQUENTIAL_SPEAK', stage: 'SPEAK', title: 'Read TO and WE', prompt: 'Read one word at a time.', spokenPrompt: 'TO, then WE', phrases: ['TO', 'WE'], acceptedAnswers: [['to', 'the word to'], ['we', 'the word we']], expectedSeconds: 30, difficulty: 'easy', required: true },
]

export const twoLetterWordsVolume: Class1VolumeDefinition = {
  id: 'g01-v02',
  contentVersion: 'g01-v02-v2',
  order: 2,
  title: 'Two-Letter Words',
  description: 'Listen, complete, build, match, read and say MY, NO, OF, SO, TO, and WE.',
  status: 'published',
  prerequisiteVolumeId: 'g01-v01',
  video: { src: '/lessons/class-01/volumes/g01-v02/two-letter-words.mp4', mimeType: 'video/mp4', durationSeconds: 90 },
  learningObjectives: [
    'Recognize MY, NO, OF, SO, TO, and WE.',
    'Complete words with the correct letter.',
    'Arrange letters, select multiple words, and match word pairs.',
    'Use the six words in short sentences.',
    'Read and say each word with Miss Julie.',
  ],
  activities: [...listening, ...missing, ...construction, ...sentences, ...speaking],
}
