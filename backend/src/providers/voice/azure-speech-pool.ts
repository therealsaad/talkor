import { distributedRuntimeEnabled,providerRuntime } from '../../services/runtime/redis-coordination'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { logger } from '../../utils/logger'
import { capacityInt } from './azure-capacity'
import { voiceTiming } from '../../services/voice-latency-context'

type Settings = { key: string; region: string; format: string }
type Result = { reason: number; audioData: ArrayBuffer }
export type AzureSpeechEvents = { onAudio: (chunk: Uint8Array) => void; onViseme: (id: number, offsetMs: number) => void }
type Synth = {
  visemeReceived?: (_sender: unknown, event: { visemeId: number; audioOffset: number }) => void
  synthesizing?: (_sender: unknown, event: { result: Result }) => void
  speakSsmlAsync(ssml: string, done: (result: Result) => void, error: (message: string) => void): void
  close(): void
}
type Connection = {
  connected?: () => void; disconnected?: () => void
  openConnection(done?: () => void, error?: (message: string) => void): void
  close(): void
}
export type SpeechSdk = {
  SpeechConfig: { fromSubscription(key: string, region: string): { speechSynthesisOutputFormat: number } }
  SpeechSynthesisOutputFormat: { Audio24Khz48KBitRateMonoMp3: number }
  ResultReason: { SynthesizingAudioCompleted: number }
  SpeechSynthesizer: new (config: unknown, audio: null) => Synth
  Connection: { fromSynthesizer(synth: Synth): Connection }
}
type Slot = {
  configId: string; synth: Synth; connection: Connection; completeReason: number;
  ready: Promise<boolean>; readyResolve: (ready: boolean) => void;
  connected: boolean; busy: boolean; closed: boolean; uses: number;
  timer?: ReturnType<typeof setTimeout>; failActive?: () => void
}

const MAX_AUDIO = 2 * 1024 * 1024
const supported = (s: Settings) => Boolean(s.key && /^[a-z0-9]+$/i.test(s.region) &&
  s.format === 'audio-24khz-48kbitrate-mono-mp3')
const fingerprint = (s: Settings) => createHash('sha256').update(JSON.stringify([s.key, s.region, s.format])).digest('hex')

function loadSdk(): SpeechSdk {
  // Explicit, isolated opt-in dependency. No SDK install or key on the client.
  const localRequire = createRequire(resolve(__dirname, '../../../azure-sdk/package.json'))
  return localRequire('microsoft-cognitiveservices-speech-sdk') as SpeechSdk
}

export class AzureSpeechPool {
  private slots = new Set<Slot>()
  private retryAfter = 0
  constructor(private sdk: () => SpeechSdk = loadSdk, private capacity = 2,
    private idleMs = 60_000, private connectMs = 2_500) {}

  private expire(slot: Slot, delay: number) {
    clearTimeout(slot.timer)
    slot.timer = setTimeout(() => this.drop(slot), delay)
    slot.timer.unref?.()
  }

  private drop(slot: Slot) {
    if (slot.closed) return
    slot.closed = true
    slot.connected = false
    this.slots.delete(slot)
    clearTimeout(slot.timer)
    slot.readyResolve(false)
    const fail = slot.failActive
    slot.failActive = undefined
    slot.synth.synthesizing = undefined
    slot.synth.visemeReceived = undefined
    slot.connection.connected = undefined
    slot.connection.disconnected = undefined
    fail?.()
    try { slot.synth.close() } catch { /* already disconnected */ }
    try { slot.connection.close() } catch { /* already disconnected */ }
  }

  private create(settings: Settings): Slot | undefined {
    if (!supported(settings) || this.slots.size >= this.capacity || Date.now() < this.retryAfter) return
    let synth: Synth | undefined
    let slot: Slot | undefined
    try {
      const sdk = this.sdk()
      const config = sdk.SpeechConfig.fromSubscription(settings.key, settings.region)
      config.speechSynthesisOutputFormat = sdk.SpeechSynthesisOutputFormat.Audio24Khz48KBitRateMonoMp3
      synth = new sdk.SpeechSynthesizer(config, null)
      const connection = sdk.Connection.fromSynthesizer(synth)
      let readyResolve!: (ready: boolean) => void
      const ready = new Promise<boolean>(resolveReady => { readyResolve = resolveReady })
      const s: Slot = { configId: fingerprint(settings), synth, connection, ready, readyResolve,
        completeReason: sdk.ResultReason.SynthesizingAudioCompleted, connected: false, busy: false, closed: false, uses: 0 }
      slot = s
      this.slots.add(s)
      const start = Date.now()
      this.expire(s, this.connectMs)
      connection.connected = () => {
        if (s.closed) return
        s.connected = true
        s.readyResolve(true)
        clearTimeout(s.timer)
        if (!s.busy) this.expire(s, this.idleMs)
        logger.info('Azure SDK connection ready', { connectMs: Date.now() - start })
      }
      connection.disconnected = () => this.drop(s)
      connection.openConnection(undefined, () => this.drop(s))
      return s
    } catch {
      if (slot) this.drop(slot)
      else try { synth?.close() } catch { /* partial setup */ }
      this.retryAfter = Date.now() + 30_000
      logger.warn('Azure SDK connection unavailable; REST remains available')
      return undefined
    }
  }

