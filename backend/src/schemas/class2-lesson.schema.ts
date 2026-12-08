import { z } from 'zod'

const shortText = (max = 240) => z.string().trim().min(1).max(max)
const mediaRef = z.string().regex(/^(?:\/lessons\/class-02\/level-01\/|\/miss-julie-animations\/|\/miss-julie\/)[a-zA-Z0-9/_-]+\.(?:webp|png|svg|webm|mp3|wav)$/)

export const class2LessonSourceSchema = z.object({
  status: z.enum(['unverified', 'verified', 'synthetic-test']),
  book: shortText(160).nullable(), edition: shortText(40).nullable(), chapter: shortText(80).nullable(),
  pageStart: z.number().int().positive().nullable(), pageEnd: z.number().int().positive().nullable(),
  reviewedByRole: z.enum(['teacher', 'curriculum-board']).nullable(), reviewedAt: z.string().datetime().nullable(),
}).strict().refine(source => source.status !== 'verified' ||
  Boolean(source.book && source.edition && source.chapter && source.reviewedByRole && source.reviewedAt))

const sceneSchema = z.object({
  key: shortText(48), title: shortText(100), instructions: shortText(1000),
  visual: mediaRef.optional(), animation: mediaRef.optional(),
  vocabulary: z.array(shortText(40)).max(24).default([]),
}).strict()

const activitySchema = z.object({
  key: z.string().regex(/^class2-l01-v1-[a-z0-9-]{1,56}$/),
  objectiveIndexes: z.array(z.number().int().min(0).max(11)).min(1).max(7),
  sceneKey: shortText(48),
  teachingBeatId: shortText(48),
  type: z.enum(['LISTENING', 'SPEAKING', 'COMPREHENSION']),
  teachingIntroduction: shortText(240).optional(),
  listeningInput: shortText(240).optional(),
  prompt: shortText(600), expectedAnswers: z.array(shortText(240)).min(1).max(12),
  followUpQuestion: shortText(240).optional(),
  acceptableVariations: z.array(shortText(240)).max(20).default([]),
  multilingualHints: z.object({ en: shortText(240).nullable(), hi: shortText(240).nullable(), mr: shortText(240).nullable() }).strict(),
  progressiveCorrection: z.array(shortText(240)).min(1).max(4),
  evidence: z.array(z.enum(['LISTENED_TO_PROMPT', 'TRANSCRIPT_MATCH', 'INDEPENDENT_ENGLISH_RESPONSE', 'SUPPORTED_RESPONSE'])).min(1).max(4),
  audio: mediaRef.optional(),
}).strict()

export const class2LessonContractSchema = z.object({
  version: z.literal(1), grade: z.literal(2), lessonKey: z.literal('g02-l01'),
  reviewStatus: z.enum(['draft', 'approved', 'synthetic-test']), source: class2LessonSourceSchema,
  chapterIntroduction: shortText(600),
  objectives: z.array(shortText(240)).max(12),
  scenes: z.array(sceneSchema).max(24),
  activities: z.array(activitySchema).max(60),
  homework: z.array(shortText(400)).max(12).default([]),
  audioReferences: z.array(mediaRef).max(80).default([]),
  animationReferences: z.array(mediaRef).max(80).default([]),
}).strict().refine(contract => contract.reviewStatus !== 'approved' || contract.source.status === 'verified')
  .refine(contract => contract.reviewStatus !== 'synthetic-test' || contract.source.status === 'synthetic-test')
  .refine(contract => contract.reviewStatus !== 'approved' || (contract.objectives.length > 0 && contract.scenes.length > 0 && contract.activities.length > 0))
  .refine(contract => contract.reviewStatus !== 'approved' || contract.homework.length > 0)
  .refine(contract => new Set(contract.scenes.map(scene => scene.key)).size === contract.scenes.length)
  .refine(contract => new Set(contract.activities.map(activity => activity.key)).size === contract.activities.length)
  .refine(contract => contract.activities.every(activity => activity.type !== 'LISTENING' || Boolean(activity.listeningInput)))
  .refine(contract => contract.activities.every(activity =>
    !/(?:-vocab-|-sentence-frame-|-guided-speaking-)/.test(activity.key) || Boolean(activity.teachingIntroduction),
  ))
  .refine(contract => contract.activities.every(activity =>
    activity.objectiveIndexes.every(index => index < contract.objectives.length) &&
    contract.scenes.some(scene => scene.key === activity.sceneKey),
  ))

export type Class2LessonContract = z.infer<typeof class2LessonContractSchema>

/** Database activity metadata is trusted only after shape + source/review checks. */
export function parseApprovedClass2LessonContract(value: unknown): Class2LessonContract | undefined {
  const result = class2LessonContractSchema.safeParse(value)
  if (!result.success || result.data.reviewStatus !== 'approved' || result.data.source.status !== 'verified') return undefined
  return result.data
}

/** Synthetic contracts are intentionally not approval. A separate backend dev+local-DB gate must authorize them. */
export function parseSyntheticClass2LessonContract(value: unknown): Class2LessonContract | undefined {
  const result = class2LessonContractSchema.safeParse(value)
  if (!result.success || result.data.reviewStatus !== 'synthetic-test' || result.data.source.status !== 'synthetic-test') return undefined
  return result.data
}

export function class2ActivityKeyAllowed(contract: Class2LessonContract, activityKey: string): boolean {
  return contract.activities.some(activity => activity.key === activityKey)
}
