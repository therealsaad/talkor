import { LEVEL3_LETTERS, LEVEL3_WORDS, LEVEL3_NARRATION, gradeLevel3Transcription, type Level3Letter } from './level3-content'
import { LEVEL4_LETTERS, LEVEL4_WORDS, LEVEL4_NARRATION, gradeLevel4Transcription, type Level4Letter } from './level4-content'
import { LEVEL5_LETTERS, LEVEL5_NARRATION, gradeLevel5Transcription, type Level5Letter } from './level5-content'
import { LEVEL6_LETTERS, LEVEL6_NARRATION, gradeLevel6Transcription, type Level6Letter } from './level6-content'

/**
 * The only KG continuation lessons offered to opted-in student pilots.
 * Level 6 remains individually gated by Level 5 completion and principal
 * approval. There is NEVER a fallback lesson that grants progress to a placeholder.
 */
export const KG_LEVEL7_STUDENT_ENABLED = process.env.KG_LEVEL7_STUDENT_ENABLED !== 'false'
export const KG_CONTINUATION_LEVELS = (KG_LEVEL7_STUDENT_ENABLED ? [3, 4, 5, 6, 7] : [3, 4, 5, 6]) as readonly (3 | 4 | 5 | 6 | 7)[]
export type KGContinuationLevel = (typeof KG_CONTINUATION_LEVELS)[number]
export function isKGContinuationLevel(value: number): value is KGContinuationLevel {
  return KG_CONTINUATION_LEVELS.some((level) => level === value)
}

const words5 = { W: 'wolf', X: 'xylophone', Y: 'yak', Z: 'zebra' } as const
export const LEVEL7_WORDS = ['MY', 'NO', 'OF', 'SO', 'TO', 'WE'] as const
export type Level7Word = (typeof LEVEL7_WORDS)[number]

export const LEVEL7_STAGE_NARRATION = Object.fromEntries(
  LEVEL7_WORDS.flatMap((word) => {
    const first = word.slice(0, 1)
    const second = word.slice(1, 2)
    const key = word.toLowerCase()
    return [
      [`kg07-stage-first-${key}`, `The first letter in ${word} is ${first}. Listen: ${first}. Now you say ${first}.`],
      [`kg07-stage-second-${key}`, `The second letter in ${word} is ${second}. Listen: ${second}. Now you say ${second}.`],
    ]
  }),
) as Record<string, string>

const LEVEL7_NARRATION: Record<string, string> = {
  'kg07-greeting': 'Hello children! Welcome to the Two-Letter Words garden. I am Miss Julie. Let’s learn together!',
  'kg07-stage-first': 'Let us learn the first letter. Listen carefully and say the letter.',
  'kg07-stage-second': 'Now learn the second letter. Listen carefully and say the letter.',
  ...LEVEL7_STAGE_NARRATION,
  'kg07-correct': 'Excellent! Very well done!',
  'kg07-retry': "That's okay! Let's try again.",
  'kg07-teach-my': 'Hello children! Today we are learning a new word. This word is MY.',
  'kg07-explain-my': 'M and Y join to make MY. MY tells us that something belongs to me. This is MY book!',
  'kg07-prompt-my': 'Very good! Now you tell me. Can you say MY?',
  'kg07-teach-no': 'Hello children! Today we are learning a new word. This word is NO.',
  'kg07-explain-no': 'N and O join to make NO. NO is a word we use when we do not want something.',
  'kg07-prompt-no': 'Very good! Now you tell me. Can you say NO?',
  'kg07-teach-of': 'Hello children! Today we are learning a new word. This word is OF.',
  'kg07-explain-of': 'O and F join to make OF. OF joins words to tell us about something.',
  'kg07-prompt-of': 'Very good! Now you tell me. Can you say OF?',
  'kg07-teach-so': 'Hello children! Today we are learning a new word. This word is SO.',
  'kg07-explain-so': 'S and O join to make SO. SO can tell us how someone feels.',
  'kg07-prompt-so': 'Very good! Now you tell me. Can you say SO?',
  'kg07-teach-to': 'Hello children! Today we are learning a new word. This word is TO.',
  'kg07-explain-to': 'T and O join to make TO. TO can show where someone is going.',
  'kg07-prompt-to': 'Very good! Now you tell me. Can you say TO?',
  'kg07-teach-we': 'Hello children! Today we are learning a new word. This word is WE.',
  'kg07-explain-we': 'W and E join to make WE. WE means you and I together.',
  'kg07-prompt-we': 'Very good! Now you tell me. Can you say WE?',
}

