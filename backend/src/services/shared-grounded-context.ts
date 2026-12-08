import { z } from 'zod'
import type { LearningRecall } from './learning-recall'

const short = z.string().trim().min(1).max(240)
const sourceIdentity = z.object({
  book: z.string().min(1).max(160), edition: z.string().min(1).max(80),
  chapter: z.string().min(1).max(80), printedPageStart: z.number().int().min(1).max(500),
  printedPageEnd: z.number().int().min(1).max(500),
}).strict().refine(s => s.printedPageStart <= s.printedPageEnd)
const reviewed = z.object({
  version: z.literal(1), grade: z.number().int().min(0).max(10),
  lessonKey: z.string().regex(/^g(?:0[0-9]|10)-l(?:0[1-9]|10)$/),
  activityKey: z.string().regex(/^[a-zA-Z0-9_-]{1,96}$/), revision: short,
  reviewStatus: z.literal('approved'), supportOnly: z.literal(true),
  sourceStatus: z.enum(['original', 'verified']), sourceIdentity: sourceIdentity.nullable(),
  objectives: z.array(short).min(1).max(7), introduction: short.nullable(),
  listeningInput: short.nullable(), question: z.string().trim().min(1).max(600),
  hints: z.object({ en: short.nullable(), hi: short.nullable(), mr: short.nullable() }).strict(),
}).strict().refine(p => (p.sourceStatus === 'verified') === Boolean(p.sourceIdentity))

export type SharedGroundedContext = z.infer<typeof reviewed> & {
  learner: { attempts: number; supported: number; independent: number }
  learningRecall?: LearningRecall
  strategy: 'EXPLAIN' | 'GUIDE' | 'RETEACH'
}

/** Inputs come from CurriculumAccessService, never from the HTTP body. */
export function projectSharedGroundedContext(input: {
  grade: number; levelNumber: number; classMatches: boolean
  levelStatus: string; availability: string; lessonStatus: string; activityStatus: string
  activityKey?: string; revision?: string; aiEnabled: boolean
  activityType: string; stage?: string; conversationMode?: unknown
  teacherQuestion?: string; metadata: unknown; learningRecall?: LearningRecall
}): SharedGroundedContext | undefined {
  if (!input.classMatches || !Number.isInteger(input.grade) || input.grade < 0 || input.grade > 10 ||
    !Number.isInteger(input.levelNumber) || input.levelNumber < 1 || input.levelNumber > 10 ||
    input.levelStatus !== 'active' || input.availability !== 'PUBLISHED' ||
    input.lessonStatus !== 'active' || input.activityStatus !== 'active' || !input.aiEnabled ||
    input.conversationMode !== 'OPEN' || !['CONVERSATION', 'OPEN_CONVERSATION', 'FOLLOW_UP_CONVERSATION'].includes(input.activityType) ||
    ['FINAL_CHALLENGE', 'FINAL_TALK', 'REWARD', 'PRESENT'].includes(input.stage || '')) return undefined
  const key = `g${String(input.grade).padStart(2, '0')}-l${String(input.levelNumber).padStart(2, '0')}`
  const parsed = reviewed.safeParse(input.metadata)
  if (!parsed.success) return undefined
  const p = parsed.data
  if (p.grade !== input.grade || p.lessonKey !== key || p.activityKey !== input.activityKey ||
      p.revision !== input.revision || p.question !== input.teacherQuestion?.trim()) return undefined
  const recall = input.learningRecall?.scope === 'ACTIVITY' ? input.learningRecall : undefined
  const result: SharedGroundedContext = {
    ...p, learner: { attempts: recall?.attempts || 0, supported: recall?.supportedObservations || 0,
      independent: recall?.independentObservations || 0 },
    ...(recall ? { learningRecall: recall } : {}),
    strategy: recall?.advice === 'MODEL_AGAIN' ? 'RETEACH' : recall?.advice === 'GUIDED_PRACTICE' ? 'GUIDE' : 'EXPLAIN',
  }
  return JSON.stringify(result).length <= 4500 ? result : undefined
}
