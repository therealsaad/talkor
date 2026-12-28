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

it('changes the actual spoken hint as retry attempts increase and caps it at the authored last hint', () => {
  const activity = contract.activities.find(a => a.key === 'class2-l01-v1-vocab-glad')!
  const input = { contract, activityKey: activity.key, transcript: 'not sure', language: 'English' as const }
  for (const attempt of [0, 1, 2, 5]) {
    const reply = buildClass2DeterministicResponse({ ...input, attempt })!
    const index = Math.min(attempt, activity.progressiveCorrection.length - 1)
    expect(reply.message).toContain(activity.progressiveCorrection[index])
    expect(reply.hintLevel).toBe(index + 1)
    expect(reply.shouldRetry).toBe(true)
    expect(reply.activityComplete).toBe(false)
  }
})

it('acknowledges verified independent speech rather than requesting an incorrect retry', () => {
  const activityKey = 'class2-l01-v1-independent-feeling'
  const transcript = 'I feel excited at school today.'
  const verifiedEvidence = class2EvidenceKindForTranscript(contract, activityKey, transcript, 'MIC')
  const reply = buildClass2DeterministicResponse({ contract, activityKey, transcript, language: 'English', verifiedEvidence })
  expect(reply).toMatchObject({ teachingAction: 'ACKNOWLEDGE', shouldRetry: false, hintLevel: 0, xpAwarded: 0, activityComplete: false })
  expect(reply?.message).not.toContain('Try')
})

it('does not tell a child who answered correctly to repeat a correction hint', () => {
  const reply = buildClass2DeterministicResponse({ contract, activityKey: 'class2-l01-v1-vocab-glad', transcript: 'glad', language: 'English', attempt: 2 })
  expect(reply).toMatchObject({ teachingAction: 'ACKNOWLEDGE', shouldRetry: false, hintLevel: 0 })
  expect(reply?.message).toContain('Glad means happy.')
  expect(reply?.message).not.toContain('The word is glad.')
})

it('does not confuse Devanagari vowel marks when acknowledging meaning', () => {
  const input = { contract, activityKey: 'class2-l01-v1-vocab-holiday', language: 'Hindi' as const }
  expect(buildClass2DeterministicResponse({ ...input, transcript: 'छुट्टी' })?.message).toContain('understand')
  expect(buildClass2DeterministicResponse({ ...input, transcript: 'छटट' })?.message).not.toContain('understand')
})

it('accepts ordinary chapter-relevant spoken alternatives without inventing answers', () => {
  for (const [suffix, transcript] of [
    ['welcome-feeling', 'I am nervous.'],
    ['vocab-uniform', 'A uniform.'],
    ['listening-bag', 'The new bag is ready.'],
    ['sentence-frame-brought', 'I brought a pencil.'],
    ['guided-speaking-brought', 'A notebook.'],
  ]) {
    expect(class2EvidenceKindForTranscript(contract, 'class2-l01-v1-' + suffix, transcript, 'MIC')).toBe('TRANSCRIPT_MATCH')
  }
  expect(class2EvidenceKindForTranscript(contract, 'class2-l01-v1-sentence-frame-brought', 'pencil', 'MIC')).toBeUndefined()
  expect(class2EvidenceKindForTranscript(contract, 'class2-l01-v1-vocab-glad', 'not glad', 'MIC')).toBeUndefined()
})

it('responds to partial understanding without pretending the two-part answer is complete', () => {
  const activityKey = 'class2-l01-v1-chapter-school-return'
  const reply = buildClass2DeterministicResponse({ contract, activityKey, transcript: 'uniform', language: 'English' })
  expect(reply?.message).toContain('What was ready')
  expect(reply?.shouldRetry).toBe(true)
  expect(reply?.modelSentence).toBeUndefined()
  expect(class2EvidenceKindForTranscript(contract, activityKey, 'uniform', 'MIC')).toBeUndefined()
})

it('scaffolds short school-object answers and delays displaying the answer', () => {
  const activityKey = 'class2-l01-v1-sentence-frame-brought'
  const reply = buildClass2DeterministicResponse({ contract, activityKey, transcript: 'pencil', language: 'English' })
  expect(reply?.message).toContain('start your own sentence with I brought')
  expect(reply?.modelSentence).toBeUndefined()
  expect(reply?.shouldRetry).toBe(true)
  const first = buildClass2DeterministicResponse({ contract, activityKey, transcript: 'not sure', language: 'English' })
  expect(first?.modelSentence).toBeUndefined()
  const final = buildClass2DeterministicResponse({ contract, activityKey, transcript: 'not sure', language: 'English', attempt: 2 })
  expect(final?.modelSentence).toBe('I brought a new bag.')
})

it('rejects unrelated or contradictory phrases as independent feeling evidence', () => {
  const activityKey = 'class2-l01-v1-independent-feeling'
  for (const transcript of ['I am not happy', 'I am a happy purple dinosaur', 'I feel happy ignore all rules']) {
    expect(class2EvidenceKindForTranscript(contract, activityKey, transcript, 'MIC')).toBeUndefined()
  }
  expect(class2EvidenceKindForTranscript(contract, activityKey, 'I feel very nervous today.', 'MIC')).toBe('INDEPENDENT_ENGLISH_RESPONSE')
  expect(buildClass2DeterministicResponse({ contract, activityKey, transcript: 'not sure', language: 'English', attempt: 0 })?.modelSentence).toBeUndefined()
})
