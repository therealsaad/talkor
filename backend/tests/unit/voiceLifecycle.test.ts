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
  const universal = {...config, TALKORA_UNIVERSAL_VOICE_ENABLED:'true', TALKORA_SHARED_BRAIN_ENABLED:'true',
    TALKORA_REALTIME_STT_ENABLED:'true', TALKORA_REALTIME_STT_PRODUCTION_APPROVED:'YES',
    TALKORA_EXPECTED_BACKEND_REPLICAS:'1', TALKORA_UNIVERSAL_VOICE_LEVELS:'g04-l02',
    TALKORA_SHARED_BRAIN_LEVELS:'g04-l02'}
  expect(() => validateVoiceRelease(universal)).not.toThrow()
  expect(() => validateVoiceRelease({...universal,TALKORA_UNIVERSAL_VOICE_LEVELS:'*'})).toThrow(/exact reviewed level allowlists/)
  expect(() => validateVoiceRelease({...universal,TALKORA_SHARED_BRAIN_LEVELS:'g04-l03'})).toThrow(/exact reviewed level allowlists/)
  expect(() => validateVoiceRelease({...config, JWT_SECRET:'short-secret', CLASS2_LOCAL_QWEN_ENABLED:'true'})).toThrow(/JWT_SECRET/)
  expect(() => validateVoiceRelease({...config,TALKORA_CLASS1_AI_URL:'https://brain.example.invalid'})).toThrow(/TALKORA_BRAIN_REMOTE_APPROVED/)
  expect(() => validateVoiceRelease({...config,TALKORA_CLASS1_AI_URL:'https://brain.example.invalid',TALKORA_BRAIN_REMOTE_APPROVED:'YES'})).not.toThrow()
  expect(() => validateVoiceRelease({...config,TALKORA_CLASS1_AI_URL:'http://brain.example.invalid',TALKORA_BRAIN_REMOTE_APPROVED:'YES'})).toThrow(/TALKORA_CLASS1_AI_URL/)
  expect(() => validateVoiceRelease({...config,TALKORA_REALTIME_STT_ENABLED:'true'}))
    .toThrow(/TALKORA_REALTIME_STT_PRODUCTION_APPROVED/)
  expect(() => validateVoiceRelease({...config,TALKORA_GUIDED_REALTIME_STT_ENABLED:'true'}))
    .toThrow(/TALKORA_REALTIME_STT_PRODUCTION_APPROVED/)
  expect(() => validateVoiceRelease({...config,TALKORA_GUIDED_REALTIME_STT_ENABLED:'true',
    TALKORA_REALTIME_STT_PRODUCTION_APPROVED:'YES',TALKORA_GUIDED_REALTIME_PRODUCTION_APPROVED:'YES',
    TALKORA_EXPECTED_BACKEND_REPLICAS:'1'})).toThrow(/TALKORA_REALTIME_STT_ENABLED/)
  const baseRealtime={...config,TALKORA_REALTIME_STT_ENABLED:'true',
    TALKORA_REALTIME_STT_PRODUCTION_APPROVED:'YES',TALKORA_EXPECTED_BACKEND_REPLICAS:'1'}
  expect(() => validateVoiceRelease(baseRealtime)).not.toThrow()
  const guidedRealtime={...baseRealtime,TALKORA_GUIDED_REALTIME_STT_ENABLED:'true',
    TALKORA_GUIDED_REALTIME_PRODUCTION_APPROVED:'YES'}
  expect(() => validateVoiceRelease(guidedRealtime)).not.toThrow()
  expect(() => validateVoiceRelease({...config,TALKORA_REVIEW_REALTIME_STT_ENABLED:'true'}))
    .toThrow(/TALKORA_REALTIME_STT_ENABLED/)
  expect(() => validateVoiceRelease({...baseRealtime,TALKORA_REVIEW_REALTIME_STT_ENABLED:'true'}))
    .toThrow(/TALKORA_REVIEW_VOICE_RUNTIME_ENABLED/)
  expect(() => validateVoiceRelease({...baseRealtime,TALKORA_REVIEW_REALTIME_STT_ENABLED:'true',
    TALKORA_REVIEW_VOICE_RUNTIME_ENABLED:'true'})).not.toThrow()
  expect(() => validateVoiceRelease({...guidedRealtime,TALKORA_EXPECTED_BACKEND_REPLICAS:'2'}))
    .toThrow(/TALKORA_EXPECTED_BACKEND_REPLICAS=1/)
  expect(() => validateVoiceRelease({...guidedRealtime,TALKORA_EXPECTED_BACKEND_REPLICAS:'2',
    TALKORA_DISTRIBUTED_VOICE_ADMISSION_ENABLED:'true',
    TALKORA_DISTRIBUTED_REALTIME_STATE_ENABLED:'true',
    TALKORA_REDIS_STATE_ENCRYPTION_KEY:Buffer.alloc(32,2).toString('base64')})).not.toThrow()
  expect(() => validateVoiceRelease({...guidedRealtime,TALKORA_EXPECTED_BACKEND_REPLICAS:'2',
    TALKORA_DISTRIBUTED_VOICE_ADMISSION_ENABLED:'true',
    TALKORA_DISTRIBUTED_REALTIME_STATE_ENABLED:'true',
    TALKORA_REDIS_STATE_ENCRYPTION_KEY:Buffer.alloc(32,2).toString('base64'),
    TALKORA_PROGRESSIVE_SUPPORT_ENABLED:'true'})).toThrow(/TALKORA_EXPECTED_BACKEND_REPLICAS/)
  const multiReplicaRedis={
    ...guidedRealtime,TALKORA_EXPECTED_BACKEND_REPLICAS:'2',
    TALKORA_DISTRIBUTED_VOICE_ADMISSION_ENABLED:'true',
    TALKORA_DISTRIBUTED_REALTIME_STATE_ENABLED:'true',
    TALKORA_REDIS_STATE_ENCRYPTION_KEY:Buffer.alloc(32,2).toString('base64'),
  }
  for(const flag of [
    'TALKORA_GUIDED_PROGRESSIVE_ENABLED',
    'TALKORA_REVIEW_PROGRESSIVE_ENABLED',
    'TALKORA_COLOURS_GUIDED_PROGRESSIVE_ENABLED',
  ] as const){
    expect(() => validateVoiceRelease({...multiReplicaRedis,[flag]:'true'})).not.toThrow()
  }
  expect(() => validateVoiceRelease({...guidedRealtime,TALKORA_GUIDED_REALTIME_PRODUCTION_APPROVED:'NO'}))
    .toThrow(/TALKORA_GUIDED_REALTIME_PRODUCTION_APPROVED/)
  expect(() => validateVoiceRelease({...guidedRealtime,TALKORA_COLOURS_GUIDED_REALTIME_STT_ENABLED:'true',
    TALKORA_GUIDED_REALTIME_STT_ENABLED:'false'})).toThrow(/TALKORA_GUIDED_REALTIME_STT_ENABLED/)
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

