export interface Class1VolumeActivityBase {
  id: string
  order: number
  title: string
  prompt: string
  instruction?: string
  expectedSeconds: number
  required?: boolean
  difficulty: 'easy' | 'medium' | 'hard'
}

export type StructuredChoice = { id: string; label: string }
export type StructuredPair = { id: string; left: string; right: string }

export type Class1VolumeActivity =
  | (Class1VolumeActivityBase & {
      type: 'MCQ'
      stage: 'INTERACT'
      choices: readonly string[]
      answer: string
      spokenPrompt?: string
      acceptedAnswers?: never
      phrase?: never
    })
  | (Class1VolumeActivityBase & {
      type: 'LISTENING_CHOICE'
      stage: 'INTERACT'
      spokenPrompt: string
      choices: readonly StructuredChoice[]
      answerOptionId: string
    })
  | (Class1VolumeActivityBase & {
      type: 'MISSING_LETTER'
      stage: 'INTERACT'
      pattern: string
      spokenPrompt: string
      choices: readonly StructuredChoice[]
      answerOptionId: string
    })
  | (Class1VolumeActivityBase & {
      type: 'LETTER_ORDER'
      stage: 'INTERACT'
      spokenPrompt: string
      letters: readonly string[]
      answer: string
    })
  | (Class1VolumeActivityBase & {
      type: 'MULTIPLE_SELECT'
      stage: 'INTERACT'
      choices: readonly StructuredChoice[]
      answerOptionIds: readonly string[]
    })
  | (Class1VolumeActivityBase & {
      type: 'MATCHING'
      stage: 'INTERACT'
      pairs: readonly StructuredPair[]
    })
  | (Class1VolumeActivityBase & {
      type: 'SENTENCE_COMPLETION'
      stage: 'INTERACT'
      sentenceParts: readonly [string, string]
      spokenPrompt: string
      choices: readonly StructuredChoice[]
      answerOptionId: string
    })
  | (Class1VolumeActivityBase & {
      type: 'SPEAK_PROMPT'
      stage: 'SPEAK'
      phrase: string
      acceptedAnswers: readonly string[]
      spokenPrompt?: never
      choices?: never
      answer?: never
      steps?: never
    })
  | (Class1VolumeActivityBase & {
      type: 'SEQUENTIAL_SPEAK'
      stage: 'SPEAK'
      phrases: readonly string[]
      acceptedAnswers: readonly string[][]
      spokenPrompt: string
      acceptedAnswersByStep?: never
      answer?: never
      choices?: never
    })

export interface Class1VolumeDefinition {
  id: `g01-v${string}`
  contentVersion?: string
  order: number
  title: string
  description: string
  status: 'published' | 'draft'
  prerequisiteVolumeId?: string
  video: {
    src: string
    mimeType: 'video/mp4'
    durationSeconds?: number
  }
  learningObjectives: readonly string[]
  activities: readonly Class1VolumeActivity[]
}

export interface Class1VolumeStudentActivity {
  id: string
  order: number
  type: 'MCQ' | 'LISTENING_CHOICE' | 'MISSING_LETTER' | 'LETTER_ORDER' | 'MULTIPLE_SELECT' | 'MATCHING' | 'SENTENCE_COMPLETION' | 'SPEAK_PROMPT' | 'SEQUENTIAL_SPEAK'
  title: string
  prompt: string
  instruction?: string
  choices?: Array<string | { id: string; label: string }>
  phrase?: string
  spokenPrompt?: string
  pattern?: string
  letters?: string[]
  sentenceParts?: readonly [string, string]
  pairs?: Array<{ id: string; left: string; right: string }>
  matchingLefts?: string[]
  matchingRights?: string[]
  phrases?: string[]
  required: boolean
}
