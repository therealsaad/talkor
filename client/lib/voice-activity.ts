
import { shouldStopRecording } from '@/lib/silence-policy'
import { noteHesitation } from '@/lib/lesson-adaptive-endpoint'

/**
 * Browser-local silence detector. Records/audio never leave the device through
 * this helper; audio is uploaded only by the existing consented lesson recorder.
 * No new dependency or server round-trip is required.
 */
/** Passed to onSilence so callers can measure the silence wait. Ignoring it changes nothing. */
export type VoiceStopInfo = { lastVoiceAt: number; stoppedAt: number; heardVoice: boolean }

export function watchVoiceActivity(
  stream: MediaStream,
  onSilence: (info?: VoiceStopInfo) => void,
  options: { confirmationFrames?: number; silenceMs?: number; minimumSpeechMs?: number; noSpeechTimeoutMs?: number; onSpeech?: () => void; onLevel?: (rms:number) => void; speechThreshold?: number;
    resumeContext?: boolean; sampleIntervalMs?: number; onUnavailable?: () => void;
    /** Shorter silence allowed once the child has been speaking for `quickSpeechMs`. Unset keeps `silenceMs` for everything. */
    silenceAfterSpeechMs?: number; quickSpeechMs?: number; hesitationMs?: number } = {},
): () => void {
  if (typeof window === 'undefined') return () => undefined
  const AudioContextClass = window.AudioContext
  if (!AudioContextClass) { options.onUnavailable?.(); return () => undefined }
  let context: AudioContext | null = null
  let source: MediaStreamAudioSourceNode | null = null
  let clock: number | undefined
  let ended = false
  try {
    context = new AudioContextClass()
    if (options.resumeContext && context.state === 'suspended') {
      void context.resume().catch(() => { if (!ended) options.onUnavailable?.() })
    }
    source = context.createMediaStreamSource(stream)
    const analyser = context.createAnalyser()
    analyser.fftSize = 1024
    source.connect(analyser)
    const samples = new Float32Array(analyser.fftSize)
    const startedAt = performance.now()
    let lastVoiceAt = startedAt
    let heardVoice = false
    let noiseFloor = 0.009
    let positiveFrames = 0
    let voicedMs = 0
    let hesitant = false
    let quietGapStarted: number | undefined
    let lastTickAt = startedAt
    const noSpeechLimit = options.noSpeechTimeoutMs ?? 6500
    const silenceLimit = options.silenceMs ?? 1050
    const minimumSpeech = options.minimumSpeechMs ?? 550
    clock = window.setInterval(() => {
      if (ended || context?.state !== 'running') return
      analyser.getFloatTimeDomainData(samples)
      let energy = 0
      for (let i = 0; i < samples.length; i++) energy += samples[i] * samples[i]
      const rms = Math.sqrt(energy / samples.length)
      options.onLevel?.(rms)
      const now = performance.now()
      // Capped so a suspended audio context cannot credit a long gap as speech.
      const tickMs = Math.min(250, now - lastTickAt)
      lastTickAt = now
      // Adjust the baseline only before speech, so a classroom fan won't trigger recording.
      if (!heardVoice) noiseFloor = Math.min(.06, noiseFloor * .96 + rms * .04)
      const active = rms > Math.max(options.speechThreshold ?? .024, noiseFloor * 2.7)
      if (active) {
        positiveFrames += 1
        if (positiveFrames >= (options.confirmationFrames ?? 2)) {
          if (heardVoice && quietGapStarted !== undefined && options.hesitationMs !== undefined) {
            hesitant = noteHesitation(hesitant, now - quietGapStarted - tickMs, options.hesitationMs)
          }
          quietGapStarted = undefined
          if (!heardVoice) options.onSpeech?.(); heardVoice = true; lastVoiceAt = now; voicedMs += tickMs
        }
      } else {
        if (heardVoice && quietGapStarted === undefined) quietGapStarted = now
        positiveFrames = 0
      }
      // A returning voice frame gets a chance to be confirmed before the
      // optional faster endpoint fires. The legacy decision is unchanged.
      if (options.hesitationMs !== undefined && active && heardVoice) return
      if (shouldStopRecording({ now, startedAt, lastVoiceAt, heardVoice, voicedMs, silenceMs: silenceLimit,
          silenceAfterSpeechMs: hesitant ? undefined : options.silenceAfterSpeechMs, quickSpeechMs: options.quickSpeechMs,
          minimumSpeechMs: minimumSpeech, noSpeechTimeoutMs: noSpeechLimit })) {
        ended = true
        onSilence({ lastVoiceAt, stoppedAt: now, heardVoice })
      }
    }, options.sampleIntervalMs ?? 100)
    if (options.onUnavailable) {
      const observedContext = context
      // A suspended analyser must not classify the whole recording as silence.
      void Promise.resolve().then(() => { if (!ended && observedContext.state !== 'running') options.onUnavailable?.() })
    }
  } catch {
    // Mic recording continues with its hard timeout if the Web Audio API fails.
    options.onUnavailable?.()
  }
  return () => {
    ended = true
    if (clock !== undefined) window.clearInterval(clock)
    source?.disconnect()
    if (context) void context.close().catch(() => undefined)
  }
}
