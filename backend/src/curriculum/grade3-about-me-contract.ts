import { z } from 'zod'
export const GRADE3_ABOUT_ME_EXPERIENCE_ID = 'g03-l01'

export const GRADE3_ABOUT_ME_ACTIVITY_KEYS = {
  learn: 'g03-l01-week1-learn-words',
  use: 'g03-l01-week2-use-sentences',
  perform: 'g03-l01-week3-perform-introduction',
  review: 'g03-l01-week4-review',
  unitCheck: 'g03-l01-unit-check',
} as const

export const GRADE3_ABOUT_ME_SKILLS = {
  fiveTargetWords: 'about_me.five_target_words',
  vocabulary: [
    'about_me.word.age',
    'about_me.word.class',
    'about_me.word.hobby',
    'about_me.word.favourite',
    'about_me.word.live',
    'about_me.word.school',
    'about_me.word.friend',
    'about_me.word.birthday',
    'about_me.word.village',
    'about_me.word.city',
  ],
  sentencePatterns: [
    'about_me.pattern.name',
    'about_me.pattern.age',
    'about_me.pattern.class',
    'about_me.pattern.home',
    'about_me.pattern.favourite_hobby',
  ],
  rolePlays: [
    'about_me.roleplay.age',
    'about_me.roleplay.class',
    'about_me.roleplay.hobby',
    'about_me.roleplay.favourite_colour',
    'about_me.roleplay.place',
    'about_me.roleplay.school',
    'about_me.roleplay.friend',
  ],
  fiveSentenceIntroduction: 'about_me.five_sentence_introduction',
} as const

const ABOUT_ME_REVIEW_SKILLS = [
  GRADE3_ABOUT_ME_SKILLS.fiveTargetWords,
  GRADE3_ABOUT_ME_SKILLS.fiveSentenceIntroduction,
]

const practiceActivitySchema = z.object({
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
    maxTurns: z.number().int().positive(),
  }).strict(),
  metadata: z.object({
    conversationMode: z.literal('OPEN'),
    masteryEvidence: z.array(z.string()).min(1),
  }).strict(),
}).strict()

const unitCheckSchema = z.object({
  activityKey: z.literal(GRADE3_ABOUT_ME_ACTIVITY_KEYS.unitCheck),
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
      z.literal(GRADE3_ABOUT_ME_SKILLS.fiveTargetWords),
      z.literal(GRADE3_ABOUT_ME_SKILLS.fiveSentenceIntroduction),
    ]),
    minTurns: z.number().int().positive(),
    maxTurns: z.number().int().positive(),
  }).strict(),
  metadata: z.object({
    conversationMode: z.literal('OPEN'),
    masteryEvidence: z.array(z.string()).length(2),
  }).strict(),
}).strict().superRefine((unitCheck, context) => {
  if (unitCheck.conversationGoal.maxTurns < unitCheck.conversationGoal.minTurns) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Maximum turns cannot be less than minimum turns',
      path: ['conversationGoal'],
    })
  }
  if (unitCheck.metadata.masteryEvidence.join('|') !== unitCheck.conversationGoal.requiredConcepts.join('|')) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Unit Check mastery evidence must match its transcript-evidence goal',
      path: ['metadata', 'masteryEvidence'],
    })
  }
})

const EXPECTED_PRACTICE_STAGES: Record<string, { stageName: string; stage: string }> = {
  [GRADE3_ABOUT_ME_ACTIVITY_KEYS.learn]: { stageName: 'Learn', stage: 'LISTEN_REPEAT' },
  [GRADE3_ABOUT_ME_ACTIVITY_KEYS.use]: { stageName: 'Use', stage: 'PRACTICE_ZONE' },
  [GRADE3_ABOUT_ME_ACTIVITY_KEYS.perform]: { stageName: 'Perform', stage: 'ROLEPLAY' },
  [GRADE3_ABOUT_ME_ACTIVITY_KEYS.review]: { stageName: 'Review', stage: 'PRACTICE_ZONE' },
}

export const grade3AboutMeContractSchema = z.object({
  version: z.literal(1),
  experienceId: z.literal(GRADE3_ABOUT_ME_EXPERIENCE_ID),
  grade: z.literal(3),
  levelNumber: z.literal(1),
  publicationStatus: z.literal('draft'),
  studentPlayable: z.literal(false),
  staffOnlyPreview: z.literal(true),
  activities: z.array(practiceActivitySchema).length(4),
  unitCheck: unitCheckSchema,
}).strict().superRefine((contract, context) => {
  const keys = new Set<string>()
  for (const [index, activity] of contract.activities.entries()) {
    const expected = EXPECTED_PRACTICE_STAGES[activity.activityKey]
    if (keys.has(activity.activityKey) || !expected ||
        activity.stageName !== expected.stageName || activity.stage !== expected.stage) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Practice activity keys and shared stage mappings must match the Grade 3 contract',
        path: ['activities', index],
      })
    }
    keys.add(activity.activityKey)
    if (activity.conversationGoal.maxTurns < activity.conversationGoal.minTurns) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Maximum turns cannot be less than minimum turns',
        path: ['activities', index, 'conversationGoal'],
      })
    }
    if (activity.conversationGoal.requiredConcepts.join('|') !== activity.metadata.masteryEvidence.join('|')) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Conversation goals and mastery evidence must use the same skills',
        path: ['activities', index, 'metadata', 'masteryEvidence'],
      })
    }
  }
  if (keys.size !== 4) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'The contract must contain each of the four practice activity keys once',
      path: ['activities'],
    })
  }
})

