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

export type Class1VolumeActivity =
  | (Class1VolumeActivityBase & {
      type: 'MCQ'
      stage: 'INTERACT'
      choices: readonly string[]
      answer: string
      acceptedAnswers?: never
      phrase?: never
    })
  | (Class1VolumeActivityBase & {
      type: 'SPEAK_PROMPT'
      stage: 'SPEAK'
      phrase: string
      acceptedAnswers: readonly string[]
      choices?: never
      answer?: never
    })

export interface Class1VolumeDefinition {
  id: `g01-v${string}`
  order: number
  title: string
  description: string
  status: 'published' | 'draft'
  prerequisiteVolumeId?: string
  video: {
    src: string
    mimeType: 'video/mp4'
  }
  learningObjectives: readonly string[]
  activities: readonly Class1VolumeActivity[]
}

export interface Class1VolumeStudentActivity {
  id: string
  order: number
  type: 'MCQ' | 'SPEAK_PROMPT'
  title: string
  prompt: string
  choices?: string[]
  phrase?: string
  required: boolean
}