const LEVEL7_SCRIPT_TO_ROMAN: Record<string, string> = {
  एम: 'em',
  वाय: 'why',
  वाई: 'why',
  एन: 'en',
  ओ: 'oh',
  एफ: 'ef',
  एफ़: 'ef',
  एस: 'es',
  टी: 'tee',
  डब्ल्यू: 'double u',
  डब्लु: 'double u',
  ई: 'ee',
  माई: 'mai',
  माय: 'mai',
  नो: 'no',
  ऑफ: 'of',
  ऑफ़: 'of',
  ओफ: 'of',
  सो: 'so',
  टू: 'to',
  तो: 'to',
  तू: 'too',
  वी: 'vee',
}

function normalizeLevel7Transcript(raw: string): string {
  return String(raw || '').slice(0, 240)
    .replace(/\p{L}[\p{L}\p{M}]*/gu, (token) => LEVEL7_SCRIPT_TO_ROMAN[token] || token)
    .normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}0-9\s]/gu, ' ')
    .replace(/\s+/g, ' ').trim()
}

export function gradeLevel7Transcription(raw: string, expected: string, uncertain: boolean) {
  const spoken = normalizeLevel7Transcript(raw)
  const target = normalizeLevel7Transcript(expected)
  const aliases: Record<string, readonly string[]> = {
    m: ['m', 'em'],
    y: ['y', 'why', 'wai'],
    n: ['n', 'en'],
    o: ['o', 'oh'],
    f: ['f', 'ef'],
    s: ['s', 'es'],
    t: ['t', 'tee', 'te'],
    w: ['w', 'double u', 'double you'],
    e: ['e', 'ee'],
    my: ['my', 'mai', 'may', 'mi'],
    no: ['no', 'know', 'nah'],
    of: ['of', 'off', 'ov'],
    so: ['so', 'sow', 'sew'],
    to: ['to', 'two', 'too', 'tuh'],
    we: ['we', 'wee', 'wi', 'vee'],
  }
  if (!spoken) return 'unclear' as const
  if (uncertain) return 'unclear' as const
  if (aliases[target]?.includes(spoken)) return 'correct' as const
  return 'incorrect' as const
}

export function gradeLevel7StageTranscription(raw: string, expectedWord: string, stage: 'first-letter' | 'second-letter' | 'whole-word', uncertain: boolean) {
  const target = stage === 'first-letter'
    ? expectedWord.slice(0, 1)
    : stage === 'second-letter'
      ? expectedWord.slice(1, 2)
      : expectedWord
  return gradeLevel7Transcription(raw, target, uncertain)
}

export type Level7Locale = 'en-IN' | 'hi-IN' | 'mr-IN'

const LEVEL7_LETTER_NAMES: Record<string, string> = {
  M: 'एम', Y: 'वाई', N: 'एन', O: 'ओ', F: 'एफ', S: 'एस', T: 'टी', W: 'डब्ल्यू', E: 'ई',
}

