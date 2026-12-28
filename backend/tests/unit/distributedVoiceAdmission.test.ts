import {createClient} from '@redis/client'
import {randomBytes} from 'node:crypto'
import {
 RedisVoiceAdmission,RedisRealtimeState,distributedVoiceCapacity,prepareDistributedVoiceAdmission,
 acquireDistributedVoiceAdmission,closeDistributedVoiceAdmission,storeDistributedRealtimeState,
 consumeDistributedRealtimeState,distributedRealtimeStateEnabled,
} from '../../src/services/distributed-voice-admission'
import {issueGuidedRecognitionReceipt,consumeGuidedRecognitionReceipt} from '../../src/services/guided-recognition-receipts'
import {issueGuidedProgressiveReply,consumeGuidedProgressiveReply} from '../../src/services/guided-progressive-reply'

const redisUrl=process.env.TALKORA_REDIS_TEST_URL
const integration=Boolean(redisUrl)
jest.setTimeout(15_000)
const pause=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms))
const makeNamespace=()=>`talkora:jest:{voice-${randomBytes(8).toString('hex')}}`

async function waitFor(predicate:()=>Promise<boolean>,timeoutMs=1_000){
 const deadline=Date.now()+timeoutMs
 while(Date.now()<deadline){
  if(await predicate())return
  await pause(10)
 }
 throw new Error('Redis condition timed out')
}

describe('distributed voice capacity configuration',()=>{
 it('uses one consistent global and per-school ceiling for every Redis voice path',()=>{
  const previousActive=process.env.TALKORA_DISTRIBUTED_VOICE_MAX_ACTIVE
  const previousSchool=process.env.TALKORA_DISTRIBUTED_VOICE_MAX_PER_SCHOOL
  process.env.TALKORA_DISTRIBUTED_VOICE_MAX_ACTIVE='7'
  process.env.TALKORA_DISTRIBUTED_VOICE_MAX_PER_SCHOOL='3'
  try{
   expect(distributedVoiceCapacity()).toEqual({maxActive:7,maxPerSchool:3})
  }finally{
   if(previousActive===undefined)delete process.env.TALKORA_DISTRIBUTED_VOICE_MAX_ACTIVE
   else process.env.TALKORA_DISTRIBUTED_VOICE_MAX_ACTIVE=previousActive
   if(previousSchool===undefined)delete process.env.TALKORA_DISTRIBUTED_VOICE_MAX_PER_SCHOOL
   else process.env.TALKORA_DISTRIBUTED_VOICE_MAX_PER_SCHOOL=previousSchool
  }
 })
})

