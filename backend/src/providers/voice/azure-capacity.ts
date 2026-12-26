import { distributedRuntimeEnabled,providerRuntime } from '../../services/runtime/redis-coordination'
import { ApiError } from '../../utils/ApiError'
import { logger } from '../../utils/logger'

export function capacityInt(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name]
  if (raw === undefined) return fallback
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw)) || Number(raw) < min || Number(raw) > max)
    throw new Error('Invalid capacity configuration: ' + name)
  return Number(raw)
}
type Release = () => void
type Waiter = { grant: () => void; fail: () => void }

export class ProviderAdmission {
  private active = 0
  private waiting: Waiter[] = []
  private rejected = 0
  constructor(readonly capacity: number, readonly maxQueued: number, readonly waitMs: number) {}
  snapshot() { return { active: this.active, queued: this.waiting.length, capacity: this.capacity, rejected: this.rejected } }
  private lease(): Release {
    this.active++
    let released = false
    return () => {
      if (released) return
      released = true; this.active--
      this.waiting.shift()?.grant()
    }
  }
  acquire(signal?: AbortSignal): Promise<Release> {
    if (signal?.aborted) return Promise.reject(ApiError.serviceUnavailable('TTS_CANCELLED'))
    if (this.active < this.capacity && this.waiting.length === 0) return Promise.resolve(this.lease())
    if (this.waiting.length >= this.maxQueued) {
      this.rejected++
      return Promise.reject(ApiError.serviceUnavailable('TTS_CAPACITY_BUSY'))
    }
    return new Promise((resolve, reject) => {
      let done = false
      const remove = () => {
        clearTimeout(timer); signal?.removeEventListener('abort', waiter.fail)
        const index = this.waiting.indexOf(waiter)
        if (index >= 0) this.waiting.splice(index,1)
      }
      const waiter: Waiter = {
        grant: () => {
          if (done) return
          done = true; remove(); resolve(this.lease())
        },
        fail: () => {
          if (done) return
          done = true; remove(); this.rejected++
          reject(ApiError.serviceUnavailable(signal?.aborted ? 'TTS_CANCELLED' : 'TTS_CAPACITY_BUSY'))
        },
      }
      const timer = setTimeout(waiter.fail, this.waitMs)
      this.waiting.push(waiter)
      signal?.addEventListener('abort', waiter.fail, { once:true })
      if (signal?.aborted) waiter.fail()
    })
  }
}

let rest: ProviderAdmission | undefined
export async function acquireAzureRest(signal: AbortSignal): Promise<Release | undefined> {
  if(distributedRuntimeEnabled())return providerRuntime('azure',signal)
  if (process.env.TALKORA_VOICE_CAPACITY_ENABLED !== 'true') return undefined
  rest ??= new ProviderAdmission(capacityInt('TALKORA_AZURE_REST_MAX_ACTIVE',2,1,16),
    capacityInt('TALKORA_AZURE_REST_MAX_QUEUED',4,0,32), capacityInt('TALKORA_AZURE_REST_QUEUE_WAIT_MS',250,50,2000))
  const start=Date.now()
  try {
    const release=await rest.acquire(signal)
    logger.info('Azure REST admission', { queueMs:Date.now()-start, ...rest.snapshot() })
    return release
  } catch (error) {
    logger.warn('Azure REST capacity unavailable', rest.snapshot())
    throw error
  }
}

/** Keep the REST lease until EOF, cancellation, error or upstream deadline,
 * not merely response headers. Bound bytes even on the buffered path. */
export function leasedAzureResponse(response: Response, release: Release, signal: AbortSignal): Response {
  if (!response.body) { release(); return response }
  const reader=response.body.getReader()
  let ended=false, bytes=0
  let controller: ReadableStreamDefaultController<Uint8Array>
  const finish=() => {
    if (ended) return false
    ended=true; signal.removeEventListener('abort', abort); release(); return true
  }
  const cancelReader=()=>{void reader.cancel().catch(()=>undefined).finally(()=>{try{reader.releaseLock()}catch{/* released */}})}
  const abort=()=>{if(finish()){cancelReader();controller.error(ApiError.serviceUnavailable('TTS_CANCELLED'))}}
  const body=new ReadableStream<Uint8Array>({
    start(c){controller=c;signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort()},
    async pull(c){
      try{
        const next=await reader.read()
        if(ended)return
        if(next.done){finish();reader.releaseLock();c.close();return}
        bytes+=next.value.byteLength
        if(bytes>8*1024*1024)throw ApiError.provider('TTS_AUDIO_TOO_LARGE')
        c.enqueue(next.value)
      }catch(error){if(finish()){cancelReader();c.error(error)}}
    },
    cancel(){if(finish())cancelReader()},
  },{highWaterMark:0})
  return new Response(body,{status:response.status,statusText:response.statusText,headers:response.headers})
}
