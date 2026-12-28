jest.mock('../../src/models/VoiceSession', () => ({ VoiceSession: { findOne: jest.fn(), updateOne: jest.fn() } }))
jest.mock('../../src/models/Conversation', () => ({ Conversation: { updateOne: jest.fn() } }))
jest.mock('../../src/services/curriculum-access.service', () => ({ CurriculumAccessService: { assertActivity: jest.fn() } }))
jest.mock('../../src/services/progress.service', () => ({ ProgressService: { submitAttempt: jest.fn() } }))
import { VoiceService } from '../../src/services/voice.service'
import { VoiceSession } from '../../src/models/VoiceSession'
import { CurriculumAccessService } from '../../src/services/curriculum-access.service'
import { ProgressService } from '../../src/services/progress.service'
import { PythonVoiceProvider } from '../../src/providers/voice/PythonVoiceProvider'
import { env } from '../../src/config/env'
import { AzureVoiceProvider } from '../../src/providers/voice/AzureVoiceProvider'
import { S3Service } from '../../src/services/S3Service'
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

describe('Class 2 reviewed narration and live voice routing', () => {
  const key = 'class-02/level-01/v1/welcome.wav'
  const options = { studentId, activityId, purpose: 'LESSON' as const }
  const approvedAccess = (audioKey = key, draft = false) => ({
    activity: { activityKey: 'class2-l01-v1-welcome-feeling',
      content: { audioKey },
      metadata: { narrationReviewStatus: 'approved', reviewedNarrationText: text } },
    isClass2DraftAcceptance: draft,
  })
  afterEach(() => jest.restoreAllMocks())

  test('reviewed fixed narration uses its immutable Priya/S3 clip, not Azure', async () => {
    ;(CurriculumAccessService.assertActivity as jest.Mock).mockResolvedValue(approvedAccess())
    const s3 = jest.spyOn(S3Service, 'getAudio').mockResolvedValue(Buffer.from('audio-fixture'))
    const azure = jest.spyOn(AzureVoiceProvider.prototype, 'synthesizeStream').mockRejectedValue(new Error('Unexpected provider call'))
    await expect(VoiceService.streamSynthesize(text, options)).resolves.toMatchObject({
      provider: 'ai4bharat-s3', contentType: 'audio/wav',
    })
    expect(s3).toHaveBeenCalledWith(key)
    expect(azure).not.toHaveBeenCalled()
  })

  test('missing Priya clip cannot fall back to paid Azure narration', async () => {
    ;(CurriculumAccessService.assertActivity as jest.Mock).mockResolvedValue(approvedAccess())
    jest.spyOn(S3Service, 'getAudio').mockResolvedValue(null)
    const azure = jest.spyOn(AzureVoiceProvider.prototype, 'synthesizeStream').mockRejectedValue(new Error('Unexpected provider call'))
    await expect(VoiceService.streamSynthesize(text, options)).rejects.toBeTruthy()
    expect(azure).not.toHaveBeenCalled()
  })

  test('a different grade or draft cannot use the fixed audio route', async () => {
    const s3 = jest.spyOn(S3Service, 'getAudio').mockResolvedValue(null)
    const azure = jest.spyOn(AzureVoiceProvider.prototype, 'synthesizeStream').mockRejectedValue(new Error('Unexpected provider call'))
    for (const access of [approvedAccess('class-01/level-01/v1/welcome.wav'), approvedAccess(key, true)]) {
      ;(CurriculumAccessService.assertActivity as jest.Mock).mockResolvedValue(access)
      await expect(VoiceService.streamSynthesize(text, options)).rejects.toBeTruthy()
    }
    expect(s3).not.toHaveBeenCalled()
    expect(azure).not.toHaveBeenCalled()
  })

  test('live authorized Class 2 feedback uses Azure, not fixed narration', async () => {
    ;(CurriculumAccessService.assertActivity as jest.Mock).mockResolvedValue(approvedAccess())
    const s3 = jest.spyOn(S3Service, 'getAudio').mockResolvedValue(null)
    const azure = jest.spyOn(AzureVoiceProvider.prototype, 'synthesizeStream').mockResolvedValue({
      provider: 'azure', contentType: 'audio/mpeg',
      body: new ReadableStream<Uint8Array>({ start(controller) { controller.close() } }),
    })
    await expect(VoiceService.streamSynthesize(text, { ...options, purpose: 'CONVERSATION', language: 'mr-IN' })).resolves.toMatchObject({ provider: 'azure' })
    expect(azure).toHaveBeenCalledWith(text, { conversation: true, class1Lesson: true, language: 'mr-IN' })
    expect(s3).not.toHaveBeenCalled()
  })

  test('draft feedback cannot trigger Azure through the dynamic route', async () => {
    ;(CurriculumAccessService.assertActivity as jest.Mock).mockResolvedValue(approvedAccess(key, true))
    const azure = jest.spyOn(AzureVoiceProvider.prototype, 'synthesizeStream').mockRejectedValue(new Error('Unexpected provider call'))
    await expect(VoiceService.streamSynthesize(text, { ...options, purpose: 'CONVERSATION' })).rejects.toBeTruthy()
    expect(azure).not.toHaveBeenCalled()
  })
})