;(integration?describe:describe.skip)('distributed guided voice admission',()=>{
 let clientA:ReturnType<typeof createClient>
 let clientB:ReturnType<typeof createClient>
 let namespace:string
 let gateA:RedisVoiceAdmission
 let gateB:RedisVoiceAdmission

 beforeAll(async()=>{
  clientA=createClient({url:redisUrl,disableOfflineQueue:true})
  clientB=createClient({url:redisUrl,disableOfflineQueue:true})
  clientA.on('error',()=>undefined)
  clientB.on('error',()=>undefined)
  await Promise.all([clientA.connect(),clientB.connect()])
  namespace=makeNamespace()
  gateA=new RedisVoiceAdmission(clientA,namespace,5_000)
  gateB=new RedisVoiceAdmission(clientB,namespace,5_000)
 })
 afterAll(async()=>{
  if(clientA?.isReady){
   const keys=await clientA.keys(namespace+'*')
   if(keys.length)await clientA.del(keys)
  }
  if(clientA?.isOpen)clientA.destroy()
  if(clientB?.isOpen)clientB.destroy()
 })

 it('shares global, per-school and duplicate-student limits across clients',async()=>{
  const releaseA=await gateA.acquire({id:'student-a',schoolId:'school-a'},2,1)
  expect(releaseA).toEqual(expect.any(Function))
  // A second worker cannot acquire the same student's lease.
  await expect(gateB.acquire({id:'student-a',schoolId:'school-a'},2,1)).resolves.toBeNull()
  // Per-school capacity is independent of the global active limit.
  await expect(gateB.acquire({id:'student-b',schoolId:'school-a'},2,1)).resolves.toBeNull()
  const releaseB=await gateB.acquire({id:'student-c',schoolId:'school-b'},2,1)
  expect(releaseB).toEqual(expect.any(Function))
  // Global capacity is shared across schools and Node client instances.
  await expect(gateA.acquire({id:'student-d',schoolId:'school-c'},2,2)).resolves.toBeNull()

  releaseA!()
  releaseA!()
  await waitFor(async()=>await clientB.zCard(namespace+':active')===1)
  const releaseC=await gateB.acquire({id:'student-b',schoolId:'school-a'},2,1)
  expect(releaseC).toEqual(expect.any(Function))
  // Per-school keys must carry bounded TTLs while leases are active. Check
  // before release so the 2x lease cleanup window cannot naturally elapse.
  const schoolKeys=await clientB.keys(namespace+':school:*')
  expect(schoolKeys.length).toBe(2)
  const schoolTtls=await Promise.all(schoolKeys.map(key=>clientB.pTTL(key)))
  expect(schoolTtls.every(ttl=>ttl>0&&ttl<=10_000)).toBe(true)
  releaseB!()
  releaseC!()
  await waitFor(async()=>await clientB.zCard(namespace+':active')===0)
  // Redis deletes an empty sorted set when its last member is removed.
  expect(await clientB.keys(namespace+':school:*')).toHaveLength(0)
 })

 it('renews active leases beyond their initial expiry until the owner releases',async()=>{
  const release=await gateA.acquire({id:'long-turn',schoolId:'school-a'},1,1)
  expect(release).toEqual(expect.any(Function))
  await pause(5_300)
  await expect(gateB.acquire({id:'other-turn',schoolId:'school-b'},1,1)).resolves.toBeNull()
  release!()
  await waitFor(async()=>await clientB.zCard(namespace+':active')===0)
  const recovered=await gateB.acquire({id:'other-turn',schoolId:'school-b'},1,1)
  expect(recovered).toEqual(expect.any(Function))
  recovered!()
 })

 it('fails closed when its Redis client is not ready',async()=>{
  const offline=createClient({url:redisUrl,disableOfflineQueue:true})
  const gate=new RedisVoiceAdmission(offline,namespace+':offline',5_000)
  await expect(gate.acquire({id:'student',schoolId:'school'},1,1))
   .rejects.toThrow('Distributed voice admission unavailable')
  if(offline.isOpen)offline.destroy()
 })
})

;(integration?describe:describe.skip)('distributed voice startup contract',()=>{
 it('requires Redis and verifies Lua execution before acquiring a global lease',async()=>{
  const names=[
   'TALKORA_DISTRIBUTED_VOICE_ADMISSION_ENABLED','TALKORA_REDIS_URL',
   'TALKORA_REDIS_VOICE_NAMESPACE','TALKORA_GUIDED_ADMISSION_LEASE_MS',
  ] as const
  const saved=new Map(names.map(name=>[name,process.env[name]]))
  const namespace=makeNamespace()
  const observer=createClient({url:redisUrl,disableOfflineQueue:true})
  observer.on('error',()=>undefined)
  await observer.connect()
  try{
   process.env.TALKORA_DISTRIBUTED_VOICE_ADMISSION_ENABLED='true'
   process.env.TALKORA_REDIS_URL=redisUrl
   process.env.TALKORA_REDIS_VOICE_NAMESPACE=namespace
   process.env.TALKORA_GUIDED_ADMISSION_LEASE_MS='5000'
   await expect(prepareDistributedVoiceAdmission())
    .resolves.toEqual({enabled:true,coordination:'redis-distributed'})
   const release=await acquireDistributedVoiceAdmission(
    {id:'preflight-student',schoolId:'preflight-school'},1,1)
   expect(release).toEqual(expect.any(Function))
   release!()
   await waitFor(async()=>await observer.zCard(namespace+':active')===0)
  }finally{
   await closeDistributedVoiceAdmission()
   if(observer.isOpen)observer.destroy()
   for(const name of names){
    const previous=saved.get(name)
    if(previous===undefined)delete process.env[name]
    else process.env[name]=previous
   }
  }
 })
})


