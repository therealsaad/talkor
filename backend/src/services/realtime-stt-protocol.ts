export const MAX_PCM_BYTES = 320_000 // 10 seconds, mono 16kHz signed 16-bit
export const MAX_FRAME_BYTES = 6_400
export const MIN_PCM_BYTES = 8_000

/** Multiple replicas are allowed only when Redis admission and encrypted
 * one-use ticket/receipt state are both configured. Startup separately proves
 * the Redis connection and encryption key before accepting requests. */
/** The prepared Class 2 audio buffer is only a best-effort local cache.
 * Keep it on one replica; a replica hop should use the ordinary saved-turn
 * synthesis path instead of depending on another worker's memory. */
export function processLocalValidatedAudioPrefetchAllowed(config:Record<string,string|undefined>=process.env){
  const replicas=config.TALKORA_EXPECTED_BACKEND_REPLICAS
  return replicas===undefined||replicas==='1'
}
export function processLocalProgressiveHandoffEnabled(config:Record<string,string|undefined>=process.env){
  // Guided, review and Colours progressive reply capabilities use encrypted
  // Redis tickets when distributed realtime state is on. The validated Class 2
  // audio/viseme handoff still uses process-local buffers and cancellation state.
  return config.TALKORA_PROGRESSIVE_SUPPORT_ENABLED==='true'
}
/** Multi-replica release is permitted for the Redis-backed guided/review/Colours
 * reply tickets. The separate validated Class 2 audio/viseme handoff stays local. */
export function distributedRealtimeStateConfigured(config:Record<string,string|undefined>=process.env){
  const key=(config.TALKORA_REDIS_STATE_ENCRYPTION_KEY||'').trim()
  const decoded=key.length===44?Buffer.from(key,'base64'):Buffer.alloc(0)
  const validKey=decoded.length===32&&decoded.toString('base64')===key
  return config.TALKORA_DISTRIBUTED_VOICE_ADMISSION_ENABLED==='true'&&
    config.TALKORA_DISTRIBUTED_REALTIME_STATE_ENABLED==='true'&&validKey&&
    !processLocalProgressiveHandoffEnabled(config)
}
export function realtimeSttReleaseAllowed(production:boolean,config:Record<string,string|undefined>=process.env){
  if(!production)return true
  const replicas=Number(config.TALKORA_EXPECTED_BACKEND_REPLICAS)
  const replicaContract=replicas===1||
    (Number.isInteger(replicas)&&replicas>1&&distributedRealtimeStateConfigured(config))
  return config.TALKORA_PRODUCTION_VOICE_GUARD==='true'&&
    config.TALKORA_VOICE_CAPACITY_ENABLED==='true'&&
    config.TALKORA_REALTIME_STT_PRODUCTION_APPROVED==='YES'&&replicaContract
}
/** The guided school pilot has one additional explicit approval gate. */
export function guidedRealtimeReleaseAllowed(production:boolean,config:Record<string,string|undefined>=process.env){
  if(!production)return true
  return realtimeSttReleaseAllowed(true,config)&&
    config.TALKORA_GUIDED_REALTIME_PRODUCTION_APPROVED==='YES'
}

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

/** Sarvam auto mode is selected for "unknown"/"auto" language settings. */
export function configuredAutoLanguage(language:string):boolean{
  return ['unknown','','auto'].includes(language.trim().toLowerCase())
}

/** Preserve the absence of Sarvam auto-language metadata. Fixed-language
 * lesson sessions may retain their configured English default. */
export function canonicalDetectedLanguage(value:unknown,autoLanguage:boolean,fixedLanguage:unknown='en-IN'):'en-IN'|'hi-IN'|'mr-IN'|undefined{
  if(value==='en-IN'||value==='hi-IN'||value==='mr-IN')return value
  if(autoLanguage)return undefined
  return fixedLanguage==='en-IN'||fixedLanguage==='hi-IN'||fixedLanguage==='mr-IN'?fixedLanguage:'en-IN'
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
