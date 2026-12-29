export const LEVEL6_LETTERS = ['A', 'E', 'I', 'O', 'U'] as const
export type Level6Letter = (typeof LEVEL6_LETTERS)[number]

export const LEVEL6_NARRATION = {
  'letter-a': 'This is the vowel A.',
  'prompt-a': 'Say the vowel A.',
  'letter-e': 'This is the vowel E.',
  'prompt-e': 'Say the vowel E.',
  'letter-i': 'This is the vowel I.',
  'prompt-i': 'Say the vowel I.',
  'letter-o': 'This is the vowel O.',
  'prompt-o': 'Say the vowel O.',
  'letter-u': 'This is the vowel U.',
  'prompt-u': 'Say the vowel U.',
} as const

export type Level6NarrationId = keyof typeof LEVEL6_NARRATION

const LEVEL6_LETTER_NAMES: Record<Level6Letter, readonly string[]> = {
  A: ['a', 'ay'],
  E: ['e', 'ee'],
  I: ['i', 'eye'],
  O: ['o', 'oh'],
  U: ['u', 'you'],
}

export function gradeLevel6Transcription(
  raw: string,
  letter: Level6Letter,
  uncertain = false,
): 'correct' | 'incorrect' | 'unclear' {
  const normalized = raw
    .slice(0, 240)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  if (!normalized || uncertain) return 'unclear'
  const accepted = new Set(LEVEL6_LETTER_NAMES[letter].flatMap((name) => [
    name,
    `letter ${name}`,
    `the letter ${name}`,
    `vowel ${name}`,
    `the vowel ${name}`,
  ]))
  // Speech recognition can join a short vowel to the preceding label.
  for (const prefix of ['letter', 'the letter', 'vowel', 'the vowel']) {
    accepted.add(prefix + letter.toLowerCase())
  }
  return accepted.has(normalized) ? 'correct' : 'incorrect'
}
