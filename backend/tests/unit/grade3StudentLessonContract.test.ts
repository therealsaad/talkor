import {
  GRADE3_ABOUT_ME_CONTRACT,
  GRADE3_ABOUT_ME_EXPERIENCE_ID,
} from '../../src/curriculum/grade3-about-me-contract'
import {
  GRADE3_FAMILY_HOME_CONTRACT,
  GRADE3_FAMILY_HOME_EXPERIENCE_ID,
} from '../../src/curriculum/grade3-family-home-contract'
import { resolveGrade3StudentExperience } from '../../src/services/grade3-student-lesson-contract'

function packageActivities(contract: typeof GRADE3_ABOUT_ME_CONTRACT | typeof GRADE3_FAMILY_HOME_CONTRACT) {
  return [...contract.activities, contract.unitCheck].map((activity) => ({
    ...activity,
    status: 'active',
    core: true,
    required: true,
  }))
}

describe('Grade 3 student package validation', () => {
  test.each([
    [GRADE3_ABOUT_ME_EXPERIENCE_ID, 1, GRADE3_ABOUT_ME_CONTRACT],
    [GRADE3_FAMILY_HOME_EXPERIENCE_ID, 2, GRADE3_FAMILY_HOME_CONTRACT],
  ] as const)('serves only a complete published package for %s', (experienceId, levelNumber, contract) => {
    expect(resolveGrade3StudentExperience({
      grade: 3,
      levelNumber,
      levelStatus: 'active',
      levelAvailability: 'PUBLISHED',
      lessonStatus: 'active',
      lessonSettings: { experienceId, studentPlayable: true },
      activities: packageActivities(contract),
    })).toBe(experienceId)

    expect(() => resolveGrade3StudentExperience({
      grade: 3,
      levelNumber,
      levelStatus: 'active',
      levelAvailability: 'PUBLISHED',
      lessonStatus: 'active',
      lessonSettings: { experienceId, studentPlayable: true },
      activities: packageActivities(contract).slice(1),
    })).toThrow('incomplete or not approved')
  })

  test('does not expose draft Grade 3 experiences or accept a mismatched grade', () => {
    expect(() => resolveGrade3StudentExperience({
      grade: 3,
      levelNumber: 1,
      levelStatus: 'draft',
      levelAvailability: 'UPCOMING',
      lessonStatus: 'draft',
      lessonSettings: { experienceId: GRADE3_ABOUT_ME_EXPERIENCE_ID, studentPlayable: false },
      activities: packageActivities(GRADE3_ABOUT_ME_CONTRACT),
    })).toThrow('incomplete or not approved')

    expect(() => resolveGrade3StudentExperience({
      grade: 2,
      levelNumber: 1,
      levelStatus: 'active',
      levelAvailability: 'PUBLISHED',
      lessonStatus: 'active',
      lessonSettings: { experienceId: GRADE3_ABOUT_ME_EXPERIENCE_ID, studentPlayable: true },
      activities: packageActivities(GRADE3_ABOUT_ME_CONTRACT),
    })).toThrow('incomplete or not approved')
  })
})
