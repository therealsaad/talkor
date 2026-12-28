import type { LevelActivity, SuggestedActivity } from '../../../types'

export const activities: LevelActivity[] = ['A', 'E', 'I', 'O', 'U'].map((letter) => ({
  id: `kg-l06-vowel-${letter.toLowerCase()}`,
  type: 'repeat-after-julie',
  prompt: `Listen to Miss Julie and say the vowel ${letter}.`,
  successCriteria: `The learner speaks ${letter} clearly enough for the approved speech grader.`,
  difficulty: 1,
  approved: false,
}))

export const suggestedActivities: SuggestedActivity[] = []