function localizedLevel7Narration(id: string, language: Exclude<Level7Locale, 'en-IN'>): string | null {
  if (id === 'kg07-greeting') {
    return language === 'hi-IN'
      ? 'नमस्ते बच्चों! दो अक्षर वाले अंग्रेज़ी शब्द सीखने के लिए तैयार हो? मैं मिस जूली हूँ। चलो साथ सीखें!'
      : 'नमस्कार मुलांनो! दोन अक्षरी इंग्रजी शब्द शिकायला तयार आहात का? मी मिस जुली आहे. चला एकत्र शिकूया!'
  }
  if (id === 'kg07-correct') return language === 'hi-IN' ? 'शाबाश! बहुत बढ़िया!' : 'शाब्बास! खूप छान!'
  if (id === 'kg07-retry') {
    return language === 'hi-IN'
      ? 'कोई बात नहीं! ध्यान से सुनो और फिर से कोशिश करो।'
      : 'काही हरकत नाही! लक्ष देऊन ऐका आणि पुन्हा प्रयत्न करा.'
  }

  const stage = /^kg07-stage-(first|second)-([a-z]+)$/.exec(id)
  if (stage) {
    const word = LEVEL7_WORDS.find((candidate) => candidate.toLowerCase() === stage[2])
    if (!word) return null
    const letter = stage[1] === 'first' ? word[0] : word[1]
    const name = LEVEL7_LETTER_NAMES[letter]
    const isHindi = language === 'hi-IN'
    const ordinal = isHindi
      ? stage[1] === 'first' ? 'पहला' : 'दूसरा'
      : stage[1] === 'first' ? 'पहिले' : 'दुसरे'
    return isHindi
      ? `${ordinal} अक्षर ${name} है। ध्यान से सुनो, फिर बोलो। Say ${letter}.`
      : `${ordinal} अक्षर ${name} आहे. लक्ष देऊन ऐका, मग बोला. Say ${letter}.`
  }

  const wordScript = /^kg07-(teach|explain|prompt)-([a-z]+)$/.exec(id)
  if (!wordScript) return null
  const word = LEVEL7_WORDS.find((candidate) => candidate.toLowerCase() === wordScript[2])
  if (!word) return null
  const firstName = LEVEL7_LETTER_NAMES[word[0]]
  const secondName = LEVEL7_LETTER_NAMES[word[1]]
  if (wordScript[1] === 'teach') {
    return language === 'hi-IN'
      ? `आज हम दो अक्षर वाला अंग्रेज़ी शब्द सीखेंगे। इसका पहला अक्षर ${firstName} है और दूसरा अक्षर ${secondName} है।`
      : `आज आपण दोन अक्षरी इंग्रजी शब्द शिकणार आहोत. पहिले अक्षर ${firstName} आणि दुसरे अक्षर ${secondName} आहे.`
  }
  if (wordScript[1] === 'explain') {
    return language === 'hi-IN'
      ? `${firstName} और ${secondName} को साथ बोलने से ${word} बनता है। सुनो: ${word}.`
      : `${firstName} आणि ${secondName} एकत्र म्हटल्यावर ${word} बनतो. ऐका: ${word}.`
  }
  return language === 'hi-IN'
    ? 'बहुत अच्छा! अब दोनों अक्षर जोड़कर पूरा शब्द बोलो। Say ' + word + '.'
    : 'खूप छान! आता दोन्ही अक्षरे जोडून पूर्ण शब्द बोला. Say ' + word + '.'
}

export function continuationLesson(level: KGContinuationLevel) {
  if (level === 7) return { level, title: 'Two-Letter Words', letters: LEVEL7_WORDS,
    words: Object.fromEntries(LEVEL7_WORDS.map((word) => [word, word])) as Record<Level7Word, Level7Word>,
    narration: LEVEL7_NARRATION,
    grade: (raw: string, word: string, uncertain: boolean) => gradeLevel7Transcription(raw, word, uncertain) }
  if (level === 3) return { level, title: 'Letters K to P', letters: LEVEL3_LETTERS,
    words: LEVEL3_WORDS, narration: LEVEL3_NARRATION as Readonly<Record<string, string>>,
    grade: (raw: string, letter: string, uncertain: boolean) =>
      gradeLevel3Transcription(raw, letter as Level3Letter, uncertain) }
  if (level === 4) return { level, title: 'Letters Q to V', letters: LEVEL4_LETTERS,
    words: LEVEL4_WORDS, narration: LEVEL4_NARRATION as Readonly<Record<string, string>>,
    grade: (raw: string, letter: string, uncertain: boolean) =>
      gradeLevel4Transcription(raw, letter as Level4Letter, uncertain) }
  if (level === 5) return { level, title: 'Letters W to Z', letters: LEVEL5_LETTERS,
    words: words5, narration: LEVEL5_NARRATION as Readonly<Record<string, string>>,
    grade: (raw: string, letter: string, uncertain: boolean) =>
      gradeLevel5Transcription(raw, letter as Level5Letter, uncertain) }
  return { level, title: 'Vowels A, E, I, O and U', letters: LEVEL6_LETTERS,
    words: {} as Record<Level6Letter, string>, narration: LEVEL6_NARRATION as Readonly<Record<string, string>>,
    grade: (raw: string, letter: string, uncertain: boolean) =>
      gradeLevel6Transcription(raw, letter as Level6Letter, uncertain) }
}

export function getKGContinuationNarration(level: KGContinuationLevel, id: string, language: Level7Locale = 'en-IN'): string | null {
  if (level === 7 && language !== 'en-IN') return localizedLevel7Narration(id, language)
  const lesson = continuationLesson(level)
  if (!Object.prototype.hasOwnProperty.call(lesson.narration, id)) return null
  // Level 5's staff preview pictures use wolf/yak rather than whale/yo-yo.
  // Keep the pilot's spoken word aligned with the displayed picture.
  if (level === 5 && id === 'word-w') return 'Wolf.'
  if (level === 5 && id === 'word-y') return 'Yak.'
  return lesson.narration[id] || null
}
