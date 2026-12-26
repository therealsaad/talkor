import { z } from 'zod'

export const GRADE3_FAMILY_HOME_EXPERIENCE_ID = 'g03-l02'

export const GRADE3_FAMILY_HOME_ACTIVITY_KEYS = {
  learn: 'g03-l02-learn-family-home-words',
  use: 'g03-l02-use-family-home-sentences',
  perform: 'g03-l02-perform-family-home-roleplay',
  review: 'g03-l02-review-family-home',
  unitCheck: 'g03-l02-unit-check',
} as const

export const GRADE3_FAMILY_HOME_SKILLS = {
  vocabulary: [
    'family_home.word.family',
    'family_home.word.mother',
    'family_home.word.father',
    'family_home.word.sister',
    'family_home.word.brother',
    'family_home.word.grandmother',
    'family_home.word.grandfather',
    'family_home.word.cousin',
    'family_home.word.home',
    'family_home.word.room',
    'family_home.word.kitchen',
    'family_home.word.bedroom',
    'family_home.word.garden',
  ],
  sentencePatterns: [
    'family_home.pattern.family_member',
    'family_home.pattern.live_with',
    'family_home.pattern.family_activity',
    'family_home.pattern.room_contents',
    'family_home.pattern.location',
  ],
  rolePlays: [
    'family_home.roleplay.meet_family',
    'family_home.roleplay.family_activity',
    'family_home.roleplay.show_room',
    'family_home.roleplay.find_bed',
    'family_home.roleplay.tidy_home',
    'family_home.roleplay.garden',
    'family_home.roleplay.guest',
  ],
  reviewWords: 'family_home.review.five_words',
  reviewSentences: 'family_home.review.two_sentences',
  unitCheckWords: 'family_home.unit_check.five_words',
  unitCheckSentences: 'family_home.unit_check.three_sentences',
} as const

const familyHomeActivitySchema = z.object({
  activityKey: z.string(),
  stageName: z.enum(['Learn', 'Use', 'Perform', 'Review']),
  type: z.literal('CONVERSATION'),
  stage: z.enum(['LISTEN_REPEAT', 'PRACTICE_ZONE', 'ROLEPLAY']),
  voiceEnabled: z.literal(true),
  aiEnabled: z.literal(true),
  allowMic: z.literal(true),
  conversationGoal: z.object({
    requiredConcepts: z.array(z.string()).min(1),
    minTurns: z.number().int().positive(),
    maxTurns: z.number().int().positive().max(15),
  }).strict(),
  metadata: z.object({
    conversationMode: z.literal('OPEN'),
    masteryEvidence: z.array(z.string()).min(1),
  }).strict(),
}).strict()

const expectedStages: Record<string, { stageName: string; stage: string }> = {
  [GRADE3_FAMILY_HOME_ACTIVITY_KEYS.learn]: { stageName: 'Learn', stage: 'LISTEN_REPEAT' },
  [GRADE3_FAMILY_HOME_ACTIVITY_KEYS.use]: { stageName: 'Use', stage: 'PRACTICE_ZONE' },
  [GRADE3_FAMILY_HOME_ACTIVITY_KEYS.perform]: { stageName: 'Perform', stage: 'ROLEPLAY' },
  [GRADE3_FAMILY_HOME_ACTIVITY_KEYS.review]: { stageName: 'Review', stage: 'PRACTICE_ZONE' },
}

const familyHomeReviewSkills = [
  GRADE3_FAMILY_HOME_SKILLS.reviewWords,
  GRADE3_FAMILY_HOME_SKILLS.reviewSentences,
] as const

export const grade3FamilyHomeContractSchema = z.object({
  version: z.literal(1),
  experienceId: z.literal(GRADE3_FAMILY_HOME_EXPERIENCE_ID),
  grade: z.literal(3),
  levelNumber: z.literal(2),
  publicationStatus: z.literal('draft'),
  studentPlayable: z.literal(false),
  staffOnlyPreview: z.literal(true),
  activities: z.array(familyHomeActivitySchema).length(4),
  unitCheck: z.object({
    activityKey: z.literal(GRADE3_FAMILY_HOME_ACTIVITY_KEYS.unitCheck),
    stageName: z.literal('Unit Check'),
    type: z.literal('CONVERSATION'),
    stage: z.literal('FINAL_TALK'),
    studentRunnable: z.literal(true),
    voiceEnabled: z.literal(true),
    aiEnabled: z.literal(true),
    allowMic: z.literal(true),
    scoringStatus: z.literal('EVIDENCE_ONLY'),
    conversationGoal: z.object({
      requiredConcepts: z.tuple([
        z.literal(GRADE3_FAMILY_HOME_SKILLS.unitCheckWords),
        z.literal(GRADE3_FAMILY_HOME_SKILLS.unitCheckSentences),
      ]),
      minTurns: z.number().int().positive(),
      maxTurns: z.number().int().positive().max(15),
    }).strict(),
    metadata: z.object({
      conversationMode: z.literal('OPEN'),
      masteryEvidence: z.array(z.string()).length(2),
    }).strict(),
  }).strict(),
}).strict().superRefine((contract, context) => {
  const keys = new Set<string>()
  for (const [index, activity] of contract.activities.entries()) {
    const expected = expectedStages[activity.activityKey]
    if (keys.has(activity.activityKey) || !expected ||
      activity.stageName !== expected.stageName || activity.stage !== expected.stage ||
      activity.conversationGoal.maxTurns < activity.conversationGoal.minTurns ||
      activity.conversationGoal.requiredConcepts.join('|') !== activity.metadata.masteryEvidence.join('|')) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Family and Home activity keys, stages, and transcript evidence must match the curriculum contract',
        path: ['activities', index],
      })
    }
    keys.add(activity.activityKey)
  }
  if (keys.size !== 4) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'The Family and Home contract must contain each practice stage once',
      path: ['activities'],
    })
  }
  if (contract.unitCheck.metadata.masteryEvidence.join('|') !== contract.unitCheck.conversationGoal.requiredConcepts.join('|') ||
    contract.unitCheck.conversationGoal.maxTurns < contract.unitCheck.conversationGoal.minTurns) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Unit Check transcript evidence and turn limits must match',
      path: ['unitCheck'],
    })
  }
})

