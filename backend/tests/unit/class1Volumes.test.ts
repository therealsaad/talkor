import { class1Volumes, getPublishedClass1Volumes, toStudentActivity } from '../../src/curriculum/class1/volumes/registry'
import { vowelsVolume } from '../../src/curriculum/class1/volumes/g01-v01'

describe('Class 1 volume registry', () => {
  it('keeps stable volume and activity IDs separate from the level track', () => {
    expect(vowelsVolume.id).toBe('g01-v01')
    expect(vowelsVolume.id).not.toContain('-l')
    expect(vowelsVolume.activities.every((activity) => activity.id.startsWith(`${vowelsVolume.id}-a`))).toBe(true)
    expect(new Set(vowelsVolume.activities.map((activity) => activity.id)).size).toBe(vowelsVolume.activities.length)
    expect(class1Volumes).toEqual([vowelsVolume])
    expect(getPublishedClass1Volumes()).toEqual([vowelsVolume])
  })

  it('covers uppercase and lowercase recognition and spoken names for all five vowels', () => {
    const letters = ['A', 'E', 'I', 'O', 'U']
    const activities = vowelsVolume.activities
    for (const letter of letters) {
      expect(activities.some((activity) => activity.type === 'MCQ' && activity.answer === letter)).toBe(true)
      expect(activities.some((activity) => activity.type === 'MCQ' && activity.answer === letter.toLowerCase())).toBe(true)
      expect(activities.some((activity) => activity.type === 'SPEAK_PROMPT' && activity.phrase === letter)).toBe(true)
    }
    expect(activities.filter((activity) => activity.required !== false)).toHaveLength(25)
  })

  it('exposes activities without answer keys', () => {
    for (const activity of vowelsVolume.activities) {
      const studentActivity = toStudentActivity(vowelsVolume, activity)
      expect(studentActivity).not.toHaveProperty('answer')
      expect(studentActivity).not.toHaveProperty('acceptedAnswers')
    }
  })
})
