import { projectSharedGroundedContext } from '../../src/services/shared-grounded-context'
import { generateSharedSupport } from '../../src/providers/ai/shared-grounded-coach'
import type { MissJulieContext } from '../../src/providers/ai/AIProvider'

function fixture(grade: number, levelNumber: number) {
  const lessonKey = `g${String(grade).padStart(2,'0')}-l${String(levelNumber).padStart(2,'0')}`
  return { grade, levelNumber, classMatches: true, levelStatus: 'active', availability: 'PUBLISHED',
    lessonStatus: 'active', activityStatus: 'active', activityKey: 'support-example', revision: 'v1',
    aiEnabled: true, activityType: 'CONVERSATION', stage: 'WARM_UP', conversationMode: 'OPEN',
    teacherQuestion: 'What does glad mean?', metadata: { version: 1, grade, lessonKey,
      activityKey: 'support-example', revision: 'v1', reviewStatus: 'approved', supportOnly: true,
      sourceStatus: 'original', sourceIdentity: null, objectives: ['Understand glad.'],
      introduction: 'Glad means happy.', listeningInput: null, question: 'What does glad mean?',
      hints: { en: 'Think of a happy feeling.', hi: null, mr: null } } }
}

test.each(Array.from({ length: 110 }, (_, i) => [Math.floor(i / 10), i % 10 + 1]))(
  'grade %i level %i uses the same reviewed support projection', (grade, level) => {
    const f = fixture(grade, level)
    expect(projectSharedGroundedContext(f)).toMatchObject({ grade, lessonKey: f.metadata.lessonKey })
  })

test('rejects drafts, wrong identity, assessments and private extra fields', () => {
  const f = fixture(4, 2)
  for (const change of [{ classMatches: false }, { lessonStatus: 'draft' }, { availability: 'UPCOMING' },
    { activityType: 'MCQ' }, { stage: 'FINAL_TALK' }, { revision: 'v2' }, { teacherQuestion: 'Different question' },
    { metadata: { ...f.metadata, reviewStatus: 'draft' } }, { metadata: { ...f.metadata, answer: 'private' } }]) {
    expect(projectSharedGroundedContext({ ...f, ...change })).toBeUndefined()
  }
})

test('shared provider transmits minimal authorized packet, not learner identity or score', async () => {
  const saved = { ...process.env }
  const packet = projectSharedGroundedContext(fixture(4, 2))!
  process.env.TALKORA_SHARED_BRAIN_ENABLED = 'true'
  process.env.TALKORA_SHARED_BRAIN_LEVELS = packet.lessonKey
  process.env.TALKORA_SERVICE_KEY = 'a'.repeat(32)
  const call = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
    message: 'Glad means happy.', activityComplete: false, xpAwarded: 100, memoryUpdates: ['bad'],
  })))
  try {
    const context = { grade: 4, studentName: 'private-name', memoryFacts: ['private-memory'],
      studentMessage: 'What is glad?', sharedContext: packet } as MissJulieContext
    expect(await generateSharedSupport(context)).toMatchObject({ activityComplete: false, xpAwarded: 0, memoryUpdates: [] })
    const sent = JSON.parse(String(call.mock.calls[0][1]?.body))
    expect(sent.levelId).toBe('g04-l02')
    expect(JSON.stringify(sent)).not.toMatch(/private-name|private-memory/)
    process.env.TALKORA_SHARED_BRAIN_LEVELS = 'g04-l01'
    await expect(generateSharedSupport(context)).rejects.toThrow()
    expect(call).toHaveBeenCalledTimes(1)
  } finally {
    process.env = saved
    call.mockRestore()
  }
})
