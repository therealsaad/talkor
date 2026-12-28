import { finalTranscript, sarvamRealtimeUrl, validPcmFrame, realtimeActivityAllowed, guidedRealtimeReleaseAllowed, realtimeSttReleaseAllowed, canonicalDetectedLanguage, configuredAutoLanguage, processLocalValidatedAudioPrefetchAllowed } from '../../src/services/realtime-stt-protocol'

describe('Sarvam realtime STT protocol', () => {
  it('uses the same model with real PCM, manual boundaries and auto language', () => {
    const url = new URL(sarvamRealtimeUrl('unknown', 'codemix'))
    expect(url.host).toBe('api.sarvam.ai')
    expect(url.pathname).toBe('/speech-to-text-realtime/ws')
    expect(Object.fromEntries(url.searchParams)).toEqual({ model: 'saaras:v4', language_code: 'auto',
      mode: 'codemix', stream_type: 'fast', endpointing: 'manual', encoding: 'linear16', sample_rate: '16000' })
    expect(() => sarvamRealtimeUrl('bad', 'codemix')).toThrow()
  })
  it('accepts bounded aligned PCM and rejects oversize or incomplete frames', () => {
    expect(validPcmFrame(3200, 0)).toBe(true)
    expect(validPcmFrame(3201, 0)).toBe(false)
    expect(validPcmFrame(6402, 0)).toBe(false)
    expect(validPcmFrame(3200, 319000)).toBe(false)
  })
  it('never treats partial or blank transcripts as final evidence', () => {
    expect(finalTranscript({ event: 'transcript.partial', text: 'hello' })).toBeNull()
    expect(finalTranscript({ event: 'transcript.final', text: ' ' })).toBeNull()
    expect(finalTranscript({ event: 'transcript.final', text: ' glad ', language: 'en-IN' }))
      .toEqual({ transcript: 'glad', languageCode: 'en-IN' })
    expect(finalTranscript({ event: 'transcript.final', text: 'a'.repeat(501) })).toBeNull()
  })
})


test('Class 1 realtime is separately opted in and never authorizes unrelated grades or lessons', () => {
  expect(realtimeActivityAllowed(1, 'class1-l01-v4-poem-recite', false)).toBe(false)
  expect(realtimeActivityAllowed(1, 'class1-l01-v4-poem-recite', true)).toBe(true)
  expect(realtimeActivityAllowed(1, 'class1-l01-v3-conversation', true)).toBe(true)
  expect(realtimeActivityAllowed(1, 'class1-l02-v1-speaking', true)).toBe(false)
  expect(realtimeActivityAllowed(2, 'class2-l01-v1-speaking', false)).toBe(true)
  expect(realtimeActivityAllowed(2, 'class1-l01-v4-poem-recite', true)).toBe(false)
  expect(realtimeActivityAllowed(0, 'class1-l01-v4-poem-recite', true)).toBe(false)
})