  /** Opens a connection only, without any text, audio or student data. */
  prewarm(settings: Settings): void {
    if (!supported(settings)) return
    const configId = fingerprint(settings)
    for (const s of this.slots) if (s.configId !== configId && !s.busy) this.drop(s)
    if ([...this.slots].some(s => s.configId === configId && !s.busy)) return
    this.create(settings)
  }

  /** Exclusive lease: never run two utterances through the same synthesizer.
   * Null indicates an unavailable transport before any audio was exposed. */
  async synthesize(settings: Settings, ssml: string, timeoutMs: number, signal?: AbortSignal, events?: AzureSpeechEvents): Promise<Buffer | null> {
    if (!supported(settings) || signal?.aborted) return null
    const configId = fingerprint(settings)
    const slot = [...this.slots].find(s => s.configId === configId && !s.busy && s.connected) ??
      [...this.slots].find(s => s.configId === configId && !s.busy) ?? this.create(settings)
    if (!slot || slot.closed) return null
    const preconnected = slot.connected
    const reused = slot.uses > 0
    slot.busy = true
    if (slot.connected) clearTimeout(slot.timer)
    const started = Date.now()
    let firstAudioMs: number | undefined
    const cancel = () => this.drop(slot)
    signal?.addEventListener('abort', cancel, { once: true })
    let distributedRelease:(()=>void)|undefined
    try {
      if(distributedRuntimeEnabled())distributedRelease=await providerRuntime('azure',signal)
      if (signal?.aborted) { cancel(); return null }
      if (!(await slot.ready) || slot.closed || signal?.aborted) return null
      clearTimeout(slot.timer)
      const remaining = Math.max(1, Math.min(30_000, Number.isFinite(timeoutMs) ? timeoutMs : 30_000) - (Date.now() - started))
      const result = await new Promise<Buffer | null>(done => {
        let settled = false
        const finish = (value: Buffer | null) => {
          if (settled) return
          settled = true
          clearTimeout(timer)
          slot.failActive = undefined
          slot.synth.synthesizing = undefined
          slot.synth.visemeReceived = undefined
          done(value)
        }
        const timer = setTimeout(() => { finish(null); this.drop(slot) }, remaining)
        slot.failActive = () => finish(null)
        let streamedBytes = 0
        const digest = createHash('sha256')
        slot.synth.synthesizing = (_sender, event) => {
          if (settled || slot.closed) return
          const data = event.result.audioData
          if (!data?.byteLength) return
          if (firstAudioMs === undefined) firstAudioMs = Date.now() - started
          if (!events) return
          try {
            streamedBytes += data.byteLength
            if (streamedBytes > MAX_AUDIO) throw new Error('Audio too large')
            const chunk = new Uint8Array(data)
            digest.update(chunk)
            events.onAudio(chunk)
          } catch { finish(null); this.drop(slot) }
        }
        if (events) slot.synth.visemeReceived = (_sender, event) => {
          if (settled || slot.closed) return
          const offsetMs = Math.round(event.audioOffset / 10000)
          if (!Number.isInteger(event.visemeId) || event.visemeId < 0 || event.visemeId > 21 ||
              !Number.isFinite(offsetMs) || offsetMs < 0 || offsetMs > 60_000) return
          try { events.onViseme(event.visemeId, offsetMs) } catch { finish(null); this.drop(slot) }
        }
        try {
          slot.synth.speakSsmlAsync(ssml, value => {
            if (settled || slot.closed) return
            const data = value.audioData
            if (value.reason !== slot.completeReason || !data || data.byteLength < 256 || data.byteLength > MAX_AUDIO) {
              finish(null); this.drop(slot); return
            }
            const bytes = Buffer.from(new Uint8Array(data))
            if (events && streamedBytes && (streamedBytes !== bytes.length ||
                digest.digest('hex') !== createHash('sha256').update(bytes).digest('hex'))) {
              finish(null); this.drop(slot); return
            }
            finish(bytes)
          }, () => { finish(null); this.drop(slot) })
        } catch { finish(null); this.drop(slot) }
      })
      if (!result || slot.closed || signal?.aborted) return null
      slot.uses++
      logger.info('Azure SDK synthesis completed', { reused, preconnected, firstAudioMs, durationMs: Date.now() - started, bytes: result.length })
      voiceTiming('azureSdk', { reused, preconnected, firstAudioMs, durationMs: Date.now() - started, bytes: result.length, success: true })
      return result
    } finally {
      distributedRelease?.()
      signal?.removeEventListener('abort', cancel)
      if (!slot.closed) {
        slot.busy = false
        if (slot.uses >= 50 || !slot.connected) this.drop(slot)
        else this.expire(slot, this.idleMs)
      }
    }
  }

  close(): void { for (const slot of this.slots) this.drop(slot) }
}

export const azureSpeechPool = new AzureSpeechPool(loadSdk,
  process.env.TALKORA_VOICE_CAPACITY_ENABLED === 'true' ? capacityInt('TALKORA_AZURE_SDK_MAX_ACTIVE',2,1,8) : 2)
export function persistentAzureEnabled(): boolean {
  return process.env.TALKORA_AZURE_PERSISTENT_ENABLED === 'true'
}

export function prewarmAzureSpeech(): void {
  if (!persistentAzureEnabled()) return
  azureSpeechPool.prewarm({
    key: process.env.AZURE_SPEECH_KEY?.trim() || '',
    region: process.env.AZURE_SPEECH_REGION?.trim() || 'centralindia',
    format: process.env.AZURE_SPEECH_OUTPUT_FORMAT?.trim() || 'audio-24khz-48kbitrate-mono-mp3',
  })
}
