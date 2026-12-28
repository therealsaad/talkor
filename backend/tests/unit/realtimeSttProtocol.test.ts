import { finalTranscript, sarvamRealtimeUrl, validPcmFrame, realtimeActivityAllowed, resolvedRecognitionLanguage, finalPersistenceInProgress } from '../../src/services/realtime-stt-protocol'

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
  it('preserves Sarvam language truth and never fabricates English for auto-detected turns',()=>{
    expect(resolvedRecognitionLanguage('hi-IN','en-IN',true)).toBe('hi-IN')
    expect(resolvedRecognitionLanguage('mr-IN','unknown',true)).toBe('mr-IN')
    expect(resolvedRecognitionLanguage(undefined,'hi-IN',false)).toBe('hi-IN')
    expect(resolvedRecognitionLanguage(undefined,'unknown',true)).toBeUndefined()
    expect(resolvedRecognitionLanguage('und','unknown',true)).toBeUndefined()
    expect(resolvedRecognitionLanguage('en-US','unknown',true)).toBeUndefined()
  })
  it('does not cancel a valid final transcript when Sarvam closes during persistence',()=>{
    for(const state of ['ticket','opening','listening','finishing','closed'] as const)
      expect(finalPersistenceInProgress(state)).toBe(false)
    expect(finalPersistenceInProgress('saving')).toBe(true)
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
