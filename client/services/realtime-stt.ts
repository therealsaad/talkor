import { apiClient, getApiUrl, getStoredToken, AUTH_INVALIDATED_EVENT } from '@/lib/api-client'
import type { VoiceTranscription } from './voice-service'

export type RealtimeStt<T=VoiceTranscription> = { finish(): Promise<T | null>; cancel(): void }
type GuidedRecognition={recognitionReceipt:string}
export function guidedRealtimeTicketEndpoint(stepId:string){
 if(/^spoken-v2-g01-l01-s\d{2}-t\d{2}$/.test(stepId))return '/spoken-v2-student/guided/realtime-ticket'
 if(/^spoken-v2-g01-l02-s\d{2}-t\d{2}$/.test(stepId))return '/spoken-v2-student/colours/guided/realtime-ticket'
 return null
}
export function beginGuidedRealtimeStt(stream:MediaStream,stepId:string,promptTicket:string,locale:'en'|'hi'|'mr',timingId?:string):RealtimeStt<GuidedRecognition>|null{
 const endpoint=guidedRealtimeTicketEndpoint(stepId)
 if(!endpoint)return null
 return beginCapture(stream,endpoint,JSON.stringify({sessionId:stepId,ticket:promptTicket,locale}),event=>typeof event.recognitionReceipt==='string'&&/^[a-f0-9]{48}$/.test(event.recognitionReceipt)?{recognitionReceipt:event.recognitionReceipt}:null,timingId)
}

/** Same ticketed capture for published review adapters. No transcript leaves
 * the protected socket; the normal turn endpoint consumes a one-use receipt. */
export function beginReviewRealtimeStt(stream:MediaStream,stepId:string,promptTicket:string,locale:'en'|'hi'|'mr',timingId?:string):RealtimeStt<GuidedRecognition>|null{
 if(!/^spoken-v2-(?:g02-l0[123]|g04-l01)-s\d{2}(?:-t[1-5])?$/.test(stepId))return null
 return beginCapture(stream,'/spoken-v2-student/review/realtime-ticket',JSON.stringify({sessionId:stepId,ticket:promptTicket,locale}),event=>typeof event.recognitionReceipt==='string'&&/^[a-f0-9]{48}$/.test(event.recognitionReceipt)?{recognitionReceipt:event.recognitionReceipt}:null,timingId)
}

