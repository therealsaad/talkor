import type { Class2LessonContract } from '../schemas/class2-lesson.schema'

/** Server-owned projection: no identity, raw history, scores or answer keys. */
export interface Class2GroundedContext {
  version: 1
  grade: 2
  lessonKey: 'g02-l01'
  activityKey: string
  reviewStatus: Class2LessonContract['reviewStatus']
  sourceStatus: Class2LessonContract['source']['status']
  sourceChapter: string | null
  objectives: string[]
  introduction: string | null
  listeningInput: string | null
  question: string
  hints: { en: string | null; hi: string | null; mr: string | null }
  learner: { attempts: number; supported: number; independent: number }
  strategy: 'EXPLAIN' | 'GUIDE' | 'RETEACH'
}

const boundedCount = (n: number) => Number.isFinite(n) ? Math.min(100, Math.max(0, Math.floor(n))) : 0

/** Called only after CurriculumAccessService + the Class 2 review/draft gate. */
export function buildClass2GroundedContext(input: {
  contract: Class2LessonContract
  activityKey: string
  attempts: number
  supported: number
  independent: number
}): Class2GroundedContext | undefined {
  const { contract } = input
  const activity = contract.activities.find(item => item.key === input.activityKey)
  if (!activity || activity.evidence.includes('INDEPENDENT_ENGLISH_RESPONSE')) return undefined
  const objectives = activity.objectiveIndexes.map(index => contract.objectives[index]).filter(Boolean)
  if (objectives.length !== activity.objectiveIndexes.length || !objectives.length) return undefined
  return {
    version: 1, grade: 2, lessonKey: 'g02-l01', activityKey: activity.key,
    reviewStatus: contract.reviewStatus, sourceStatus: contract.source.status,
    sourceChapter: contract.source.chapter,
    objectives, introduction: activity.teachingIntroduction || null,
    listeningInput: activity.listeningInput || null, question: activity.prompt,
    hints: activity.multilingualHints,
    learner: { attempts: boundedCount(input.attempts), supported: boundedCount(input.supported),
      independent: boundedCount(input.independent) },
    strategy: input.attempts >= 2 ? 'RETEACH' : input.attempts >= 1 ? 'GUIDE' : 'EXPLAIN',
  }
}