import {REQUIRED_SEMANTIC_EVALUATION_POLICY,requiredBrainSemanticFlags,semanticRegistryFingerprints} from '../../src/services/semantic-capabilities'
import {UNIVERSAL_SEMANTIC_VERSION} from '../../src/services/universal-semantic-answer'
test('cloud readiness rejects an outdated but warm brain and disabled semantic scopes',async()=>{
 const config={
  TALKORA_CLOUD_DEPLOYMENT_GUARD:'YES',TALKORA_CLASS1_AI_URL:'https://brain.example.invalid',TALKORA_SERVICE_KEY:'b'.repeat(40),
  TALKORA_QWEN_EXPECTED_MODEL:'qwen3:4b-instruct',TALKORA_GUIDED_QWEN_ENABLED:'true',TALKORA_GUIDED_CONVERSATION_ENABLED:'true',
  TALKORA_UNIVERSAL_SEMANTIC_ENABLED:'true',TALKORA_QWEN_FIRST_VALIDATION_ENABLED:'true',TALKORA_HELLO_LESSON_WIDE_ENABLED:'true',
  TALKORA_COLOURS_LESSON_WIDE_ENABLED:'true',TALKORA_SEMANTIC_RECALL_ENABLED:'true',TALKORA_SEMANTIC_MULTILINGUAL_ENABLED:'true',
  TALKORA_CLASS2_SEMANTIC_STAFF_ENABLED:'true',TALKORA_SEMANTIC_EVALUATION_MODE:'approve'
 }
 const capability={version:UNIVERSAL_SEMANTIC_VERSION,model:'qwen3:4b-instruct',evaluationPolicy:REQUIRED_SEMANTIC_EVALUATION_POLICY,
  inferenceVerified:false,studentReleaseCertified:false,registries:semanticRegistryFingerprints(),
  enabledFlags:Object.fromEntries(requiredBrainSemanticFlags(config).map(k=>[k,true]))}
 const probe=(body:unknown,override={})=>probeLocalBrain(jest.fn(async(url:string)=>new Response(JSON.stringify(url.endsWith('/ready')?{ready:true}:body),{status:200})) as unknown as typeof fetch,{...config,...override})
 await expect(probe(capability)).resolves.toBe(true)
 await expect(probe({...capability,evaluationPolicy:'outdated'})).resolves.toBe(false)
 await expect(probe({...capability,enabledFlags:{}})).resolves.toBe(false)
 await expect(probe({...capability,registries:{}})).resolves.toBe(false)
 await expect(probe(capability,{TALKORA_SEMANTIC_EVALUATION_MODE:'shadow'})).resolves.toBe(false)
})