describe('isolated Class 2 voice rehearsal', () => {
  const originalFlag = process.env.CLASS2_LOCAL_REAL_VOICE
  const originalEnv = process.env.NODE_ENV
  const originalUrl = env.aiServiceUrl
  const originalVoice = env.ttsVoiceId
  beforeEach(() => {
    process.env.NODE_ENV = 'development'
    process.env.CLASS2_LOCAL_REAL_VOICE = 'true'
    env.aiServiceUrl = 'http://127.0.0.1:8001'
    env.ttsVoiceId = 'talkora-priya-v7-female-teacher'
  })
  afterEach(() => {
    if (originalFlag === undefined) delete process.env.CLASS2_LOCAL_REAL_VOICE
    else process.env.CLASS2_LOCAL_REAL_VOICE = originalFlag
    if (originalEnv === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = originalEnv
    env.aiServiceUrl = originalUrl
    env.ttsVoiceId = originalVoice
    jest.restoreAllMocks()
  })
  test('only exact authorized draft narration can use the local verified Priya voice', async () => {
    const key = 'class2-l01-v1-welcome-feeling'
    const fixed = 'Welcome. How are you?'
    ;(CurriculumAccessService.assertActivity as jest.Mock).mockResolvedValue({
      activity: { activityKey: key },
      isClass2DraftAcceptance: true,
      class2DraftContract: { chapterIntroduction: 'Welcome.', activities: [{ key, prompt: 'How are you?' }] },
    })
    const priya = jest.spyOn(PythonVoiceProvider.prototype, 'synthesizeStream').mockResolvedValue({
      provider: 'python-priya', contentType: 'audio/wav',
      body: new ReadableStream<Uint8Array>({ start(controller) { controller.close() } }),
      metadata: { 'x-talkora-voice-id': env.ttsVoiceId },
    })
    const options = { studentId, activityId, purpose: 'LESSON' as const }
    await expect(VoiceService.streamSynthesize('Unbound text', options)).rejects.toBeTruthy()
    expect(priya).not.toHaveBeenCalled()
    await expect(VoiceService.streamSynthesize(fixed, options)).resolves.toMatchObject({ provider: 'python-priya' })
    expect(priya).toHaveBeenCalledWith(fixed)
  })
})


describe('opt-in validated Qwen support audio', () => {
  const previous = { handoff: process.env.TALKORA_VALIDATED_AZURE_HANDOFF_ENABLED,
    brain: process.env.CLASS2_SHARED_BRAIN_ENABLED }
  const support = {
    _id: sessionId, studentId, activityId, status: 'completed', transcript: 'What does glad mean?',
    metadata: { class2DraftAcceptance: false, responseKind: 'ai-generated', detectedLanguage: 'en-IN' },
    aiResponse: { message: 'Glad means happy.', followUpQuestion: null, teachingSource: 'AI',
      activityComplete: false, conversation: { id: 'c20000000000000000000007', complete: false } },
  }
  beforeEach(() => {
    process.env.TALKORA_VALIDATED_AZURE_HANDOFF_ENABLED = 'true'
    process.env.CLASS2_SHARED_BRAIN_ENABLED = 'true'
    ;(CurriculumAccessService.assertActivity as jest.Mock).mockResolvedValue({
      studentGrade: 2, activity: { activityKey: 'class2-l01-v1-welcome-feeling' }, isClass2DraftAcceptance: false,
    })
    ;(VoiceSession.findOne as jest.Mock).mockResolvedValue(support)
  })
  afterEach(() => {
    if (previous.handoff === undefined) delete process.env.TALKORA_VALIDATED_AZURE_HANDOFF_ENABLED
    else process.env.TALKORA_VALIDATED_AZURE_HANDOFF_ENABLED = previous.handoff
    if (previous.brain === undefined) delete process.env.CLASS2_SHARED_BRAIN_ENABLED
    else process.env.CLASS2_SHARED_BRAIN_ENABLED = previous.brain
    jest.restoreAllMocks()
  })
  test('starts only authoritative saved support, then reuses it for matching playback without awarding progress', async () => {
    const azure = jest.spyOn(AzureVoiceProvider.prototype, 'synthesizeStream').mockResolvedValue({
      provider: 'azure-neerja', contentType: 'audio/mpeg',
      body: new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new Uint8Array(512)); c.close() } }),
    })
    const session = support as unknown as Parameters<typeof VoiceService.prepareValidatedTeacherAudio>[1]
    expect(await VoiceService.prepareValidatedTeacherAudio(studentId, session, visit)).toBe(true)
    expect(azure).toHaveBeenCalledTimes(1)
    const output = await VoiceService.streamSynthesize('browser-supplied text is ignored', {
      ...visit, studentId, activityId, teacherSessionId: sessionId, purpose: 'CONVERSATION',
    })
    expect(output.provider).toBe('azure-neerja')
    expect(azure).toHaveBeenCalledWith('Glad means happy.', expect.objectContaining({ progressive: true }))
    expect(azure).toHaveBeenCalledTimes(1)
    await expect(VoiceService.acknowledgeTeacherAudio(studentId, sessionId,
      output.metadata?.['X-Lesson-Audio-Receipt'], visit)).rejects.toBeTruthy()
    expect(ProgressService.submitAttempt).not.toHaveBeenCalled()
  })
  test('disabled, unvalidated, deterministic and wrong-owner responses do not prefetch', async () => {
    const azure = jest.spyOn(AzureVoiceProvider.prototype, 'synthesizeStream').mockRejectedValue(new Error('Unexpected'))
    type Session = Parameters<typeof VoiceService.prepareValidatedTeacherAudio>[1]
    for (const invalid of [
      { ...support, studentId: 'other' },
      { ...support, aiResponse: { ...support.aiResponse, activityComplete: true } },
      { ...support, aiResponse: { ...support.aiResponse, message: 'x'.repeat(241) } },
      { ...support, aiResponse: { ...support.aiResponse, teachingSource: 'DETERMINISTIC' } },
    ]) expect(await VoiceService.prepareValidatedTeacherAudio(studentId, invalid as unknown as Session, visit)).toBe(false)
    process.env.TALKORA_VALIDATED_AZURE_HANDOFF_ENABLED = 'false'
    expect(await VoiceService.prepareValidatedTeacherAudio(studentId, support as unknown as Session, visit)).toBe(false)
    expect(azure).not.toHaveBeenCalled()
  })
})


