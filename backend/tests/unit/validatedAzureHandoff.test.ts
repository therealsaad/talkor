import { ValidatedAudioHandoff, type ValidatedAudioScope } from '../../src/services/validated-audio-handoff'
import type { VoiceStreamResult } from '../../src/providers/voice/VoiceProvider'

const scope: ValidatedAudioScope = { studentId: 'student-a', schoolId: 'school-a', authVisitHash: 'a'.repeat(64),
  sessionId: 'turn-a', activityId: 'activity-a', text: 'Glad means happy.', language: 'en-IN' }

function audio(bytes = 512, provider = 'azure-neerja'): VoiceStreamResult {
  return { provider, contentType: 'audio/mpeg', body: new ReadableStream<Uint8Array>({
    start(controller) { controller.enqueue(new Uint8Array(bytes)); controller.close() },
  }) }
}

describe('validated Azure handoff', () => {
  it('starts synthesis before playback and consumes the exact turn once', async () => {
    const synthesize = jest.fn(async (_scope: ValidatedAudioScope, _signal: AbortSignal) => audio())
    const handoff = new ValidatedAudioHandoff(synthesize)
    expect(handoff.prepare(scope)).toBe(true)
    expect(handoff.prepare(scope)).toBe(true)
    expect(synthesize).toHaveBeenCalledTimes(1)
    for (const different of [{ studentId: 'student-b' }, { authVisitHash: 'b'.repeat(64) },
      { schoolId: 'school-b' }, { text: 'different' }, { language: 'hi-IN' },
      { sessionId: 'turn-b' }, { activityId: 'activity-b' }]) {
      expect(await handoff.take({ ...scope, ...different })).toBeNull()
    }
    expect((await handoff.take(scope))?.bytes.length).toBe(512)
    expect(await handoff.take(scope)).toBeNull()
    expect(synthesize).toHaveBeenCalledTimes(1)
  })
  it('rejects empty or wrong-provider audio and does not return partial data', async () => {
    for (const value of [audio(0), audio(512, 'groq'), audio(2 * 1024 * 1024 + 1)]) {
      const handoff = new ValidatedAudioHandoff(async () => value)
      handoff.prepare(scope)
      expect(await handoff.take(scope)).toBeNull()
    }
  })
  it('aborts a cancelled session and cannot hand its audio to another turn', async () => {
    let signal: AbortSignal | undefined
    const handoff = new ValidatedAudioHandoff(async (_scope, s) => {
      signal = s
      return audio()
    })
    handoff.prepare(scope)
    handoff.cancelSession(scope.studentId, scope.sessionId)
    expect(signal?.aborted).toBe(true)
    expect(await handoff.take(scope)).toBeNull()
  })
  it('cleans up on disconnected playback request', async () => {
    const handoff = new ValidatedAudioHandoff(async () => audio())
    handoff.prepare(scope)
    const controller = new AbortController()
    controller.abort()
    expect(await handoff.take(scope, controller.signal)).toBeNull()
    expect(await handoff.take(scope)).toBeNull()
  })
})
