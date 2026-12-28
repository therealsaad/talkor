import { expect, it } from '@jest/globals'
import {
  gradeLevel2Transcription,
  LEVEL2_LETTERS,
  LEVEL2_NARRATION,
} from '../../src/kg/level2-content'

it('keeps narration and accepted speech names specific to E–J', () => {
  expect(LEVEL2_LETTERS).toEqual(['E', 'F', 'G', 'H', 'I', 'J'])
  expect(Object.keys(LEVEL2_NARRATION)).toHaveLength(12)
  expect(gradeLevel2Transcription('E', 'E')).toBe('correct')
  expect(gradeLevel2Transcription('eff', 'F')).toBe('correct')
  expect(gradeLevel2Transcription('gee', 'G')).toBe('correct')
  expect(gradeLevel2Transcription('haitch', 'H')).toBe('correct')
  expect(gradeLevel2Transcription('eye', 'I')).toBe('correct')
  expect(gradeLevel2Transcription('jay', 'J')).toBe('correct')
  expect(gradeLevel2Transcription('kay', 'E')).toBe('incorrect')
  expect(gradeLevel2Transcription('', 'E')).toBe('unclear')
  expect(gradeLevel2Transcription('E', 'E', true)).toBe('unclear')
})

it('checks joined letter names without accepting a different target or uncertain recognition', () => {
  for (const letter of LEVEL2_LETTERS) {
    expect(gradeLevel2Transcription('Letter' + letter, letter)).toBe('correct')
    expect(gradeLevel2Transcription('Letter' + letter, letter, true)).toBe('unclear')
    expect(gradeLevel2Transcription('LetterB', letter)).toBe('incorrect')
    expect(gradeLevel2Transcription('', letter)).toBe('unclear')
  }
})

it.each(LEVEL2_LETTERS)("accepts joined labels for %s only when the transcript is certain", letter => {
  expect(gradeLevel2Transcription('The letter' + letter, letter)).toBe('correct')
  expect(gradeLevel2Transcription('Letter' + letter, letter, true)).toBe('unclear')
  expect(gradeLevel2Transcription('Letter' + letter + ' or B', letter)).toBe('incorrect')
})