test('progressive support negotiation does not bypass the signed final audio contract', async () => {
  const previous = process.env.TALKORA_PROGRESSIVE_SUPPORT_ENABLED
  process.env.TALKORA_PROGRESSIVE_SUPPORT_ENABLED = 'true'
  const azure = jest.spyOn(AzureVoiceProvider.prototype, 'synthesizeStream').mockResolvedValue({
    provider: 'azure-neerja', contentType: 'audio/mpeg',
    body: new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new Uint8Array(512)); c.close() } }),
  })
  const progressive = jest.spyOn(AzureVoiceProvider.prototype, 'openSupportStream')
  try {
    const result = await VoiceService.streamSynthesize(text, { ...visit, studentId, activityId,
      teacherSessionId: sessionId, progressiveSupport: true, purpose: 'CONVERSATION' })
    expect(result.contentType).toBe('audio/mpeg')
    expect(result.metadata?.['X-Lesson-Audio-Receipt']).toBeTruthy()
    expect(progressive).not.toHaveBeenCalled()
    expect(azure).toHaveBeenCalledTimes(1)
  } finally {
    if (previous === undefined) delete process.env.TALKORA_PROGRESSIVE_SUPPORT_ENABLED
    else process.env.TALKORA_PROGRESSIVE_SUPPORT_ENABLED = previous
    jest.restoreAllMocks()
  }
})
