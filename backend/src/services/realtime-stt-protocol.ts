export const MAX_PCM_BYTES = 320_000 // 10 seconds, mono 16kHz signed 16-bit
export const MAX_FRAME_BYTES = 6_400
export const MIN_PCM_BYTES = 8_000

export function sarvamRealtimeUrl(language: string, mode: string): string {
  const lang = ['unknown', '', 'auto'].includes(language) ? 'auto' : language
  if (!['auto', 'en-IN', 'hi-IN', 'mr-IN'].includes(lang) ||
      !['codemix', 'transcribe', 'verbatim'].includes(mode)) throw new Error('Unsupported STT settings')
  const url = new URL('wss://api.sarvam.ai/speech-to-text-realtime/ws')
  url.search = new URLSearchParams({ model: 'saaras:v4', language_code: lang,
    mode, stream_type: 'fast', endpointing: 'manual', encoding: 'linear16', sample_rate: '16000' }).toString()
  return url.toString()
}

export function validPcmFrame(bytes: number, total: number): boolean {
  return Number.isInteger(bytes) && bytes > 0 && bytes % 2 === 0 &&
    bytes <= MAX_FRAME_BYTES && total + bytes <= MAX_PCM_BYTES
}

export function finalTranscript(event: { event?: unknown; text?: unknown; language?: unknown }) {
  if (event.event !== 'transcript.final' || typeof event.text !== 'string' ||
      !event.text.trim() || event.text.trim().length > 500) return null
  const languageCode: 'en-IN' | 'hi-IN' | 'mr-IN' | undefined = event.language === 'en-IN' || event.language === 'hi-IN' || event.language === 'mr-IN'
    ? event.language : undefined
  return { transcript: event.text.trim(), languageCode }
}


/** Existing curriculum access must already have been resolved. Class 1 is a separate opt-in. */
export function realtimeActivityAllowed(grade: number, activityKey: string | undefined, class1Enabled: boolean): boolean {
  return grade === 2 && Boolean(activityKey?.startsWith('class2-l01-v1-')) ||
    grade === 1 && class1Enabled && /^class1-l01-v(?:3|4)-/.test(activityKey || '')
}


export type SarvamLanguageCode='en-IN'|'hi-IN'|'mr-IN'

/** Preserve real auto-detection results. Never invent English when auto-detection
 * omitted a language; for fixed-language sessions the server config is the source. */
export function resolvedRecognitionLanguage(
 detected:unknown,
 configured:unknown,
 autoDetected:boolean,
):SarvamLanguageCode|undefined{
 const supported=(value:unknown):value is SarvamLanguageCode=>
  value==='en-IN'||value==='hi-IN'||value==='mr-IN'
 if(supported(detected))return detected
 return !autoDetected&&supported(configured)?configured:undefined
}

export type RealtimeSttState='ticket'|'opening'|'listening'|'finishing'|'saving'|'closed'

/** Once a validated final arrives, upstream socket errors/close must not cancel
 * the authorized database finalization in flight. */
export function finalPersistenceInProgress(state:RealtimeSttState):boolean{
 return state==='saving'
}
