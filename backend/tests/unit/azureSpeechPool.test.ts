import { AzureSpeechPool, type SpeechSdk } from '../../src/providers/voice/azure-speech-pool'

const settings = { key: 'test-only', region: 'centralindia', format: 'audio-24khz-48kbitrate-mono-mp3' }

function fixture() {
  const created: FakeSynth[] = []
  let failConnection = false
  class FakeSynth {
    synthesizing?: (_sender: unknown, event: { result: { reason: number; audioData: ArrayBuffer } }) => void
    done?: (result: { reason: number; audioData: ArrayBuffer }) => void
    error?: (message: string) => void
    texts: string[] = []
    close = jest.fn()
    constructor() { created.push(this) }
    speakSsmlAsync(text: string, done: NonNullable<FakeSynth['done']>, error: NonNullable<FakeSynth['error']>) {
      this.texts.push(text); this.done = done; this.error = error
    }
    complete(size = 512, reason = 1) {
      const value = { audioData: new ArrayBuffer(size), reason }
      this.synthesizing?.(this, { result: value })
      this.done?.(value)
    }
  }
  const connections: Array<{ connected?: () => void; disconnected?: () => void; close: jest.Mock }> = []
  const sdk = {
    SpeechConfig: { fromSubscription: () => ({ speechSynthesisOutputFormat: 0 }) },
    SpeechSynthesisOutputFormat: { Audio24Khz48KBitRateMonoMp3: 6 },
    ResultReason: { SynthesizingAudioCompleted: 1 },
    SpeechSynthesizer: FakeSynth,
    Connection: { fromSynthesizer: () => {
      const conn = { connected: undefined as (() => void) | undefined,
        disconnected: undefined as (() => void) | undefined, close: jest.fn(),
        openConnection: (_done?: () => void, error?: (message: string) => void) => {
          if (failConnection) error?.('test failure'); else conn.connected?.()
        } }
      connections.push(conn)
      return conn
    } },
  } as unknown as SpeechSdk
  return { sdk, created, connections, fail: () => { failConnection = true } }
}

describe('Azure persistent speech pool', () => {
  it('prewarms without speech and reuses a synthesizer for sequential turns', async () => {
    const f = fixture()
    const pool = new AzureSpeechPool(() => f.sdk)
    try {
      pool.prewarm(settings)
      pool.prewarm(settings)
      expect(f.created).toHaveLength(1)
      expect(f.created[0].texts).toEqual([])
      const first = pool.synthesize(settings, '<speak>first</speak>', 1000)
      await Promise.resolve()
      f.created[0].complete()
      expect((await first)?.length).toBe(512)
      const second = pool.synthesize(settings, '<speak>second</speak>', 1000)
      await Promise.resolve()
      f.created[0].complete()
      expect((await second)?.length).toBe(512)
      expect(f.created).toHaveLength(1)
      expect(f.created[0].texts).toEqual(['<speak>first</speak>', '<speak>second</speak>'])
    } finally { pool.close() }
    expect(f.created[0].close).toHaveBeenCalledTimes(1)
  })
  it('does not mix concurrent turns or exceed the connection cap', async () => {
    const f = fixture()
    const pool = new AzureSpeechPool(() => f.sdk, 1)
    try {
      const first = pool.synthesize(settings, 'first', 1000)
      expect(await pool.synthesize(settings, 'second', 1000)).toBeNull()
      f.created[0].complete()
      expect(await first).not.toBeNull()
      expect(f.created[0].texts).toEqual(['first'])
    } finally { pool.close() }
  })
  it('discards the connection on abort and ignores late completion', async () => {
    const f = fixture()
    const pool = new AzureSpeechPool(() => f.sdk)
    try {
      const controller = new AbortController()
      const first = pool.synthesize(settings, 'cancelled', 1000, controller.signal)
      await Promise.resolve()
      controller.abort()
      f.created[0].complete()
      expect(await first).toBeNull()
      expect(f.created[0].close).toHaveBeenCalledTimes(1)
      const next = pool.synthesize(settings, 'next', 1000)
      await Promise.resolve()
      f.created[1].complete()
      expect(await next).not.toBeNull()
    } finally { pool.close() }
  })
  it('returns null for unavailable SDK, connection failures, wrong format or incomplete audio', async () => {
    const missing = new AzureSpeechPool(() => { throw new Error('module missing') })
    expect(await missing.synthesize(settings, 'test', 1000)).toBeNull()
    const f = fixture()
    const pool = new AzureSpeechPool(() => f.sdk)
    try {
      expect(await pool.synthesize({ ...settings, format: 'other' }, 'test', 1000)).toBeNull()
      expect(f.created).toHaveLength(0)
      const p = pool.synthesize(settings, 'test', 1000)
      await Promise.resolve()
      f.created[0].complete(100)
      expect(await p).toBeNull()
      f.fail()
      expect(await pool.synthesize(settings, 'test', 1000)).toBeNull()
    } finally { pool.close() }
  })
  it('releases idle slots and times out stalled synthesis', async () => {
    const f = fixture()
    const pool = new AzureSpeechPool(() => f.sdk, 1, 10, 10)
    try {
      pool.prewarm(settings)
      await new Promise(resolve => setTimeout(resolve, 30))
      expect(f.created[0].close).toHaveBeenCalledTimes(1)
      expect(await pool.synthesize(settings, 'stall', 20)).toBeNull()
      expect(f.created[1].close).toHaveBeenCalledTimes(1)
    } finally { pool.close() }
  })
})
