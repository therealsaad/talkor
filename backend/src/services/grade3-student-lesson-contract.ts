import {
  GRADE3_ABOUT_ME_CONTRACT,
  GRADE3_ABOUT_ME_EXPERIENCE_ID,
} from '../curriculum/grade3-about-me-contract'
import {
  GRADE3_FAMILY_HOME_CONTRACT,
  GRADE3_FAMILY_HOME_EXPERIENCE_ID,
} from '../curriculum/grade3-family-home-contract'
import { ApiError } from '../utils/ApiError'

type Grade3ActivityRecord = {
  activityKey?: string
  status?: string
  type?: string
  stage?: string
  core?: boolean
  required?: boolean
  voiceEnabled?: boolean
  aiEnabled?: boolean
  allowMic?: boolean
  conversationGoal?: {
    requiredConcepts?: string[]
    minTurns?: number
    maxTurns?: number
  }
  metadata?: Record<string, unknown>
}

type Grade3PackageInput = {
  grade: number
  levelNumber: number
  levelStatus: string
  levelAvailability: string
  lessonStatus: string
  lessonSettings?: Record<string, unknown>
  activities: Grade3ActivityRecord[]
}

function sameStrings(actual: unknown, expected: readonly string[]): boolean {
  return Array.isArray(actual) && actual.length === expected.length &&
    actual.every((value, index) => value === expected[index])
}

function matchesActivity(record: Grade3ActivityRecord | undefined, expected: {
  activityKey: string
  stage: string
  type: string
  voiceEnabled: boolean
  aiEnabled: boolean
  allowMic: boolean
  conversationGoal: { requiredConcepts: readonly string[]; minTurns: number; maxTurns: number }
  metadata: { conversationMode: string; masteryEvidence: readonly string[] }
}): boolean {
  return Boolean(record &&
    record.activityKey === expected.activityKey &&
    record.status === 'active' &&
    record.type === expected.type &&
    record.stage === expected.stage &&
    record.core === true &&
    record.required === true &&
    record.voiceEnabled === expected.voiceEnabled &&
    record.aiEnabled === expected.aiEnabled &&
    record.allowMic === expected.allowMic &&
    record.conversationGoal?.minTurns === expected.conversationGoal.minTurns &&
    record.conversationGoal?.maxTurns === expected.conversationGoal.maxTurns &&
    sameStrings(record.conversationGoal?.requiredConcepts, expected.conversationGoal.requiredConcepts) &&
    record.metadata?.conversationMode === expected.metadata.conversationMode &&
    sameStrings(record.metadata?.masteryEvidence, expected.metadata.masteryEvidence))
}

export function resolveGrade3StudentExperience(input: Grade3PackageInput): string | undefined {
  const experienceId = input.lessonSettings?.experienceId
  const aboutMe = experienceId === GRADE3_ABOUT_ME_EXPERIENCE_ID
  const familyHome = experienceId === GRADE3_FAMILY_HOME_EXPERIENCE_ID
  if (!aboutMe && !familyHome) return undefined

  const contract = aboutMe ? GRADE3_ABOUT_ME_CONTRACT : GRADE3_FAMILY_HOME_CONTRACT
  const expectedLevel = aboutMe ? 1 : 2
  const completeContract = [
    ...contract.activities,
    contract.unitCheck,
  ]
  const valid = input.grade === 3 &&
    input.levelNumber === expectedLevel &&
    input.levelStatus === 'active' &&
    input.levelAvailability === 'PUBLISHED' &&
    input.lessonStatus === 'active' &&
    input.lessonSettings?.studentPlayable === true &&
    input.activities.length === completeContract.length &&
    completeContract.every((expected) =>
      matchesActivity(input.activities.find((activity) => activity.activityKey === expected.activityKey), expected))

  if (!valid) {
    throw ApiError.activityUnavailable('This Grade 3 lesson package is incomplete or not approved for student access')
  }
  return experienceId
}
