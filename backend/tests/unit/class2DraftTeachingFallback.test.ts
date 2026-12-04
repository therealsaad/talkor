import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { class2LessonContractSchema } from '../../src/schemas/class2-lesson.schema'
import { buildClass2DeterministicResponse, class2EvidenceKindForTranscript } from '../../src/services/class2-deterministic-teaching'

const contract = class2LessonContractSchema.parse(JSON.parse(readFileSync(
  resolve(__dirname, '../../../artifacts/class2-education-quality/g02-l01-contract-draft.json'),
  'utf8',
)))

it('gives a bounded Hindi draft hint for an unrecognized local answer without completing or scoring it', () => {
  const response = buildClass2DeterministicResponse({
    contract,
    activityKey: 'class2-l01-v1-vocab-holiday',
    transcript: 'a completely different answer',
    language: 'Hindi',
  })

  expect(response).toMatchObject({
    emotion: 'hinting',
    responseQuality: 'ADEQUATE',
    teachingAction: 'GIVE_HINT',
    activityComplete: false,
    shouldRetry: true,
    xpAwarded: 0,
    teachingSource: 'DETERMINISTIC',
  })
  expect(response?.message).toContain('छुट्टी')
  expect(response?.message.length).toBeLessThanOrEqual(240)
  expect(response).not.toHaveProperty('evaluation')
})

it('does not treat arbitrary words or an authored repeated model as independent English', () => {
  const key = 'class2-l01-v1-independent-feeling'
  expect(class2EvidenceKindForTranscript(contract, key, 'purple dinosaur', 'MIC')).toBeUndefined()
  expect(class2EvidenceKindForTranscript(contract, key, contract.activities.find(a => a.key === key)!.expectedAnswers[0], 'MIC')).toBeUndefined()
  expect(class2EvidenceKindForTranscript(contract, key, 'I feel excited at school today.', 'MIC')).toBe('INDEPENDENT_ENGLISH_RESPONSE')
  expect(class2EvidenceKindForTranscript(contract, key, 'I feel excited at school today.', 'TEXT')).toBeUndefined()
})

it('recognizes a Hindi concept and models its English word without awarding independent evidence', () => {
  const response = buildClass2DeterministicResponse({ contract, activityKey: 'class2-l01-v1-vocab-glad', transcript: 'खुश', language: 'Hindi' })
  expect(response?.message).toContain('understand')
  expect(response?.message).toContain('glad')
  expect(response?.activityComplete).toBe(false)
  expect(response?.xpAwarded).toBe(0)
})