// One opt-in, already-authorized classroom turn. Keep the normal recorder for
// a bounded REST fallback, and never use interim text as assessment evidence.
export function beginRealtimeStt(stream: MediaStream, sessionId: string, timingId?: string): RealtimeStt | null {
 return beginCapture(stream,`/voice/sessions/${encodeURIComponent(sessionId)}/realtime-ticket`,undefined,event=>{
  if(typeof event.transcript!=='string'||!event.transcript.trim()||event.transcript.length>500)return null
  const languageCode=['en-IN','hi-IN','mr-IN'].includes(event.languageCode as string)?event.languageCode as VoiceTranscription['languageCode']:undefined
  return {transcript:event.transcript.trim(),languageCode}
 },timingId)
}
function beginCapture<T>(stream:MediaStream,ticketEndpoint:string,body:string|undefined,decodeFinal:(event:Record<string,unknown>)=>T|null,timingId?:string):RealtimeStt<T>|null{
  if (process.env.NEXT_PUBLIC_TALKORA_REALTIME_STT_ENABLED !== 'true' ||
      typeof AudioContext === 'undefined' || typeof AudioWorkletNode === 'undefined' ||
      typeof WebSocket === 'undefined') return null
  const token = getStoredToken()
  if (!token) return null
  let context: AudioContext
  try { context = new AudioContext({ sampleRate: 16000 }) } catch { return null }
  if (context.sampleRate !== 16000 || !context.audioWorklet) {
    void context.close().catch(() => undefined)
    return null
  }

  let socket: WebSocket | undefined
  let node: AudioWorkletNode | undefined
  let source: MediaStreamAudioSourceNode | undefined
  let ready = false, stopping = false, flushed = false, finishSent = false, settled = false
  let total = 0
  const queue: ArrayBuffer[] = []
  let resolve!: (result: T | null) => void
  const result = new Promise<T | null>(done => { resolve = done })
  const started = performance.now()
  const abort = new AbortController()
  let timer: ReturnType<typeof setTimeout>
  const cleanupAudio = () => {
    source?.disconnect()
    node?.disconnect()
    if (node) node.port.onmessage = null
    if (context.state !== 'closed') void context.close().catch(() => undefined)
  }
  const settle = (value: T | null) => {
    if (settled) return
    settled = true
    clearTimeout(timer)
    abort.abort()
    queue.length = 0
    cleanupAudio()
    window.removeEventListener(AUTH_INVALIDATED_EVENT, cancel)
    window.removeEventListener('pagehide', cancel)
    window.removeEventListener('offline', cancel)
    document.removeEventListener('visibilitychange', hidden)
    try { socket?.close() } catch { /* already closed */ }
    resolve(value)
  }
  const cancel = () => settle(null)
  const hidden=()=>{if(document.hidden)cancel()}
  timer = setTimeout(cancel, 5_000)
  window.addEventListener(AUTH_INVALIDATED_EVENT, cancel)
  window.addEventListener('pagehide', cancel)
  window.addEventListener('offline', cancel)
  document.addEventListener('visibilitychange', hidden)

  const pump = () => {
    if (settled || !ready || socket?.readyState !== WebSocket.OPEN) return
    if (getStoredToken() !== token) { cancel(); return }
    try {
      while (queue.length) {
        if (socket.bufferedAmount > 64_000) { cancel(); return }
        socket.send(queue.shift()!)
      }
      if (stopping && flushed && !finishSent) {
        if (total < 8_000) { cancel(); return }
        finishSent = true
        clearTimeout(timer)
        timer = setTimeout(cancel, 5_500)
        socket.send('finish')
      }
    } catch { cancel() }
  }

  void Promise.all([context.audioWorklet.addModule('/talkora-pcm-worklet.js'), context.resume()])
    .then(() => {
      // If capture missed a significant portion of the start, prefer the
      // normal recording rather than risk assessing a clipped answer.
      if (settled || stopping || performance.now() - started > 250) { cancel(); return }
      source = context.createMediaStreamSource(stream)
      node = new AudioWorkletNode(context, 'talkora-pcm-capture', {
        channelCount: 1, channelCountMode: 'explicit', numberOfInputs: 1, numberOfOutputs: 1,
      })
      node.port.onmessage = (event: MessageEvent<unknown>) => {
        if (settled) return
        if (event.data === 'flushed') { flushed = true; cleanupAudio(); pump(); return }
        if (!(event.data instanceof ArrayBuffer) || event.data.byteLength===0 || event.data.byteLength%2!==0 || event.data.byteLength > 6400 ||
            total + event.data.byteLength > 320_000) { cancel(); return }
        total += event.data.byteLength
        queue.push(event.data)
        pump()
      }
      node.onprocessorerror = cancel
      source.connect(node)
      // Worklet outputs are silent; destination connection keeps processing active.
      node.connect(context.destination)
    }).catch(cancel)

  void apiClient<{ ticket: string }>(ticketEndpoint,
    { method: 'POST', body, signal: abort.signal, ...(timingId ? { headers: { 'X-Talkora-Latency-Id': timingId } } : {}) }).then(({ ticket }) => {
    if (settled || getStoredToken() !== token || !/^[a-f0-9]{48}$/.test(ticket)) { cancel(); return }
    const url = new URL(getApiUrl('/voice/realtime'))
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    socket = new WebSocket(url.toString())
    socket.onopen = () => {
      if (settled || getStoredToken() !== token) { cancel(); return }
      socket?.send(JSON.stringify({ ticket }))
    }
    socket.onerror = cancel
    socket.onclose = cancel
    socket.onmessage = (message) => {
      if (settled || getStoredToken() !== token) { cancel(); return }
      try {
        const event = JSON.parse(String(message.data))
        if (event.type === 'ready' && !ready) {
          ready = true
          clearTimeout(timer)
          timer = setTimeout(cancel, 16_000)
          pump()
        } else if (event.type === 'final' && finishSent) {
          settle(decodeFinal(event))
        } else if (event.type === 'unavailable') cancel()
        // Partial transcripts deliberately never update classroom state.
      } catch { cancel() }
    }
  }).catch(cancel)

  return {
    finish() {
      if (settled || stopping) return result
      stopping = true
      if (!node) { cancel(); return result }
      // Capture only this turn. The recorder may stop the shared stream now.
      clearTimeout(timer)
      timer = setTimeout(cancel, 6_000)
      node.port.postMessage('flush')
      return result
    },
    cancel,
  }
}