export const GRADE3_ABOUT_ME_CONTRACT = {
  version: 1,
  experienceId: GRADE3_ABOUT_ME_EXPERIENCE_ID,
  grade: 3,
  levelNumber: 1,
  publicationStatus: 'draft',
  studentPlayable: false,
  staffOnlyPreview: true,
  activities: [
    {
      activityKey: GRADE3_ABOUT_ME_ACTIVITY_KEYS.learn,
      stageName: 'Learn',
      type: 'CONVERSATION',
      stage: 'LISTEN_REPEAT',
      voiceEnabled: true,
      aiEnabled: true,
      allowMic: true,
      conversationGoal: {
        requiredConcepts: [...GRADE3_ABOUT_ME_SKILLS.vocabulary],
        minTurns: 1,
        maxTurns: 12,
      },
      metadata: {
        conversationMode: 'OPEN',
        masteryEvidence: [...GRADE3_ABOUT_ME_SKILLS.vocabulary],
      },
    },
    {
      activityKey: GRADE3_ABOUT_ME_ACTIVITY_KEYS.use,
      stageName: 'Use',
      type: 'CONVERSATION',
      stage: 'PRACTICE_ZONE',
      voiceEnabled: true,
      aiEnabled: true,
      allowMic: true,
      conversationGoal: {
        requiredConcepts: [...GRADE3_ABOUT_ME_SKILLS.sentencePatterns],
        minTurns: 1,
        maxTurns: 8,
      },
      metadata: {
        conversationMode: 'OPEN',
        masteryEvidence: [...GRADE3_ABOUT_ME_SKILLS.sentencePatterns],
      },
    },
    {
      activityKey: GRADE3_ABOUT_ME_ACTIVITY_KEYS.perform,
      stageName: 'Perform',
      type: 'CONVERSATION',
      stage: 'ROLEPLAY',
      voiceEnabled: true,
      aiEnabled: true,
      allowMic: true,
      conversationGoal: {
        requiredConcepts: [...GRADE3_ABOUT_ME_SKILLS.rolePlays],
        minTurns: 1,
        maxTurns: 10,
      },
      metadata: {
        conversationMode: 'OPEN',
        masteryEvidence: [...GRADE3_ABOUT_ME_SKILLS.rolePlays],
      },
    },
    {
      activityKey: GRADE3_ABOUT_ME_ACTIVITY_KEYS.review,
      stageName: 'Review',
      type: 'CONVERSATION',
      stage: 'PRACTICE_ZONE',
      voiceEnabled: true,
      aiEnabled: true,
      allowMic: true,
      conversationGoal: {
        requiredConcepts: [...ABOUT_ME_REVIEW_SKILLS],
        minTurns: 1,
        maxTurns: 5,
      },
      metadata: {
        conversationMode: 'OPEN',
        masteryEvidence: [
          ...ABOUT_ME_REVIEW_SKILLS,
        ],
      },
    },
  ],
  unitCheck: {
    activityKey: GRADE3_ABOUT_ME_ACTIVITY_KEYS.unitCheck,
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
        GRADE3_ABOUT_ME_SKILLS.fiveTargetWords,
        GRADE3_ABOUT_ME_SKILLS.fiveSentenceIntroduction,
      ],
      minTurns: 1,
      maxTurns: 5,
    },
    metadata: {
      conversationMode: 'OPEN',
      masteryEvidence: [
        GRADE3_ABOUT_ME_SKILLS.fiveTargetWords,
        GRADE3_ABOUT_ME_SKILLS.fiveSentenceIntroduction,
      ],
    },
  },
} as const satisfies z.infer<typeof grade3AboutMeContractSchema>

export type Grade3AboutMePracticeActivity = z.infer<typeof practiceActivitySchema>

export function getGrade3AboutMePracticeActivitySpec(activityKey?: string) {
  return GRADE3_ABOUT_ME_CONTRACT.activities.find((activity) => activity.activityKey === activityKey)
}

export function getGrade3AboutMeActivitySpec(activityKey?: string) {
  return getGrade3AboutMePracticeActivitySpec(activityKey) ??
    (isGrade3AboutMeUnitCheck(activityKey) ? GRADE3_ABOUT_ME_CONTRACT.unitCheck : undefined)
}

export function isGrade3AboutMeUnitCheck(activityKey?: string): boolean {
  return activityKey === GRADE3_ABOUT_ME_ACTIVITY_KEYS.unitCheck
}

export function validateGrade3AboutMeContract(input: unknown) {
  return grade3AboutMeContractSchema.parse(input)
}

