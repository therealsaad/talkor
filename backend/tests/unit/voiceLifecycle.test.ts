import { createServer } from 'node:http'
import { VoiceLifecycle, validateVoiceRelease, drainHttp, probeLocalBrain } from '../../src/services/voice-lifecycle'

test('readiness is cached, single-flight, stale-safe, and drain cannot be reversed by a late probe', async () => {
  let now = 1000, db = true
  let complete!: (ready: boolean) => void
  const probe = jest.fn(() => new Promise<boolean>(resolve => { complete = resolve }))
  const lifecycle = new VoiceLifecycle(() => db, probe, () => now)
  expect(lifecycle.coreReady()).toBe(true)
  expect(lifecycle.voiceReady()).toBe(false)
  const one = lifecycle.refresh()
  const two = lifecycle.refresh()
  await Promise.resolve()
  expect(probe).toHaveBeenCalledTimes(1)
  complete(true)
  await Promise.all([one,two])
  expect(lifecycle.voiceReady()).toBe(true)
  db = false
  expect(lifecycle.coreReady()).toBe(false)
  expect(lifecycle.voiceReady()).toBe(false)
  db = true
  now += 15001
  expect(lifecycle.voiceReady()).toBe(false)
  const late = lifecycle.refresh()
  await Promise.resolve()
  lifecycle.beginDrain()
  complete(true)
  await late
  expect(lifecycle.coreReady()).toBe(false)
  expect(lifecycle.voiceReady()).toBe(false)
})

test('failed probe can recover without inventing ready status', async () => {
  const probe = jest.fn().mockRejectedValueOnce(new Error('private provider error')).mockResolvedValueOnce(true)
  const lifecycle = new VoiceLifecycle(() => true, probe, () => 1000)
  await lifecycle.refresh()
  expect(lifecycle.voiceReady()).toBe(false)
  await lifecycle.refresh()
  expect(lifecycle.voiceReady()).toBe(true)
})

test('release guard rejects unsafe config without exposing secrets', () => {
  expect(() => validateVoiceRelease({})).not.toThrow()
  const config = {
    TALKORA_PRODUCTION_VOICE_GUARD:'true', NODE_ENV:'production',
    JWT_SECRET:'a'.repeat(40), TALKORA_SERVICE_KEY:'b'.repeat(40),
    MONGODB_URI:'mongodb://private-host/db', AZURE_SPEECH_KEY:'private-key', SARVAM_API_KEY:'private-key',
    SPEECH_PROVIDER:'sarvam', SARVAM_STT_MODEL:'saaras:v4', TALKORA_VOICE_CAPACITY_ENABLED:'true',
    CLASS2_SHARED_BRAIN_ENABLED:'true', TALKORA_CLASS1_QWEN_PILOT:'true'
  }
  expect(() => validateVoiceRelease(config)).not.toThrow()
  const universal = {...config, TALKORA_UNIVERSAL_VOICE_ENABLED:'true', TALKORA_SHARED_BRAIN_ENABLED:'true', TALKORA_REALTIME_STT_ENABLED:'true', TALKORA_UNIVERSAL_VOICE_LEVELS:'g04-l02', TALKORA_SHARED_BRAIN_LEVELS:'g04-l02'}
  expect(() => validateVoiceRelease(universal)).not.toThrow()
  expect(() => validateVoiceRelease({...universal,TALKORA_UNIVERSAL_VOICE_LEVELS:'*'})).toThrow(/exact reviewed level allowlists/)
  expect(() => validateVoiceRelease({...universal,TALKORA_SHARED_BRAIN_LEVELS:'g04-l03'})).toThrow(/exact reviewed level allowlists/)
  expect(() => validateVoiceRelease({...config, JWT_SECRET:'short-secret', CLASS2_LOCAL_QWEN_ENABLED:'true'})).toThrow(/JWT_SECRET/)
  expect(() => validateVoiceRelease({...config,TALKORA_CLASS1_AI_URL:'https://brain.example.invalid'})).toThrow(/TALKORA_BRAIN_REMOTE_APPROVED/)
  expect(() => validateVoiceRelease({...config,TALKORA_CLASS1_AI_URL:'https://brain.example.invalid',TALKORA_BRAIN_REMOTE_APPROVED:'YES'})).not.toThrow()
  expect(() => validateVoiceRelease({...config,TALKORA_CLASS1_AI_URL:'http://brain.example.invalid',TALKORA_BRAIN_REMOTE_APPROVED:'YES'})).toThrow(/TALKORA_CLASS1_AI_URL/)
  try { validateVoiceRelease({...config, TALKORA_CLASS1_AI_URL:'https://private-host/secret'}) }
  catch (error) { expect(String(error)).not.toContain('private-host') }
})

test('idle HTTP server drains cleanly', async () => {
  const server = createServer((_req,res) => res.end('ok'))
  await new Promise<void>(resolve => server.listen(0,'127.0.0.1',resolve))
  expect(await drainHttp(server,1000)).toBe(true)
  expect(server.listening).toBe(false)
})

test('readiness probes configured origin without redirecting or leaking key',async()=>{
 const key='k'.repeat(40),config={TALKORA_CLASS1_AI_URL:'https://brain.example.invalid',TALKORA_SERVICE_KEY:key}
 const fetcher=jest.fn(async (_url:string,_options:RequestInit)=>new Response(JSON.stringify({ready:true}),{status:200}))
 expect(await probeLocalBrain(fetcher as unknown as typeof fetch,config)).toBe(true)
 expect(fetcher).toHaveBeenCalledWith('https://brain.example.invalid/v1/brain/ready',expect.objectContaining({redirect:'error',headers:{'X-Talkora-Service-Key':key}}))
 expect(await probeLocalBrain(fetcher as unknown as typeof fetch,{...config,TALKORA_CLASS1_AI_URL:'http://public.example.invalid'})).toBe(false)
 expect(fetcher).toHaveBeenCalledTimes(1)
})