test('cloud semantic readiness requires an exact approved Mixlayer→Bytez→local provider chain',async()=>{
 const config={
  TALKORA_CLOUD_DEPLOYMENT_GUARD:'YES',
  TALKORA_CLOUD_STUDENT_TRAFFIC_ENABLED:'YES',
  TALKORA_CLASS1_AI_URL:'https://brain.example.invalid',
  TALKORA_SERVICE_KEY:'b'.repeat(40),
  TALKORA_QWEN_EXPECTED_MODEL:'qwen3:4b-instruct',
  TALKORA_EXPECTED_BRAIN_PROVIDER_CHAIN:'mixlayer,bytez,ollama',
  TALKORA_EXPECTED_BRAIN_PRIMARY_MODEL:'qwen/qwen3.5-4b-free',
  TALKORA_EXPECTED_BRAIN_FALLBACK_MODEL:'qwen3:4b-instruct',
  TALKORA_GUIDED_QWEN_ENABLED:'true',
  TALKORA_GUIDED_CONVERSATION_ENABLED:'true',
  TALKORA_UNIVERSAL_SEMANTIC_ENABLED:'true',
  TALKORA_QWEN_FIRST_VALIDATION_ENABLED:'true',
  TALKORA_HELLO_LESSON_WIDE_ENABLED:'true',
  TALKORA_COLOURS_LESSON_WIDE_ENABLED:'true',
  TALKORA_SEMANTIC_RECALL_ENABLED:'true',
  TALKORA_SEMANTIC_MULTILINGUAL_ENABLED:'true',
  TALKORA_CLASS2_SEMANTIC_STAFF_ENABLED:'true',
  TALKORA_SEMANTIC_EVALUATION_MODE:'approve'
 }
 const chain=[
  {provider:'mixlayer',model:'qwen/qwen3.5-4b-free'},
  {provider:'bytez',model:'Qwen/Qwen3-4B-Instruct-2507'},
  {provider:'ollama',model:'qwen3:4b-instruct'}
 ]
 const capability={
  version:UNIVERSAL_SEMANTIC_VERSION,
  model:'qwen3:4b-instruct',
  evaluationPolicy:REQUIRED_SEMANTIC_EVALUATION_POLICY,
  inferenceVerified:false,
  studentReleaseCertified:false,
  registries:semanticRegistryFingerprints(),
  enabledFlags:Object.fromEntries(requiredBrainSemanticFlags(config).map(k=>[k,true])),
  providerChain:chain,
  primaryProvider:'mixlayer',
  primaryModel:'qwen/qwen3.5-4b-free',
  runtimeMode:'approved-production-candidate',
  studentTrafficGateEnabled:true,
  remoteContextVerified:false,
 }
 const probe=(body:unknown)=>probeLocalBrain(jest.fn(async(url:string)=>new Response(
  JSON.stringify(url.endsWith('/ready')?{ready:true}:body),{status:200}
 )) as unknown as typeof fetch,config)
 await expect(probe(capability)).resolves.toBe(true)
 await expect(probe({...capability,primaryModel:'Qwen/Qwen3-4B-Instruct-2507'})).resolves.toBe(false)
 await expect(probe({...capability,providerChain:chain.slice(0,2)})).resolves.toBe(false)
 await expect(probe({...capability,studentTrafficGateEnabled:false})).resolves.toBe(false)
})


test('review realtime requires the shared global realtime release gate, not guided approval', () => {
  const approved = {
    TALKORA_PRODUCTION_VOICE_GUARD: 'true',
    NODE_ENV: 'production',
    JWT_SECRET: 'a'.repeat(40),
    TALKORA_SERVICE_KEY: 'b'.repeat(40),
    MONGODB_URI: 'mongodb://private-host/db',
    AZURE_SPEECH_KEY: 'private-key',
    SARVAM_API_KEY: 'private-key',
    SPEECH_PROVIDER: 'sarvam',
    SARVAM_STT_MODEL: 'saaras:v4',
    TALKORA_VOICE_CAPACITY_ENABLED: 'true',
    CLASS2_SHARED_BRAIN_ENABLED: 'true',
    TALKORA_CLASS1_QWEN_PILOT: 'true',
    TALKORA_REALTIME_STT_ENABLED: 'true',
    TALKORA_REVIEW_VOICE_RUNTIME_ENABLED: 'true',
    TALKORA_REVIEW_REALTIME_STT_ENABLED: 'true',
    TALKORA_REALTIME_STT_PRODUCTION_APPROVED: 'YES',
    TALKORA_EXPECTED_BACKEND_REPLICAS: '1',
  }

  // Review is separately opt-in, but inherits the shared realtime production
  // gate and its single-replica ticket/session-affinity constraint.
  // It must not inherit the guided-school-specific approval requirement.
  expect(() => validateVoiceRelease(approved)).not.toThrow()
  expect(() => validateVoiceRelease({ ...approved, TALKORA_REALTIME_STT_ENABLED: 'false' }))
    .toThrow(/TALKORA_REALTIME_STT_ENABLED/)
  expect(() => validateVoiceRelease({ ...approved, TALKORA_REALTIME_STT_PRODUCTION_APPROVED: 'NO' }))
    .toThrow(/TALKORA_REALTIME_STT_PRODUCTION_APPROVED/)
  expect(() => validateVoiceRelease({ ...approved, TALKORA_EXPECTED_BACKEND_REPLICAS: '2' }))
    .toThrow(/TALKORA_EXPECTED_BACKEND_REPLICAS=1/)
})