test('all production realtime STT paths require voice guard, capacity approval and single-replica affinity',()=>{
 expect(realtimeSttReleaseAllowed(false,{})).toBe(true)
 expect(realtimeSttReleaseAllowed(true,{})).toBe(false)
 const common={
  TALKORA_PRODUCTION_VOICE_GUARD:'true',
  TALKORA_VOICE_CAPACITY_ENABLED:'true',
  TALKORA_REALTIME_STT_PRODUCTION_APPROVED:'YES',
  TALKORA_EXPECTED_BACKEND_REPLICAS:'1',
 }
 expect(realtimeSttReleaseAllowed(true,common)).toBe(true)
 expect(realtimeSttReleaseAllowed(true,{...common,TALKORA_VOICE_CAPACITY_ENABLED:'false'})).toBe(false)
 expect(realtimeSttReleaseAllowed(true,{...common,TALKORA_EXPECTED_BACKEND_REPLICAS:'2'})).toBe(false)
 const sharedMultiReplica={
  ...common,TALKORA_EXPECTED_BACKEND_REPLICAS:'3',
  TALKORA_DISTRIBUTED_VOICE_ADMISSION_ENABLED:'true',
  TALKORA_DISTRIBUTED_REALTIME_STATE_ENABLED:'true',
  TALKORA_REDIS_STATE_ENCRYPTION_KEY:Buffer.alloc(32,1).toString('base64'),
 }
 expect(realtimeSttReleaseAllowed(true,sharedMultiReplica)).toBe(true)
 expect(realtimeSttReleaseAllowed(true,{...sharedMultiReplica,TALKORA_REDIS_STATE_ENCRYPTION_KEY:'bad'})).toBe(false)
 expect(realtimeSttReleaseAllowed(true,{...sharedMultiReplica,TALKORA_REDIS_STATE_ENCRYPTION_KEY:'A'.repeat(10_000)})).toBe(false)
 expect(realtimeSttReleaseAllowed(true,{
  ...sharedMultiReplica,TALKORA_PROGRESSIVE_SUPPORT_ENABLED:'true',
 })).toBe(false)
 for(const flag of [
  'TALKORA_GUIDED_PROGRESSIVE_ENABLED',
  'TALKORA_REVIEW_PROGRESSIVE_ENABLED',
  'TALKORA_COLOURS_GUIDED_PROGRESSIVE_ENABLED',
 ]){
  expect(realtimeSttReleaseAllowed(true,{...sharedMultiReplica,[flag]:'true'})).toBe(true)
 }
 expect(guidedRealtimeReleaseAllowed(true,common)).toBe(false)
 const guided={...common,TALKORA_GUIDED_REALTIME_PRODUCTION_APPROVED:'YES'}
 expect(guidedRealtimeReleaseAllowed(true,guided)).toBe(true)
 expect(guidedRealtimeReleaseAllowed(true,{...guided,TALKORA_GUIDED_REALTIME_PRODUCTION_APPROVED:'NO'})).toBe(false)
})

test('validated Azure prefetch is not treated as cross-replica session state',()=>{
 expect(processLocalValidatedAudioPrefetchAllowed({})).toBe(true)
 expect(processLocalValidatedAudioPrefetchAllowed({TALKORA_EXPECTED_BACKEND_REPLICAS:'1'})).toBe(true)
 expect(processLocalValidatedAudioPrefetchAllowed({TALKORA_EXPECTED_BACKEND_REPLICAS:'2'})).toBe(false)
 expect(processLocalValidatedAudioPrefetchAllowed({TALKORA_EXPECTED_BACKEND_REPLICAS:'8'})).toBe(false)
 expect(processLocalValidatedAudioPrefetchAllowed({TALKORA_EXPECTED_BACKEND_REPLICAS:'invalid'})).toBe(false)
})

test('auto language stays unknown when Sarvam omits its detected language; fixed lessons retain configured English default',()=>{
 expect(canonicalDetectedLanguage('hi-IN',true)).toBe('hi-IN')
 expect(canonicalDetectedLanguage('mr-IN',true)).toBe('mr-IN')
 expect(canonicalDetectedLanguage('en-IN',true)).toBe('en-IN')
 expect(canonicalDetectedLanguage(undefined,true)).toBeUndefined()
 expect(canonicalDetectedLanguage('unknown',true)).toBeUndefined()
 expect(canonicalDetectedLanguage(undefined,false)).toBe('en-IN')
 expect(canonicalDetectedLanguage('unknown',false)).toBe('en-IN')
 expect(canonicalDetectedLanguage(undefined,false,'hi-IN')).toBe('hi-IN')
 expect(canonicalDetectedLanguage(undefined,false,'mr-IN')).toBe('mr-IN')
 expect(canonicalDetectedLanguage(undefined,true,'mr-IN')).toBeUndefined()
 expect(configuredAutoLanguage('unknown')).toBe(true)
 expect(configuredAutoLanguage('auto')).toBe(true)
 expect(configuredAutoLanguage('')).toBe(true)
 expect(configuredAutoLanguage('en-IN')).toBe(false)
 expect(configuredAutoLanguage('hi-IN')).toBe(false)
})

