import {
  GRADE3_ABOUT_ME_ACTIVITY_KEYS,
  GRADE3_ABOUT_ME_CONTRACT,
  GRADE3_ABOUT_ME_SKILLS,
  getGrade3AboutMePracticeActivitySpec,
  grade3AboutMeContractSchema,
  isGrade3AboutMeUnitCheck,
  validateGrade3AboutMeContract,
} from '../../src/curriculum/grade3-about-me-contract'
import {
  detectGrade3AboutMeSkills,
  hasGrade3AboutMeTranscriptEvidence,
} from '../../src/services/grade3-about-me-evaluation'

const vocabularyResponse = 'age class hobby favourite live school friend birthday village city'
const introduction = 'My name is Riya. I am eight years old. I am in Class 3. I live in a city. My favourite hobby is drawing.'

describe('Grade 3 About Me contract', () => {
  test('maps four practice stages and gives the Unit Check transcript-only evidence requirements', () => {
    expect(validateGrade3AboutMeContract(GRADE3_ABOUT_ME_CONTRACT)).toEqual(GRADE3_ABOUT_ME_CONTRACT)
    expect(GRADE3_ABOUT_ME_CONTRACT.activities.map(({ stageName }) => stageName))
      .toEqual(['Learn', 'Use', 'Perform', 'Review'])
    expect(GRADE3_ABOUT_ME_CONTRACT.activities.every(({ type }) => type === 'CONVERSATION')).toBe(true)
    expect(GRADE3_ABOUT_ME_CONTRACT.unitCheck.studentRunnable).toBe(true)
    expect(GRADE3_ABOUT_ME_CONTRACT.unitCheck.allowMic).toBe(true)
    expect(GRADE3_ABOUT_ME_CONTRACT.unitCheck.scoringStatus).toBe('EVIDENCE_ONLY')
    expect(isGrade3AboutMeUnitCheck(GRADE3_ABOUT_ME_ACTIVITY_KEYS.unitCheck)).toBe(true)
    expect(isGrade3AboutMeUnitCheck(GRADE3_ABOUT_ME_ACTIVITY_KEYS.learn)).toBe(false)
    expect(getGrade3AboutMePracticeActivitySpec(GRADE3_ABOUT_ME_ACTIVITY_KEYS.unitCheck)).toBeUndefined()
    expect(GRADE3_ABOUT_ME_CONTRACT.studentPlayable).toBe(false)
    expect(GRADE3_ABOUT_ME_CONTRACT.staffOnlyPreview).toBe(true)
  })

  test('rejects a contract that publishes an unreviewed unit or adds unsupported scoring', () => {
    expect(grade3AboutMeContractSchema.safeParse({
      ...GRADE3_ABOUT_ME_CONTRACT,
      studentPlayable: true,
    }).success).toBe(false)
    expect(grade3AboutMeContractSchema.safeParse({
      ...GRADE3_ABOUT_ME_CONTRACT,
      unitCheck: { ...GRADE3_ABOUT_ME_CONTRACT.unitCheck, scoringStatus: 'NUMERIC_SCORE' },
    }).success).toBe(false)
    expect(grade3AboutMeContractSchema.safeParse({
      ...GRADE3_ABOUT_ME_CONTRACT,
      activities: [
        GRADE3_ABOUT_ME_CONTRACT.activities[0],
        GRADE3_ABOUT_ME_CONTRACT.activities[0],
        ...GRADE3_ABOUT_ME_CONTRACT.activities.slice(2),
      ],
    }).success).toBe(false)
    expect(grade3AboutMeContractSchema.safeParse({
      ...GRADE3_ABOUT_ME_CONTRACT,
      unitCheck: {
        ...GRADE3_ABOUT_ME_CONTRACT.unitCheck,
        metadata: { ...GRADE3_ABOUT_ME_CONTRACT.unitCheck.metadata, masteryEvidence: [] },
      },
    }).success).toBe(false)
  })
})

describe('Grade 3 About Me transcript evidence', () => {
  test('learn verifies each distinct target word and review requires five words', () => {
    expect(detectGrade3AboutMeSkills(GRADE3_ABOUT_ME_ACTIVITY_KEYS.learn, 'age age age class hobby live'))
      .toEqual([
        GRADE3_ABOUT_ME_SKILLS.vocabulary[0],
        GRADE3_ABOUT_ME_SKILLS.vocabulary[1],
        GRADE3_ABOUT_ME_SKILLS.vocabulary[2],
        GRADE3_ABOUT_ME_SKILLS.vocabulary[4],
      ])
    expect(detectGrade3AboutMeSkills(GRADE3_ABOUT_ME_ACTIVITY_KEYS.learn, vocabularyResponse))
      .toHaveLength(10)
    expect(detectGrade3AboutMeSkills(GRADE3_ABOUT_ME_ACTIVITY_KEYS.review, vocabularyResponse))
      .toContain(GRADE3_ABOUT_ME_SKILLS.fiveTargetWords)
  })

  test('Use recognizes authored sentence patterns and Perform recognizes each role-play response', () => {
    expect(detectGrade3AboutMeSkills(GRADE3_ABOUT_ME_ACTIVITY_KEYS.use, 'My name is Riya. I live in a city.'))
      .toEqual([
        GRADE3_ABOUT_ME_SKILLS.sentencePatterns[0],
        GRADE3_ABOUT_ME_SKILLS.sentencePatterns[3],
      ])
    expect(hasGrade3AboutMeTranscriptEvidence(
      GRADE3_ABOUT_ME_ACTIVITY_KEYS.use,
      'My name is Riya. I live in a city. My favourite hobby is drawing.',
    )).toBe(false)
    expect(detectGrade3AboutMeSkills(GRADE3_ABOUT_ME_ACTIVITY_KEYS.perform, 'My favourite colour is blue.'))
      .toContain(GRADE3_ABOUT_ME_SKILLS.rolePlays[3])
  })

  test('Perform and Unit Check verify transcript evidence without acoustic pronunciation scoring', () => {
    expect(detectGrade3AboutMeSkills(GRADE3_ABOUT_ME_ACTIVITY_KEYS.perform, 'I like blue.'))
      .toEqual([])
    expect(detectGrade3AboutMeSkills(GRADE3_ABOUT_ME_ACTIVITY_KEYS.unitCheck, introduction))
      .toEqual([
        GRADE3_ABOUT_ME_SKILLS.fiveTargetWords,
        GRADE3_ABOUT_ME_SKILLS.fiveSentenceIntroduction,
      ])
    expect(detectGrade3AboutMeSkills(GRADE3_ABOUT_ME_ACTIVITY_KEYS.unitCheck, vocabularyResponse))
      .toEqual([GRADE3_ABOUT_ME_SKILLS.fiveTargetWords])
    expect(hasGrade3AboutMeTranscriptEvidence(
      GRADE3_ABOUT_ME_ACTIVITY_KEYS.unitCheck,
      `${vocabularyResponse}. ${introduction}`,
    )).toBe(true)
    expect(hasGrade3AboutMeTranscriptEvidence(GRADE3_ABOUT_ME_ACTIVITY_KEYS.unitCheck, vocabularyResponse)).toBe(false)
  })
})
