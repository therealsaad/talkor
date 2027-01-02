import {
  GRADE3_FAMILY_HOME_ACTIVITY_KEYS,
  GRADE3_FAMILY_HOME_SKILLS,
  getGrade3FamilyHomeActivitySpec,
} from '../curriculum/grade3-family-home-contract'

const TARGET_WORDS = [
  'family', 'mother', 'father', 'sister', 'brother', 'grandmother',
  'grandfather', 'cousin', 'home', 'room', 'kitchen', 'bedroom', 'garden',
] as const

const SENTENCE_EVIDENCE = [
  /\bthis is my (?:mother|father|sister|brother|grandmother|grandfather|cousin)\b/,
  /\bi live with my (?:family|mother|father|sister|brother|grandparents|cousin)\b/,
  /\bmy family and i\b/,
  /\bthere is (?:a |an )?[a-z][a-z'-]*(?:\s+[a-z][a-z'-]*){0,3} in (?:(?:my|the) )?(?:home|house|room|kitchen|bedroom|garden)\b/,
  /\bthe [a-z][a-z'-]* is in the [a-z][a-z'-]*(?:\s+[a-z][a-z'-]*)?\b/,
] as const

const ROLEPLAY_EVIDENCE = [
  /\bthis is my (?:mother|father|sister|brother|grandmother|grandfather|cousin)\b/,
  /\bmy family and i\b|\bwe (?:read|play|draw|eat|sing|talk|walk)\b/,
  /\bthere is (?:a |an )?.{1,55} in the (?:kitchen|bedroom|room|living room)\b/,
  /\b(?:bed|pillow) is in the bedroom\b|\bbedroom\b/,
  /\bi (?:put|keep|clean|tidy|pick up) .{1,45}\b(?:room|home|house)\b/,
  /\b(?:flowers|plants|trees|garden)\b/,
  /\bwelcome\b.{0,80}\b(?:room|kitchen|bedroom|home|house)\b|\bwelcome to my\b/,
] as const

function wordsOf(transcript: string): Set<string> {
  return new Set(transcript.toLowerCase().match(/\b[a-z]+\b/g) || [])
}

function countVocabulary(transcript: string): number {
  const words = wordsOf(transcript)
  return TARGET_WORDS.filter((word) => words.has(word)).length
}

function countSentencePatterns(transcript: string): number {
  const normalized = transcript.toLowerCase()
  return SENTENCE_EVIDENCE.filter((pattern) => pattern.test(normalized)).length
}

/** Transcript evidence only; it does not assess acoustic pronunciation or accent. */
export function detectGrade3FamilyHomeSkills(activityKey: string | undefined, transcript: string): string[] {
  if (!getGrade3FamilyHomeActivitySpec(activityKey)) return []
  const normalized = transcript.toLowerCase()
  const words = wordsOf(transcript)

  switch (activityKey) {
    case GRADE3_FAMILY_HOME_ACTIVITY_KEYS.learn:
      return TARGET_WORDS.flatMap((word, index) =>
        words.has(word) ? [GRADE3_FAMILY_HOME_SKILLS.vocabulary[index]] : [])
    case GRADE3_FAMILY_HOME_ACTIVITY_KEYS.use:
      return SENTENCE_EVIDENCE.flatMap((pattern, index) =>
        pattern.test(normalized) ? [GRADE3_FAMILY_HOME_SKILLS.sentencePatterns[index]] : [])
    case GRADE3_FAMILY_HOME_ACTIVITY_KEYS.perform:
      return ROLEPLAY_EVIDENCE.flatMap((pattern, index) =>
        pattern.test(normalized) ? [GRADE3_FAMILY_HOME_SKILLS.rolePlays[index]] : [])
    case GRADE3_FAMILY_HOME_ACTIVITY_KEYS.review:
      return [
        ...(countVocabulary(transcript) >= 5 ? [GRADE3_FAMILY_HOME_SKILLS.reviewWords] : []),
        ...(countSentencePatterns(transcript) >= 2 ? [GRADE3_FAMILY_HOME_SKILLS.reviewSentences] : []),
      ]
    case GRADE3_FAMILY_HOME_ACTIVITY_KEYS.unitCheck:
      return [
        ...(countVocabulary(transcript) >= 5 ? [GRADE3_FAMILY_HOME_SKILLS.unitCheckWords] : []),
        ...(countSentencePatterns(transcript) >= 3 ? [GRADE3_FAMILY_HOME_SKILLS.unitCheckSentences] : []),
      ]
    default:
      return []
  }
}

export function hasGrade3FamilyHomeTranscriptEvidence(activityKey: string | undefined, transcript: string): boolean {
  const spec = getGrade3FamilyHomeActivitySpec(activityKey)
  if (!spec) return false
  const evidence = detectGrade3FamilyHomeSkills(activityKey, transcript)
  return spec.conversationGoal.requiredConcepts.every((skill) => evidence.includes(skill))
}
