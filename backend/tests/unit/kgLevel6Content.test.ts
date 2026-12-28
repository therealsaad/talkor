import { gradeLevel6Transcription, LEVEL6_LETTERS, LEVEL6_NARRATION } from '../../src/kg/level6-content'

describe('KG Level 6 vowel content', () => {
  it('keeps the exact sequential vowel set and narration', () => {
    expect(LEVEL6_LETTERS).toEqual(['A', 'E', 'I', 'O', 'U'])
    expect(Object.keys(LEVEL6_NARRATION)).toHaveLength(10)
  })

  it('grades only the requested vowel and preserves uncertain speech as unclear', () => {
    expect(gradeLevel6Transcription('the vowel A', 'A')).toBe('correct')
    expect(gradeLevel6Transcription('eye', 'I')).toBe('correct')
    expect(gradeLevel6Transcription('A', 'E')).toBe('incorrect')
    expect(gradeLevel6Transcription('A', 'A', true)).toBe('unclear')
  })
})

it.each(LEVEL6_LETTERS)("accepts joined labels for %s only when the transcript is certain", letter => {
  expect(gradeLevel6Transcription('The letter' + letter, letter)).toBe('correct')
  expect(gradeLevel6Transcription('Vowel' + letter, letter)).toBe('correct')
  expect(gradeLevel6Transcription('Letter' + letter, letter, true)).toBe('unclear')
  expect(gradeLevel6Transcription('Letter' + letter + ' or B', letter)).toBe('incorrect')
})
