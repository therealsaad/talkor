import { Types } from 'mongoose'
import { ActivityAttempt } from '../../src/models/ActivityAttempt'
import { Conversation } from '../../src/models/Conversation'
import { MemoryService } from '../../src/services/memory.service'
import { summarizeLearningRecall, learningRecallGuidance } from '../../src/services/learning-recall'

const now = new Date('2026-12-07T00:00:00Z')
const daysAgo = (days: number) => new Date(now.getTime() - days * 86400000)
const summary = (attempts: Parameters<typeof summarizeLearningRecall>[0]['attempts'],
  conversations: Parameters<typeof summarizeLearningRecall>[0]['conversations'] = []) =>
  summarizeLearningRecall({ scope: 'ACTIVITY', attempts, conversations, now })

afterEach(() => jest.restoreAllMocks())

test('persisted recent difficulty, scaffold use, and spaced recall select advisory teaching', () => {
  expect(summary([]).advice).toBe('NO_HISTORY')
  expect(summary([{ correct: false }, { correct: false }]).advice).toBe('MODEL_AGAIN')
  expect(summary([{ correct: true, hintsUsed: 1 }]).advice).toBe('GUIDED_PRACTICE')
  expect(summary([{ correct: true, submittedAt: daysAgo(8) }]).advice).toBe('REVISIT')
  expect(summary([{ correct: true, submittedAt: daysAgo(1) }]).advice).toBe('CONTINUE')
  expect(learningRecallGuidance(summary([]))).toContain('not mastery')
})

test('bounded and deduplicated observations do not manufacture mastery or expose text', () => {
  const result = summary(Array.from({ length: 20 }, () => ({ correct: false })), [
    { skillEvidence: [{ turn: 1, support: 'SUPPORTED' }, { turn: 1, support: 'SUPPORTED' },
      { turn: 2, support: 'INDEPENDENT' }, { turn: 0, support: 'INDEPENDENT' }] },
  ])
  expect(result).toMatchObject({ attempts: 8, recordedDifficulties: 8,
    supportedObservations: 1, independentObservations: 1, daysSinceAttempt: null })
  expect(JSON.stringify(result)).not.toMatch(/studentId|transcript|score|utterance/)
})

test.each([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10])('grade %i shares authorized ID-scoped read contract', async (_grade) => {
  const ids = Object.fromEntries(['studentId', 'classId', 'levelId', 'lessonId', 'activityId']
    .map(key => [key, new Types.ObjectId().toString()])) as {
      studentId: string; classId: string; levelId: string; lessonId: string; activityId: string
    }
  const attemptSelect = jest.fn(() => ({ lean: jest.fn().mockResolvedValue([{ correct: false }]) }))
  const conversationSelect = jest.fn(() => ({ lean: jest.fn().mockResolvedValue([]) }))
  const attemptFind = jest.spyOn(ActivityAttempt, 'find').mockReturnValue({
    sort: () => ({ limit: () => ({ select: attemptSelect }) }),
  } as never)
  const conversationFind = jest.spyOn(Conversation, 'find').mockReturnValue({
    sort: () => ({ limit: () => ({ select: conversationSelect }) }),
  } as never)
  expect(await MemoryService.scopedLearningRecall(ids)).toMatchObject({ scope: 'ACTIVITY', advice: 'GUIDED_PRACTICE' })
  expect(attemptFind).toHaveBeenCalledWith(ids)
  expect(conversationFind).toHaveBeenCalledWith({ studentId: ids.studentId, lessonId: ids.lessonId,
    activityId: ids.activityId, status: 'COMPLETED', mode: { $in: ['LESSON', 'PRACTICE'] } })
  expect(attemptSelect).toHaveBeenCalledWith('correct hintsUsed submittedAt -_id')
  expect(conversationSelect).toHaveBeenCalledWith('skillEvidence.support skillEvidence.turn -_id')
})