;(integration?describe:describe.skip)('encrypted distributed realtime state',()=>{
 let clientA:ReturnType<typeof createClient>
 let clientB:ReturnType<typeof createClient>
 let namespace:string
 const encryptionKey=Buffer.alloc(32,73)
 beforeAll(async()=>{
  clientA=createClient({url:redisUrl,disableOfflineQueue:true})
  clientB=createClient({url:redisUrl,disableOfflineQueue:true})
  clientA.on('error',()=>undefined);clientB.on('error',()=>undefined)
  await Promise.all([clientA.connect(),clientB.connect()])
  namespace=makeNamespace()
 })
 afterAll(async()=>{
  if(clientA?.isReady){
   const keys=await clientA.keys(namespace+'*')
   if(keys.length)await clientA.del(keys)
  }
  if(clientA?.isOpen)clientA.destroy()
  if(clientB?.isOpen)clientB.destroy()
 })

 it('keeps ticket/receipt payloads encrypted and consumes each reference once across clients',async()=>{
  const a=new RedisRealtimeState(clientA,encryptionKey,namespace)
  const b=new RedisRealtimeState(clientB,encryptionKey,namespace)
  const ticketId=randomBytes(24).toString('hex')
  const ticketPayload={token:'private-bearer-token',studentId:'student-secret',guidedPrompt:'signed-prompt'}
  await a.put('ticket',ticketId,ticketPayload,5000)
  const ticketKey=a.redisKey('ticket',ticketId)
  const sealed=await clientA.get(ticketKey)
  expect(sealed).toBeTruthy()
  expect(sealed).not.toContain(ticketPayload.token)
  expect(sealed).not.toContain(ticketPayload.studentId)
  expect(await clientB.pTTL(ticketKey)).toBeGreaterThan(0)
  const ticketConsumers=await Promise.all([
   a.take('ticket',ticketId),b.take('ticket',ticketId),
  ])
  expect(ticketConsumers.filter(Boolean)).toHaveLength(1)
  expect(ticketConsumers.filter(Boolean)[0]).toEqual(ticketPayload)
  expect(await a.take('ticket',ticketId)).toBeNull()

  const receiptId=randomBytes(24).toString('hex')
  const receiptPayload={transcript:'private child transcript',languageCode:'hi-IN'}
  await a.put('recognition',receiptId,{binding:'scope-a',result:receiptPayload},5000,'scope-a')
  const receiptKey=a.redisKey('recognition',receiptId,'scope-a')
  const receiptCiphertext=await clientA.get(receiptKey)
  expect(receiptCiphertext).toBeTruthy()
  expect(receiptCiphertext).not.toContain(receiptPayload.transcript)
  // A different authorization binding derives a different Redis key and
  // cannot burn the legitimate receipt by presenting the same reference.
  expect(await b.take('recognition',receiptId,'scope-b')).toBeNull()
  expect(await clientA.exists(receiptKey)).toBe(1)
  const receiptConsumers=await Promise.all([
   a.take('recognition',receiptId,'scope-a'),b.take('recognition',receiptId,'scope-a'),
  ])
  expect(receiptConsumers.filter(Boolean)).toHaveLength(1)
  expect(receiptConsumers.filter(Boolean)[0]).toEqual({binding:'scope-a',result:receiptPayload})
  expect(await b.take('recognition',receiptId,'scope-a')).toBeNull()
 })
})


