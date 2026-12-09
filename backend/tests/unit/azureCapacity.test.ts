import { ProviderAdmission, leasedAzureResponse } from '../../src/providers/voice/azure-capacity'

test('bounded FIFO admission releases on cancellation and rejects excess requests', async () => {
  const gate = new ProviderAdmission(1,2,1000)
  const a = await gate.acquire()
  const b = gate.acquire()
  const abort = new AbortController()
  const c = gate.acquire(abort.signal)
  await expect(gate.acquire()).rejects.toMatchObject({statusCode:503})
  abort.abort()
  await expect(c).rejects.toMatchObject({statusCode:503})
  a()
  const release = await b
  expect(gate.snapshot()).toMatchObject({active:1,queued:0})
  release();release()
  expect(gate.snapshot()).toMatchObject({active:0,queued:0})
})
test('a stalled queue expires without leaking permits',async()=>{
  const gate=new ProviderAdmission(1,1,10)
  const a=await gate.acquire()
  await expect(gate.acquire()).rejects.toMatchObject({statusCode:503})
  a()
  const b=await gate.acquire();b()
  expect(gate.snapshot()).toMatchObject({active:0,queued:0})
})
test('REST lease survives response headers and releases on EOF and abort',async()=>{
  const gate=new ProviderAdmission(1,0,100)
  const a=await gate.acquire()
  const signal=new AbortController()
  const response=leasedAzureResponse(new Response(new Uint8Array(512)),a,signal.signal)
  expect(gate.snapshot().active).toBe(1)
  expect((await response.arrayBuffer()).byteLength).toBe(512)
  expect(gate.snapshot().active).toBe(0)
  const b=await gate.acquire()
  const stalled=leasedAzureResponse(new Response(new ReadableStream({start(){}})),b,signal.signal)
  signal.abort()
  await expect(stalled.arrayBuffer()).rejects.toBeTruthy()
  expect(gate.snapshot().active).toBe(0)
})
test('synthetic concurrent burst never exceeds active or queued limits',async()=>{
  const gate=new ProviderAdmission(2,4,1000)
  let peak=0
  const result=await Promise.all(Array.from({length:40},async()=>{
    try {
      const release=await gate.acquire()
      peak=Math.max(peak,gate.snapshot().active)
      await new Promise(resolve=>setTimeout(resolve,5))
      release();return true
    } catch {return false}
  }))
  expect(peak).toBe(2)
  expect(result.filter(Boolean)).toHaveLength(6)
  expect(gate.snapshot()).toMatchObject({active:0,queued:0,rejected:34})
})
