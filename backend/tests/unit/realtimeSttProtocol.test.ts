import { finalTranscript, sarvamRealtimeUrl, validPcmFrame } from '../../src/services/realtime-stt-protocol'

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