;(integration?describe:describe.skip)('shared guided recognition receipt integration',()=>{
 let observer:ReturnType<typeof createClient>
 let namespace:string
 const saved=new Map<string,string|undefined>()
 const names=[
  'TALKORA_DISTRIBUTED_VOICE_ADMISSION_ENABLED',
  'TALKORA_DISTRIBUTED_REALTIME_STATE_ENABLED',
  'TALKORA_REDIS_STATE_ENCRYPTION_KEY',
  'TALKORA_REDIS_URL',
  'TALKORA_REDIS_VOICE_NAMESPACE',
 ] as const
 beforeAll(async()=>{
  for(const name of names)saved.set(name,process.env[name])
  namespace=makeNamespace()
  process.env.TALKORA_DISTRIBUTED_VOICE_ADMISSION_ENABLED='true'
  process.env.TALKORA_DISTRIBUTED_REALTIME_STATE_ENABLED='true'
  process.env.TALKORA_REDIS_STATE_ENCRYPTION_KEY=Buffer.alloc(32,91).toString('base64')
  process.env.TALKORA_REDIS_URL=redisUrl!
  process.env.TALKORA_REDIS_VOICE_NAMESPACE=namespace
  observer=createClient({url:redisUrl,disableOfflineQueue:true})
  observer.on('error',()=>undefined)
  await observer.connect()
  await prepareDistributedVoiceAdmission()
 })
 afterAll(async()=>{
  await closeDistributedVoiceAdmission()
  if(observer?.isReady){
   const keys=await observer.keys(namespace+':state:*')
   if(keys.length)await observer.del(keys)
  }
  if(observer?.isOpen)observer.destroy()
  for(const name of names){
   const previous=saved.get(name)
   if(previous===undefined)delete process.env[name]
   else process.env[name]=previous
  }
 })
 it('binds encrypted receipts to the exact activity/session/auth/prompt and consumes once across Redis clients',async()=>{
  const scope={
   activity:'colours-guided-v1',step:'spoken-v2-g04-l01-s01',
   authorization:'Bearer synthetic-student-token',promptTicket:'synthetic-signed-prompt',
  }
  const recognition={transcript:'मी लाल रंग पाहतो.',languageCode:'mr-IN' as const}
  const key=await issueGuidedRecognitionReceipt(scope,recognition)
  expect(key).toMatch(/^[a-f0-9]{48}$/)
  const redisKeys=await observer.keys(namespace+':state:recognition:*')
  expect(redisKeys).toHaveLength(1)
  expect(redisKeys[0]).toContain(':scope:')
  const sealed=await observer.get(redisKeys[0])
  expect(sealed).toBeTruthy()
  expect(sealed).not.toContain(recognition.transcript)
  expect(sealed).not.toContain(scope.authorization)
  expect(sealed).not.toContain(scope.promptTicket)
  expect(await observer.pTTL(redisKeys[0])).toBeGreaterThan(0)

  // A foreign bearer or prompt derives a different key and cannot burn the
  // legitimate receipt. The exact scope can still consume it once.
  expect(await consumeGuidedRecognitionReceipt({...scope,authorization:'Bearer foreign'},key)).toBeNull()
  expect(await consumeGuidedRecognitionReceipt(scope,'a'.repeat(48))).toBeNull()
  expect((await observer.get(redisKeys[0]))?.startsWith(key+':')).toBe(true)
  const replacement={transcript:'मी निळा चेंडू पाहतो.',languageCode:'mr-IN' as const}
  const replacementKey=await issueGuidedRecognitionReceipt(scope,replacement)
  expect(replacementKey).toMatch(/^[a-f0-9]{48}$/)
  expect(replacementKey).not.toBe(key)
  // Issuing another result for the same step replaces the scoped record.
  expect(await consumeGuidedRecognitionReceipt(scope,key)).toBeNull()
  const replacementStored=await observer.get(redisKeys[0])
  expect(replacementStored?.startsWith(replacementKey+':')).toBe(true)
  const consumers=await Promise.all([
   consumeGuidedRecognitionReceipt(scope,replacementKey),
   consumeGuidedRecognitionReceipt(scope,replacementKey),
  ])
  expect(consumers.filter(Boolean)).toHaveLength(1)
  expect(consumers.filter(Boolean)[0]).toEqual(replacement)
  expect(await consumeGuidedRecognitionReceipt(scope,replacementKey)).toBeNull()
 })

 it('stores progressive reply payloads encrypted and consumes their tickets once across workers',async()=>{
  const scope={
   activity:'colours-guided-v1',step:'spoken-v2-g04-l01-s02',
   authorization:'Bearer synthetic-student-token-2',promptTicket:'synthetic-signed-prompt-2',
  }
  const reply={text:'Great work! Now say the red ball.',language:'mr-IN',englishReturn:'The red ball.'}
  const ticket=await issueGuidedProgressiveReply(scope,reply)
  expect(ticket).toMatch(/^[a-f0-9]{48}$/)
  const keys=await observer.keys(namespace+':state:progressive:*')
  expect(keys).toHaveLength(1)
  expect(keys[0]).toContain(':scope:')
  const sealed=await observer.get(keys[0])
  expect(sealed).toBeTruthy()
  expect(sealed).not.toContain(reply.text)
  expect(sealed).not.toContain(reply.englishReturn)
  expect(sealed).not.toContain(scope.authorization)
  expect(sealed).not.toContain(scope.promptTicket)
  expect(await observer.pTTL(keys[0])).toBeGreaterThan(0)

  expect(await consumeGuidedProgressiveReply({...scope,step:'another-step'},ticket)).toBeNull()
  expect(await consumeGuidedProgressiveReply(scope,'b'.repeat(48))).toBeNull()
  expect((await observer.get(keys[0]))?.startsWith(ticket+':')).toBe(true)
  const replacement={text:'Try saying the blue ball.',language:'mr-IN',englishReturn:'The blue ball.'}
  const replacementTicket=await issueGuidedProgressiveReply(scope,replacement)
  expect(replacementTicket).toMatch(/^[a-f0-9]{48}$/)
  expect(replacementTicket).not.toBe(ticket)
  expect(await consumeGuidedProgressiveReply(scope,ticket)).toBeNull()
  const replacementStored=await observer.get(keys[0])
  expect(replacementStored?.startsWith(replacementTicket+':')).toBe(true)
  const consumers=await Promise.all([
   consumeGuidedProgressiveReply(scope,replacementTicket),
   consumeGuidedProgressiveReply(scope,replacementTicket),
  ])
  expect(consumers.filter(Boolean)).toHaveLength(1)
  expect(consumers.filter(Boolean)[0]).toEqual(replacement)
  expect(await consumeGuidedProgressiveReply(scope,replacementTicket)).toBeNull()
 })

})

