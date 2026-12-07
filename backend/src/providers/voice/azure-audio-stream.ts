import { ApiError } from '../../utils/ApiError'

const MIN_BYTES = 256
const MAX_BYTES = 8 * 1024 * 1024

/** Hold a small prefix before exposing an upstream response. Then preserve
 * backpressure, byte bounds and cancellation. No persistent audio cache. */
export async function openAzureAudioStream(response: Response, expectedType: string): Promise<ReadableStream<Uint8Array>> {
  const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  if (!response.body || (type !== expectedType && !(expectedType === 'audio/wav' && type === 'audio/x-wav'))) {
    await response.body?.cancel().catch(() => undefined)
    throw ApiError.provider('TTS_INVALID_AUDIO_STREAM')
  }
  const reader = response.body.getReader()
  let released = false
  let bytes = 0
  const release = () => { if (!released) { released = true; reader.releaseLock() } }
  const cancel = async () => {
    if (released) return
    try { await reader.cancel() } catch { /* Already aborted. */ } finally { release() }
  }
  const prefix: Uint8Array[] = []
  try {
    while (bytes < MIN_BYTES) {
      const next = await reader.read()
      if (next.done) throw ApiError.provider('TTS_EMPTY_AUDIO')
      bytes += next.value.byteLength
      if (bytes > MAX_BYTES) throw ApiError.provider('TTS_AUDIO_TOO_LARGE')
      prefix.push(next.value)
    }
  } catch (error) { await cancel(); throw error }
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        if (prefix.length) { controller.enqueue(prefix.shift()!); return }
        const next = await reader.read()
        if (next.done) { release(); controller.close(); return }
        bytes += next.value.byteLength
        if (bytes > MAX_BYTES) throw ApiError.provider('TTS_AUDIO_TOO_LARGE')
        controller.enqueue(next.value)
      } catch (error) {
        await cancel()
        if (!released) release()
        controller.error(error)
      }
    },
    async cancel() { prefix.length = 0; await cancel() },
  }, { highWaterMark: 0 })
}
