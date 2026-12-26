import {
  GRADE3_FAMILY_HOME_ACTIVITY_KEYS,
  GRADE3_FAMILY_HOME_CONTRACT,
  GRADE3_FAMILY_HOME_SKILLS,
  grade3FamilyHomeContractSchema,
} from '../../src/curriculum/grade3-family-home-contract'
import {
  detectGrade3FamilyHomeSkills,
  hasGrade3FamilyHomeTranscriptEvidence,
} from '../../src/services/grade3-family-home-evaluation'

describe('Grade 3 Family and Home contract', () => {
  test('defines the full lesson sequence with transcript-only Unit Check evidence', () => {
    expect(grade3FamilyHomeContractSchema.parse(GRADE3_FAMILY_HOME_CONTRACT))
      .toEqual(GRADE3_FAMILY_HOME_CONTRACT)
    expect(GRADE3_FAMILY_HOME_CONTRACT.activities.map(({ stageName }) => stageName))
      .toEqual(['Learn', 'Use', 'Perform', 'Review'])
    expect(GRADE3_FAMILY_HOME_CONTRACT.activities.map(({ conversationGoal }) =>
      conversationGoal.requiredConcepts.length)).toEqual([13, 5, 7, 2])
    expect(GRADE3_FAMILY_HOME_CONTRACT.unitCheck.scoringStatus).toBe('EVIDENCE_ONLY')
  })
})

describe('Grade 3 Family and Home transcript evidence', () => {
  test('recognizes individual words, sentence patterns, and role-play prompts', () => {
    expect(detectGrade3FamilyHomeSkills(GRADE3_FAMILY_HOME_ACTIVITY_KEYS.learn, 'mother mother father'))
      .toEqual([GRADE3_FAMILY_HOME_SKILLS.vocabulary[1], GRADE3_FAMILY_HOME_SKILLS.vocabulary[2]])
    expect(detectGrade3FamilyHomeSkills(
      GRADE3_FAMILY_HOME_ACTIVITY_KEYS.use,
      'This is my sister. My family and I read a story.',
    )).toEqual([
      GRADE3_FAMILY_HOME_SKILLS.sentencePatterns[0],
      GRADE3_FAMILY_HOME_SKILLS.sentencePatterns[2],
    ])
    expect(detectGrade3FamilyHomeSkills(
      GRADE3_FAMILY_HOME_ACTIVITY_KEYS.perform,
      'There is a table in the kitchen.',
    )).toContain(GRADE3_FAMILY_HOME_SKILLS.rolePlays[2])
  })

  test('requires five vocabulary words and three sentence patterns for the Unit Check', () => {
    const words = 'family mother father kitchen bedroom'
    const sentences = 'This is my sister. My family and I read. There is a table in the kitchen.'
    expect(detectGrade3FamilyHomeSkills(GRADE3_FAMILY_HOME_ACTIVITY_KEYS.unitCheck, words))
      .toEqual([GRADE3_FAMILY_HOME_SKILLS.unitCheckWords])
    expect(hasGrade3FamilyHomeTranscriptEvidence(
      GRADE3_FAMILY_HOME_ACTIVITY_KEYS.unitCheck,
      `${words}. ${sentences}`,
    )).toBe(true)
    expect(hasGrade3FamilyHomeTranscriptEvidence(GRADE3_FAMILY_HOME_ACTIVITY_KEYS.unitCheck, words))
      .toBe(false)
  })
})
