import type { VoicePlaybackResult } from './voice-service'

const MAX_BYTES = 8 * 1024 * 1024

export function supportsProgressiveAzure(contentType: string): boolean {
  return contentType.split(';')[0].trim() === 'audio/mpeg' &&
    typeof MediaSource !== 'undefined' && MediaSource.isTypeSupported('audio/mpeg')
}

function waitEvent(target: EventTarget, name: string, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const clean = () => {
      target.removeEventListener(name, success)
      target.removeEventListener('error', failure)
      signal.removeEventListener('abort', failure)
    }
    const success = () => { clean(); resolve() }
    const failure = () => { clean(); reject(new Error('Audio stream stopped')) }
    if (signal.aborted) { failure(); return }
    target.addEventListener(name, success, { once: true })
    target.addEventListener('error', failure, { once: true })
    signal.addEventListener('abort', failure, { once: true })
  })
}

/** Only used for unsigned live Azure speech. Signed final-turn audio remains
 * fully downloaded and uses the existing authenticated receipt path. */
export async function playProgressiveAzure(input: {
  body: ReadableStream<Uint8Array>
  audio: HTMLAudioElement
  signal: AbortSignal
  isCurrent: () => boolean
  onSpeaking: () => void
}): Promise<VoicePlaybackResult> {
  const { audio, signal, isCurrent } = input
  const reader = input.body.getReader()
  const local = new AbortController()
  const media = new MediaSource()
  const url = URL.createObjectURL(media)
  let networkDone = false
  let settled = false
  let started = false
  let total = 0
  let finish!: (result: VoicePlaybackResult) => void
  const completion = new Promise<VoicePlaybackResult>(resolve => { finish = result => {
    if (settled) return
    settled = true
    local.abort()
    clearTimeout(timer)
    signal.removeEventListener('abort', onAbort)
    audio.removeEventListener('ended', onEnded)
    audio.removeEventListener('error', onError)
    media.removeEventListener('sourceclose', onError)
    if (audio.src === url) {
      audio.pause()
      audio.removeAttribute('src')
    }
    URL.revokeObjectURL(url)
    void reader.cancel().catch(() => undefined)
    resolve(result)
  } })
  const onAbort = () => finish('unavailable')
  const onError = () => finish('unavailable')
  const onEnded = () => finish(networkDone && isCurrent() && !signal.aborted && !audio.muted && audio.volume > 0 ? 'spoken' : 'unavailable')
  const timer = setTimeout(onAbort, 60000)
  signal.addEventListener('abort', onAbort, { once: true })
  audio.addEventListener('ended', onEnded)
  audio.addEventListener('error', onError)
  media.addEventListener('sourceclose', onError)
  if (signal.aborted || !isCurrent()) {
    finish('unavailable')
    reader.releaseLock()
    return completion
  }
  // Start pumping without waiting for audio.play(): the decoder may require
  // another chunk before its play promise settles.
  void (async () => {
    try {
      const opened = waitEvent(media, 'sourceopen', local.signal)
      audio.onended = null
      audio.onerror = null
      audio.src = url
      audio.preload = 'auto'
      audio.volume = 1
      await opened
      const source = media.addSourceBuffer('audio/mpeg')
      while (!local.signal.aborted && isCurrent()) {
        const next = await reader.read()
        if (local.signal.aborted || !isCurrent()) break
        if (next.done) {
          if (total < 256) throw new Error('Empty audio')
          networkDone = true
          media.endOfStream()
          return
        }
        if (!next.value.byteLength) continue
        total += next.value.byteLength
        if (total > MAX_BYTES) throw new Error('Oversized audio')
        const appended = waitEvent(source, 'updateend', local.signal)
        // Copy into a plain ArrayBuffer for browsers with strict BufferSource typing.
        const bytes = new Uint8Array(next.value.byteLength)
        bytes.set(next.value)
        try { source.appendBuffer(bytes.buffer) } catch (error) {
          local.abort()
          await appended.catch(() => undefined)
          throw error
        }
        await appended
        if (!started && !local.signal.aborted && isCurrent()) {
          started = true
          void audio.play().then(() => {
            if (!settled && isCurrent() && !signal.aborted) input.onSpeaking()
          }).catch(error => finish(error?.name === 'NotAllowedError' ? 'autoplay-blocked' : 'unavailable'))
        }
      }
      finish('unavailable')
    } catch { finish('unavailable') }
    finally {
      try { reader.releaseLock() } catch { /* cancellation already closed the stream */ }
    }
  })()
  return completion
}
