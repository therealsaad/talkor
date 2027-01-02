import {
  GRADE3_ABOUT_ME_ACTIVITY_KEYS,
  GRADE3_ABOUT_ME_SKILLS,
  getGrade3AboutMeActivitySpec,
} from '../curriculum/grade3-about-me-contract'

const TARGET_WORDS = [
  'age', 'class', 'hobby', 'favourite', 'live',
  'school', 'friend', 'birthday', 'village', 'city',
] as const

const SENTENCE_EVIDENCE = [
  /\bmy name is [a-z][a-z'-]*\b/,
  /\bi am (?:\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+years? old\b/,
  /\bi am in (?:class|grade)\s+(?:3|three)\b/,
  /\bi live in (?:a |the )?[a-z][a-z'-]*(?:\s+[a-z][a-z'-]*){0,2}\b/,
  /\bmy (?:favourite|favorite) hobby is [a-z][a-z'-]*\b/,
] as const

const ROLEPLAY_EVIDENCE = [
  /\bi am (?:\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+years? old\b/,
  /\bi am in (?:class|grade)\s+(?:3|three)\b/,
  /\bmy (?:favourite|favorite) hobby is [a-z][a-z'-]*\b/,
  /\bmy favou?rite colo[u]?r is [a-z]+\b/,
  /\bi live in (?:a )?(?:village|city)\b/,
  /\bi like [a-z][a-z'-]*(?:\s+[a-z][a-z'-]*){0,4}\s+(?:at )?school\b|\bi like (?:reading|learning) at school\b/,
  /\bmy friend and i\b|\bi (?:like|play) .{0,35}\bwith my friend\b/,
] as const

const REVIEW_SKILLS = [
  GRADE3_ABOUT_ME_SKILLS.fiveTargetWords,
  GRADE3_ABOUT_ME_SKILLS.fiveSentenceIntroduction,
]

function transcriptWords(transcript: string): Set<string> {
  return new Set((transcript.toLowerCase().match(/\b[a-z]+\b/g) || [])
    .map((word) => word === 'favorite' ? 'favourite' : word))
}

function countTargetWords(transcript: string): number {
  const words = transcriptWords(transcript)
  return TARGET_WORDS.filter((word) => words.has(word)).length
}

function hasFiveSentencePatterns(transcript: string): boolean {
  const normalized = transcript.toLowerCase()
  return SENTENCE_EVIDENCE.every((pattern) => pattern.test(normalized))
}

/** Transcript evidence only; this does not assess acoustic pronunciation or accent. */
export function detectGrade3AboutMeSkills(activityKey: string | undefined, transcript: string): string[] {
  if (!getGrade3AboutMeActivitySpec(activityKey)) return []

  const normalized = transcript.toLowerCase()
  const words = transcriptWords(transcript)
  switch (activityKey) {
    case GRADE3_ABOUT_ME_ACTIVITY_KEYS.learn:
      return TARGET_WORDS.flatMap((word, index) =>
        words.has(word) ? [GRADE3_ABOUT_ME_SKILLS.vocabulary[index]] : [])
    case GRADE3_ABOUT_ME_ACTIVITY_KEYS.use:
      return SENTENCE_EVIDENCE.flatMap((pattern, index) =>
        pattern.test(normalized) ? [GRADE3_ABOUT_ME_SKILLS.sentencePatterns[index]] : [])
    case GRADE3_ABOUT_ME_ACTIVITY_KEYS.perform:
      return ROLEPLAY_EVIDENCE.flatMap((pattern, index) =>
        pattern.test(normalized) ? [GRADE3_ABOUT_ME_SKILLS.rolePlays[index]] : [])
    case GRADE3_ABOUT_ME_ACTIVITY_KEYS.review:
    case GRADE3_ABOUT_ME_ACTIVITY_KEYS.unitCheck:
      return [
        ...(countTargetWords(transcript) >= 5 ? [GRADE3_ABOUT_ME_SKILLS.fiveTargetWords] : []),
        ...(hasFiveSentencePatterns(transcript) ? [GRADE3_ABOUT_ME_SKILLS.fiveSentenceIntroduction] : []),
      ]
    default:
      return []
  }
}

export function hasGrade3AboutMeTranscriptEvidence(activityKey: string | undefined, transcript: string): boolean {
  const spec = getGrade3AboutMeActivitySpec(activityKey)
  if (!spec) return false
  const evidence = detectGrade3AboutMeSkills(activityKey, transcript)
  return spec.conversationGoal.requiredConcepts.every((skill) => evidence.includes(skill))
}

export function grade3AboutMeReviewSkills(): readonly string[] {
  return REVIEW_SKILLS
}