describe('distributed realtime state startup contract',()=>{
 it('requires shared voice admission and a valid 32-byte encryption key',async()=>{
  const names=[
   'TALKORA_DISTRIBUTED_VOICE_ADMISSION_ENABLED',
   'TALKORA_DISTRIBUTED_REALTIME_STATE_ENABLED',
   'TALKORA_REDIS_STATE_ENCRYPTION_KEY',
   'TALKORA_REDIS_URL',
   'TALKORA_REDIS_VOICE_NAMESPACE',
  ] as const
  const saved=new Map(names.map(name=>[name,process.env[name]]))
  try{
   process.env.TALKORA_DISTRIBUTED_REALTIME_STATE_ENABLED='true'
   delete process.env.TALKORA_DISTRIBUTED_VOICE_ADMISSION_ENABLED
   await expect(prepareDistributedVoiceAdmission())
    .rejects.toThrow('requires distributed voice admission')
   process.env.TALKORA_DISTRIBUTED_VOICE_ADMISSION_ENABLED='true'
   process.env.TALKORA_REDIS_STATE_ENCRYPTION_KEY='invalid-key'
   await expect(prepareDistributedVoiceAdmission())
    .rejects.toThrow('base64-encoded 32-byte key')
   expect(distributedRealtimeStateEnabled()).toBe(true)
  }finally{
   await closeDistributedVoiceAdmission()
   for(const name of names){
    const previous=saved.get(name)
    if(previous===undefined)delete process.env[name]
    else process.env[name]=previous
   }
  }
 })
})