export const GRADE3_FAMILY_HOME_CONTRACT = {
  version: 1,
  experienceId: GRADE3_FAMILY_HOME_EXPERIENCE_ID,
  grade: 3,
  levelNumber: 2,
  publicationStatus: 'draft',
  studentPlayable: false,
  staffOnlyPreview: true,
  activities: [
    {
      activityKey: GRADE3_FAMILY_HOME_ACTIVITY_KEYS.learn,
      stageName: 'Learn',
      type: 'CONVERSATION',
      stage: 'LISTEN_REPEAT',
      voiceEnabled: true,
      aiEnabled: true,
      allowMic: true,
      conversationGoal: { requiredConcepts: [...GRADE3_FAMILY_HOME_SKILLS.vocabulary], minTurns: 1, maxTurns: 15 },
      metadata: { conversationMode: 'OPEN', masteryEvidence: [...GRADE3_FAMILY_HOME_SKILLS.vocabulary] },
    },
    {
      activityKey: GRADE3_FAMILY_HOME_ACTIVITY_KEYS.use,
      stageName: 'Use',
      type: 'CONVERSATION',
      stage: 'PRACTICE_ZONE',
      voiceEnabled: true,
      aiEnabled: true,
      allowMic: true,
      conversationGoal: { requiredConcepts: [...GRADE3_FAMILY_HOME_SKILLS.sentencePatterns], minTurns: 1, maxTurns: 8 },
      metadata: { conversationMode: 'OPEN', masteryEvidence: [...GRADE3_FAMILY_HOME_SKILLS.sentencePatterns] },
    },
    {
      activityKey: GRADE3_FAMILY_HOME_ACTIVITY_KEYS.perform,
      stageName: 'Perform',
      type: 'CONVERSATION',
      stage: 'ROLEPLAY',
      voiceEnabled: true,
      aiEnabled: true,
      allowMic: true,
      conversationGoal: { requiredConcepts: [...GRADE3_FAMILY_HOME_SKILLS.rolePlays], minTurns: 1, maxTurns: 10 },
      metadata: { conversationMode: 'OPEN', masteryEvidence: [...GRADE3_FAMILY_HOME_SKILLS.rolePlays] },
    },
    {
      activityKey: GRADE3_FAMILY_HOME_ACTIVITY_KEYS.review,
      stageName: 'Review',
      type: 'CONVERSATION',
      stage: 'PRACTICE_ZONE',
      voiceEnabled: true,
      aiEnabled: true,
      allowMic: true,
      conversationGoal: { requiredConcepts: [...familyHomeReviewSkills], minTurns: 1, maxTurns: 5 },
      metadata: { conversationMode: 'OPEN', masteryEvidence: [...familyHomeReviewSkills] },
    },
  ],
  unitCheck: {
    activityKey: GRADE3_FAMILY_HOME_ACTIVITY_KEYS.unitCheck,
    stageName: 'Unit Check',
    type: 'CONVERSATION',
    stage: 'FINAL_TALK',
    studentRunnable: true,
    voiceEnabled: true,
    aiEnabled: true,
    allowMic: true,
    scoringStatus: 'EVIDENCE_ONLY',
    conversationGoal: {
      requiredConcepts: [
        GRADE3_FAMILY_HOME_SKILLS.unitCheckWords,
        GRADE3_FAMILY_HOME_SKILLS.unitCheckSentences,
      ],
      minTurns: 1,
      maxTurns: 5,
    },
    metadata: {
      conversationMode: 'OPEN',
      masteryEvidence: [
        GRADE3_FAMILY_HOME_SKILLS.unitCheckWords,
        GRADE3_FAMILY_HOME_SKILLS.unitCheckSentences,
      ],
    },
  },
} as const satisfies z.infer<typeof grade3FamilyHomeContractSchema>

export function getGrade3FamilyHomeActivitySpec(activityKey?: string) {
  return GRADE3_FAMILY_HOME_CONTRACT.activities.find((activity) => activity.activityKey === activityKey) ??
    (activityKey === GRADE3_FAMILY_HOME_ACTIVITY_KEYS.unitCheck ? GRADE3_FAMILY_HOME_CONTRACT.unitCheck : undefined)
}
