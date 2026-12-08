import { class1Volumes, getPublishedClass1Volumes, toStudentActivity } from '../../src/curriculum/class1/volumes/registry'
import { vowelsVolume } from '../../src/curriculum/class1/volumes/g01-v01'
import { twoLetterWordsVolume } from '../../src/curriculum/class1/volumes/g01-v02'

describe('Class 1 volume registry', () => {
  it('registers Vowels and exactly 25 required Two-Letter Words activities', () => {
    expect(class1Volumes.map((volume) => volume.id)).toEqual(['g01-v01', 'g01-v02'])
    expect(getPublishedClass1Volumes()).toEqual([vowelsVolume, twoLetterWordsVolume])
    expect(twoLetterWordsVolume.contentVersion).toBe('g01-v02-v2')
    expect(twoLetterWordsVolume.activities).toHaveLength(25)
    expect(twoLetterWordsVolume.activities.filter((activity) => activity.required !== false)).toHaveLength(25)
  })

  it('covers the approved six words and stage sequence', () => {
    expect(twoLetterWordsVolume.video).toEqual({
      src: '/lessons/class-01/volumes/g01-v02/two-letter-words.mp4',
      mimeType: 'video/mp4',
      durationSeconds: 90,
    })
    const words = ['MY', 'NO', 'OF', 'SO', 'TO', 'WE']
    for (const word of words) {
      expect(JSON.stringify(twoLetterWordsVolume.activities)).toContain(word)
    }
    expect(twoLetterWordsVolume.activities.slice(0, 6).map((activity) => activity.order)).toEqual([1, 2, 3, 4, 5, 6])
    expect(twoLetterWordsVolume.activities.slice(6, 12).every((activity) => activity.type === 'MISSING_LETTER')).toBe(true)
    expect(twoLetterWordsVolume.activities.slice(12, 17).map((activity) => activity.order)).toEqual([13, 14, 15, 16, 17])
    expect(twoLetterWordsVolume.activities.slice(17, 22).every((activity) => activity.type === 'SENTENCE_COMPLETION')).toBe(true)
    expect(twoLetterWordsVolume.activities.slice(22, 25).every((activity) => activity.type === 'SEQUENTIAL_SPEAK')).toBe(true)
  })

  it('protects private answers and exposes only structured student controls', () => {
    for (const activity of twoLetterWordsVolume.activities) {
      const student = toStudentActivity(twoLetterWordsVolume, activity)
      expect(student).not.toHaveProperty('answer')
      expect(student).not.toHaveProperty('answerOptionId')
      expect(student).not.toHaveProperty('answerOptionIds')
      expect(student).not.toHaveProperty('acceptedAnswers')
    }
    const listening = toStudentActivity(twoLetterWordsVolume, twoLetterWordsVolume.activities[0])
    expect(listening.choices).toEqual([
      { id: 'we', label: 'WE' },
      { id: 'my', label: 'MY' },
      { id: 'no', label: 'NO' },
    ])
    expect(listening.spokenPrompt).toBe('MY')

    const sentence = toStudentActivity(twoLetterWordsVolume, twoLetterWordsVolume.activities[17])
    expect(sentence.spokenPrompt).toBe('This is my bag.')
  })

  it('defines two separately evaluated speaking steps for activities 23 through 25', () => {
    for (const activity of twoLetterWordsVolume.activities.slice(22)) {
      if (activity.type !== 'SEQUENTIAL_SPEAK') throw new Error('Expected sequential speaking')
      expect(activity.phrases).toHaveLength(2)
      expect(activity.acceptedAnswers).toHaveLength(2)
      expect(activity.acceptedAnswers.every((forms) => forms.length > 0)).toBe(true)
    }
  })
})
