import { GRADE3_ABOUT_ME_SKILLS } from '../../src/curriculum/grade3-about-me-contract'
import { buildGrade3TeachingResponse } from '../../src/services/grade3-teaching-response'

describe('Grade 3 deterministic teacher response', () => {
  test('praises only verified evidence and presents the next target in sequence', () => {
    const correct = buildGrade3TeachingResponse({
      skill: GRADE3_ABOUT_ME_SKILLS.vocabulary[0],
      verified: true,
      nextSkill: GRADE3_ABOUT_ME_SKILLS.vocabulary[1],
    })
    expect(correct.emotion).toBe('delighted')
    expect(correct.modelSentence).toBe('age')
    expect(correct.message).toContain('Next, let\'s practise class.')
    expect(correct.shouldRetry).toBe(false)

    const retry = buildGrade3TeachingResponse({
      skill: GRADE3_ABOUT_ME_SKILLS.vocabulary[0],
      verified: false,
      nextSkill: GRADE3_ABOUT_ME_SKILLS.vocabulary[1],
    })
    expect(retry.emotion).toBe('gentle_correction')
    expect(retry.modelSentence).toBe('age')
    expect(retry.message).toContain('Please try age with me.')
    expect(retry.shouldRetry).toBe(true)
  })
})
