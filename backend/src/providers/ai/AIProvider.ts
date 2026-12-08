import { AIStructuredResponse } from '../../types'
import type { LessonTeachingContext } from '../../services/lesson-teaching-context'
import type { Class2GroundedContext } from '../../services/class2-grounded-context'
import type { LearningRecall } from '../../services/learning-recall'
import type { SharedGroundedContext } from '../../services/shared-grounded-context'

export interface MissJulieContext {
  studentName: string
  grade: number
  /** Canonical lesson registry ID; present only when resolved from an authorized lesson. */
  levelId?: string
  avatarType?: 'BOY' | 'GIRL'
  levelTitle: string
  lessonTitle: string
  activityTitle?: string
  /** Server-resolved immutable scene key from authorized Mongo activity metadata. */
  sceneKey?: string
  activityTarget?: string
  recentMistakes: string[]
  memoryFacts: string[]
  learningEvidence?: string[]
  /** Optional advisory history, never an assessment decision. */
  learningRecall?: LearningRecall
  promptContext: string
  studentMessage: string
  /** Optional explicit support language; never used to grade the learner. */
  preferredExplanationLanguage?: 'English' | 'Hindi' | 'Marathi' | 'en' | 'hi' | 'mr'
  unitNumber?: number
  stage?: string
  allowedVocabulary?: string[]
  learningObjectives?: string[]
  conversationHistory?: string[]
  requiredConcepts?: string[]
  achievedConcepts?: string[]
  remainingConcepts?: string[]
  hintLevel?: number
  waitingForRetry?: boolean
  retryTargetSkill?: string
  recentJulieOpeners?: string[]
  digitalType?: string
  julieProfile?: Record<string, string>
  /** Bounded projection of authorized curriculum + current-activity support. */
  teachingContext?: LessonTeachingContext
  class2Context?: Class2GroundedContext
  sharedContext?: SharedGroundedContext
}

export function unitTeachingGuidance(
  context: Pick<MissJulieContext, 'grade' | 'unitNumber'>,
): string | undefined {
  if (context.grade !== 4) return undefined

  if (context.unitNumber === 1) {
    return 'Unit 1 — My Favourite Things: practise the learner talking about their own favourites, giving simple reasons, asking follow-up questions, and responding kindly when preferences differ. Do not switch this lesson into collecting a partner profile, making a poster, or presenting a partner.'
  }

  if (context.unitNumber === 2) {
    return 'Unit 2 — All About My Partner: focus on interviewing a partner for their name, age, favourite food, after-school activity, hobby, and best friend; checking notes with a follow-up question; organising only verified facts into full-sentence poster lines; and presenting those facts clearly using he/she. Never invent a real partner’s details. In a role-play, use only the supplied partner profile.'
  }

  return undefined
}

export interface AIProvider {
  name: string
  generate(context: MissJulieContext): Promise<AIStructuredResponse>
}
