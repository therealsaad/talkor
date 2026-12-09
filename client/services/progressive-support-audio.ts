import { playProgressiveAzure, supportsProgressiveAzure } from './progressive-azure-audio'
import type { VoicePlaybackResult } from './voice-service'

export const VISEME_EVENT = 'talkora:teacher-viseme'
let activeViseme: { owner: () => boolean; id: number | null; seen: boolean } | undefined
export function currentTeacherViseme() {
  return activeViseme?.owner() ? { id: activeViseme.id, seen: activeViseme.seen } : null
}
const MAX_AUDIO = 2 * 1024 * 1024
const MAX_WIRE = 3 * 1024 * 1024
const MAX_VISEMES = 1024
type Viseme = { id: number; offsetMs: number }

export function supportsSupportStream(): boolean {
  return process.env.NEXT_PUBLIC_TALKORA_PROGRESSIVE_SUPPORT_ENABLED === 'true' &&
    supportsProgressiveAzure('audio/mpeg')
}

export function decodeSupportFrames(body: ReadableStream<Uint8Array>, onViseme: (v: Viseme) => void) {
  const reader = body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let pending = '', total = 0, wire = 0, visemes = 0, ended = false, released = false
  const release = () => { if (!released) { released = true; reader.releaseLock() } }
  const cancel = async () => { if (!released) { try { await reader.cancel() } finally { release() } } }
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        while (true) {
          const lineEnd = pending.indexOf('\n')
          if (lineEnd >= 0) {
            const line = pending.slice(0, lineEnd)
            pending = pending.slice(lineEnd + 1)
            if (!line || line.length > 6000 || ended) throw new Error('Invalid audio frame')
            const event = JSON.parse(line)
            if (event.type === 'audio') {
              if (typeof event.data !== 'string' || event.data.length > 5464 ||
                  !/^[A-Za-z0-9+/]+={0,2}$/.test(event.data) || event.data.length % 4 !== 0) throw new Error('Invalid audio')
              const chunk = Uint8Array.from(atob(event.data), c => c.charCodeAt(0))
              total += chunk.length
              if (!chunk.length || chunk.length > 4096 || total > MAX_AUDIO) throw new Error('Invalid audio size')
              controller.enqueue(chunk)
              return
            }
            if (event.type === 'viseme') {
              if (++visemes > MAX_VISEMES || !Number.isInteger(event.id) || event.id < 0 || event.id > 21 ||
                  !Number.isInteger(event.offsetMs) || event.offsetMs < 0 || event.offsetMs > 60_000) throw new Error('Invalid viseme')
              onViseme({ id: event.id, offsetMs: event.offsetMs })
            } else if (event.type === 'end') {
              if (total < 256 || event.bytes !== total) throw new Error('Incomplete audio')
              ended = true
            } else throw new Error('Unknown audio frame')
            continue
          }
          if (pending.length > 6000) throw new Error('Oversized frame')
          const next = await reader.read()
          if (next.done) {
            pending += decoder.decode()
            if (!ended || pending.length) throw new Error('Truncated audio stream')
            release()
            controller.close()
            return
          }
          wire += next.value.byteLength
          if (wire > MAX_WIRE) throw new Error('Audio wire limit')
          pending += decoder.decode(next.value, { stream: true })
        }
      } catch (error) { await cancel().catch(() => undefined); controller.error(error) }
    },
    cancel,
  }, { highWaterMark: 0 })
}

export function visemeAt(events: readonly Viseme[], timeMs: number): number | null {
  let current: Viseme | undefined
  for (const event of events) if (event.offsetMs <= timeMs && (!current || event.offsetMs >= current.offsetMs)) current = event
  return current && timeMs - current.offsetMs < 500 ? current.id : null
}

export async function playSupportStream(input: {
  body: ReadableStream<Uint8Array>; audio: HTMLAudioElement; signal: AbortSignal;
  isCurrent: () => boolean; onSpeaking: () => void
}): Promise<VoicePlaybackResult> {
  const events: Viseme[] = []
  let raf = 0, speaking = false, last: number | null = null
  const publish = (id: number | null, phase: 'start' | 'frame' | 'end' = 'frame') => {
    if (phase === 'frame' && last === id) return
    last = id
    if (phase === 'start') activeViseme = { owner: input.isCurrent, id: null, seen: false }
    else if (activeViseme?.owner === input.isCurrent) {
      if (phase === 'end') activeViseme = undefined
      else { activeViseme.id = id; if (id !== null) activeViseme.seen = true }
    }
    window.dispatchEvent(new CustomEvent(VISEME_EVENT, { detail: { id, phase } }))
  }
  const tick = () => {
    if (!input.isCurrent()) return
    if (input.signal.aborted || !speaking) { publish(null); return }
    publish(input.audio.paused || input.audio.seeking || input.audio.readyState < 2
      ? null : visemeAt(events, input.audio.currentTime * 1000))
    raf = requestAnimationFrame(tick)
  }
  try {
    const audio = decodeSupportFrames(input.body, event => events.push(event))
    return await playProgressiveAzure({ ...input, body: audio,
      onSpeaking: () => {
        input.onSpeaking()
        if (!speaking) { speaking = true; publish(null, 'start'); tick() }
      } })
  } finally {
    speaking = false
    cancelAnimationFrame(raf)
    if (input.isCurrent()) publish(null, 'end')
    else if (activeViseme?.owner === input.isCurrent) activeViseme = undefined
  }
}
