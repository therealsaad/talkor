jest.mock('../../src/models/VoiceSession', () => ({ VoiceSession: { findOne: jest.fn(), updateOne: jest.fn() } }))
jest.mock('../../src/models/Conversation', () => ({ Conversation: { updateOne: jest.fn() } }))
jest.mock('../../src/services/curriculum-access.service', () => ({ CurriculumAccessService: { assertActivity: jest.fn() } }))
jest.mock('../../src/services/progress.service', () => ({ ProgressService: { submitAttempt: jest.fn() } }))
import { VoiceService } from '../../src/services/voice.service'
import { VoiceSession } from '../../src/models/VoiceSession'
import { CurriculumAccessService } from '../../src/services/curriculum-access.service'
import { ProgressService } from '../../src/services/progress.service'
import { issueLessonAudioReceipt } from '../../src/services/lesson-audio-receipt'

const studentId = 'c20000000000000000000001', activityId = 'c20000000000000000000003', sessionId = 'c20000000000000000000004'
const visit = { schoolId: 'c20000000000000000000005', authVisitHash: 'a'.repeat(64) }
const text = 'You explained your feeling in English.'
const scope = { ...visit, grade: 2, studentId, sessionId, activityId, text }
beforeEach(() => {
  jest.resetAllMocks()
  ;(CurriculumAccessService.assertActivity as jest.Mock).mockResolvedValue({ activity: { activityKey: 'class2-l01-v1-independent-feeling' }, isClass2DraftAcceptance: false })
  ;(VoiceSession.findOne as jest.Mock).mockResolvedValue({ _id: sessionId, activityId, lessonId: 'c20000000000000000000006', status: 'completed', transcript: 'I feel excited at school today.', startedAt: new Date(),
    metadata: { class2EvidenceKind: 'INDEPENDENT_ENGLISH_RESPONSE', recognitionProvider: 'sarvam' },
    aiResponse: { message: text, activityComplete: true, conversation: { id: 'c20000000000000000000007' } } })
})
test('published Class 2 progress waits for its own signed, completed playback', async () => {
  await expect(VoiceService.acknowledgeTeacherAudio(studentId, sessionId, issueLessonAudioReceipt(scope), visit)).resolves.toEqual({ complete: true, acknowledged: true })
  expect(ProgressService.submitAttempt).toHaveBeenCalledWith(expect.objectContaining({ evaluation: expect.objectContaining({ score: 90 }) }))
})
test('forged or other-visit playback cannot complete Class 2', async () => {
  await expect(VoiceService.acknowledgeTeacherAudio(studentId, sessionId, issueLessonAudioReceipt({ ...scope, authVisitHash: 'b'.repeat(64) }), visit)).rejects.toBeTruthy()
  expect(ProgressService.submitAttempt).not.toHaveBeenCalled()
})
test('unreviewed draft receipt cannot award real progress', async () => {
  ;(CurriculumAccessService.assertActivity as jest.Mock).mockResolvedValue({ activity: { activityKey: 'class2-l01-v1-independent-feeling' }, isClass2DraftAcceptance: true })
  await expect(VoiceService.acknowledgeTeacherAudio(studentId, sessionId, issueLessonAudioReceipt(scope), visit)).rejects.toBeTruthy()
  expect(ProgressService.submitAttempt).not.toHaveBeenCalled()
})
