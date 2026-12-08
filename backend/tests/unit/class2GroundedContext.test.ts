import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { class2LessonContractSchema } from '../../src/schemas/class2-lesson.schema'
import { buildClass2GroundedContext } from '../../src/services/class2-grounded-context'
import { QwenProvider } from '../../src/providers/ai/QwenProvider'
import type { MissJulieContext } from '../../src/providers/ai/AIProvider'

const contract = class2LessonContractSchema.parse(JSON.parse(readFileSync(
  resolve(__dirname, '../../../artifacts/class2-education-quality/g02-l01-contract-draft.json'), 'utf8',
)))
const packet = buildClass2GroundedContext({ contract, activityKey: 'class2-l01-v1-vocab-glad',
  attempts: 2, supported: 1, independent: 0 })!

test('projects only authorized current objective and bounded learner state', () => {
  const activity = contract.activities.find(a => a.key === packet.activityKey)!
  expect(packet.objectives).toEqual(activity.objectiveIndexes.map(i => contract.objectives[i]))
  expect(packet.question).toBe(activity.prompt)
  expect(packet.learner).toEqual({ attempts: 2, supported: 1, independent: 0 })
  expect(packet.strategy).toBe('RETEACH')
  expect(packet).not.toHaveProperty('expectedAnswers')
  expect(buildClass2GroundedContext({ contract, activityKey: 'class2-l01-v1-independent-feeling',
    attempts: 0, supported: 0, independent: 0 })).toBeUndefined()
})

test('shared brain sends no identity/history and never accepts model progress', async () => {
  const saved = global.fetch
  const enabled = process.env.CLASS2_SHARED_BRAIN_ENABLED
  const key = process.env.TALKORA_SERVICE_KEY
  process.env.CLASS2_SHARED_BRAIN_ENABLED = 'true'
  process.env.TALKORA_SERVICE_KEY = 'test-only-' + 'a'.repeat(32)
  const mock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({
    message: 'Glad means happy.', activityComplete: false, xpAwarded: 999, memoryUpdates: ['bad'] }) })
  global.fetch = mock
  const context: MissJulieContext = { grade: 2, levelId: 'g02-l01', studentName: 'Private',
    levelTitle: 'Holidays Are Over', lessonTitle: 'Holidays Are Over', studentMessage: 'खुश',
    recentMistakes: ['private'], memoryFacts: ['private'], conversationHistory: ['private'],
    promptContext: 'speaking', preferredExplanationLanguage: 'Hindi', class2Context: packet }
  try {
    const response = await new QwenProvider().generate(context)
    expect(mock.mock.calls[0][0]).toBe('http://127.0.0.1:8002/v1/brain/respond')
    const sent = JSON.parse(mock.mock.calls[0][1].body)
    expect(sent.class2Context).toEqual(packet)
    expect(sent.preferredExplanationLanguage).toBe('Hindi')
    expect(JSON.stringify(sent)).not.toMatch(/private/i)
    expect(response).toMatchObject({ xpAwarded: 0, activityComplete: false, memoryUpdates: [] })
    mock.mockResolvedValueOnce({ ok: false })
    await expect(new QwenProvider().generate(context)).rejects.toThrow()
    expect(mock).toHaveBeenCalledTimes(2)
    await expect(new QwenProvider().generate({ ...context, class2Context: undefined })).rejects.toThrow()
    expect(mock).toHaveBeenCalledTimes(2)
  } finally {
    global.fetch = saved
    if (enabled === undefined) delete process.env.CLASS2_SHARED_BRAIN_ENABLED; else process.env.CLASS2_SHARED_BRAIN_ENABLED = enabled
    if (key === undefined) delete process.env.TALKORA_SERVICE_KEY; else process.env.TALKORA_SERVICE_KEY = key
  }
})

test('only a verified approved contract projects book edition and printed-page scope', () => {
  expect(packet.sourceIdentity).toBeUndefined()
  // Synthetic assertions for this unit test only; not curriculum approval.
  const reviewed = { ...contract, reviewStatus: 'approved' as const,
    source: { ...contract.source, status: 'verified' as const,
      book: 'Synthetic English book', edition: 'test-only', chapter: '1.1',
      pageStart: 1, pageEnd: 2, reviewedByRole: 'teacher' as const,
      reviewedAt: '2026-01-01T00:00:00Z' } }
  const input = { contract: reviewed, activityKey: packet.activityKey, attempts: 1,
    supported: 0, independent: 0 }
  expect(buildClass2GroundedContext(input)?.sourceIdentity).toEqual({
    book: 'Synthetic English book', edition: 'test-only', chapter: '1.1',
    printedPageStart: 1, printedPageEnd: 2,
  })
  expect(buildClass2GroundedContext({ ...input, contract: { ...reviewed,
    source: { ...reviewed.source, pageEnd: null } } })?.sourceIdentity).toBeUndefined()
  expect(buildClass2GroundedContext({ ...input, contract: { ...reviewed,
    source: { ...reviewed.source, pageStart: 3 } } })?.sourceIdentity).toBeUndefined()
  expect(buildClass2GroundedContext({ ...input, contract: { ...reviewed,
    reviewStatus: 'draft' } })?.sourceIdentity).toBeUndefined()
})

test('structured historical recall stays out of drafts and independent checks', () => {
  const recall = { version: 1 as const, scope: 'ACTIVITY' as const, attempts: 2,
    recordedDifficulties: 2, attemptsWithHints: 1, supportedObservations: 1,
    independentObservations: 0, daysSinceAttempt: 8, advice: 'MODEL_AGAIN' as const }
  const input = { contract, activityKey: packet.activityKey, attempts: 0,
    supported: 0, independent: 0, learningRecall: recall }
  expect(buildClass2GroundedContext(input)?.learningRecall).toBeUndefined()
  const approved = { ...contract, reviewStatus: 'approved' as const, source: {
    ...contract.source, status: 'verified' as const, reviewedByRole: 'teacher' as const,
    reviewedAt: '2026-01-01T00:00:00Z',
  } }
  expect(buildClass2GroundedContext({ ...input, contract: approved })?.learningRecall).toEqual(recall)
  expect(buildClass2GroundedContext({ ...input, contract: approved,
    activityKey: 'class2-l01-v1-independent-feeling' })).toBeUndefined()
  expect(buildClass2GroundedContext({ ...input, contract: approved,
    learningRecall: { ...recall, scope: 'LESSON' } })?.learningRecall).toBeUndefined()
})
