import {createClient} from 'redis'
import {createHash,randomUUID} from 'node:crypto'
import {ApiError} from '../../utils/ApiError'

export const distributedRuntimeEnabled=()=>process.env.TALKORA_DISTRIBUTED_RUNTIME_ENABLED==='true'
const prefix=()=>process.env.TALKORA_RUNTIME_NAMESPACE||'talkora:local'
const LEASE_MS=120_000
type Client=ReturnType<typeof createClient>
let client:Client|undefined
let heartbeat:ReturnType<typeof setInterval>|undefined
let healthyAt=0
let draining=false

export function runtimeInt(name:string,fallback:number,min:number,max:number){
 const value=process.env[name]
 if(value===undefined)return fallback
 if(!/^\d+$/.test(value)||!Number.isSafeInteger(Number(value))||Number(value)<min||Number(value)>max)throw Error('Invalid runtime configuration: '+name)
 return Number(value)
}
export function validateRuntimeConfig(){
 if(!distributedRuntimeEnabled())return
 const configured=process.env.REDIS_URL
 if(!configured)throw Error('REDIS_URL is required for distributed runtime')
 const url=new URL(configured)
 if(!['redis:','rediss:'].includes(url.protocol)||!url.hostname||url.search||url.hash)throw Error('Invalid Redis URL')
 if(!/^[a-z0-9][a-z0-9:_-]{2,63}$/.test(prefix()))throw Error('Invalid runtime namespace')
 if(process.env.NODE_ENV==='production'&&(!process.env.TALKORA_RUNTIME_NAMESPACE||!url.password||
  (url.protocol!=='rediss:'&&!url.hostname.endsWith('.railway.internal'))))throw Error('Production Redis requires explicit namespace, authentication and private/TLS transport')
}
async function deadline<T>(promise:Promise<T>,ms=1500):Promise<T>{
 let timer:ReturnType<typeof setTimeout>|undefined
 try{return await Promise.race([promise,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error('Runtime coordination unavailable')),ms)})])}
 finally{if(timer)clearTimeout(timer)}
}
export async function openRuntime(){
 if(!distributedRuntimeEnabled())return
 validateRuntimeConfig();draining=false
 client=createClient({url:process.env.REDIS_URL,disableOfflineQueue:true,socket:{connectTimeout:3000,reconnectStrategy:retries=>Math.min(250*2**Math.min(retries,4),4000)}})
 client.on('error',()=>{healthyAt=0})
 try{await deadline(client.connect(),5000);await checkRuntime()}catch{try{await client.disconnect()}catch{};client=undefined;throw Error('Runtime coordination startup failed')}
 heartbeat=setInterval(()=>{void checkRuntime().catch(()=>{healthyAt=0})},2000);heartbeat.unref()
}
async function checkRuntime(){
 if(!client?.isReady||draining)throw Error('Runtime coordination unavailable')
 if(await deadline(client.ping())!=='PONG')throw Error('Runtime coordination unavailable')
 healthyAt=Date.now()
}
export function runtimeReady(){return !distributedRuntimeEnabled()||(!draining&&!!client?.isReady&&Date.now()-healthyAt<6000)}
export function drainRuntime(){draining=true;clearInterval(heartbeat);heartbeat=undefined}
export async function closeRuntime(){
 drainRuntime()
 const current=client;client=undefined
 if(current?.isOpen)try{await deadline(current.quit())}catch{try{await current.disconnect()}catch{}}
}

/** Redis server clock, bounded FIFO admission, shared rolling-minute starts and
 * per-student + per-school exclusion. Only random lease IDs and hashes cross Redis.
 * Redis failure never falls back to an uncoordinated local provider call. */
export const ACQUIRE_RUNTIME_LUA=`
local t=redis.call('TIME')
local now=tonumber(t[1])*1000+math.floor(tonumber(t[2])/1000)
local id=ARGV[1]
local cap=tonumber(ARGV[2])
local queue=tonumber(ARGV[3])
local wait=tonumber(ARGV[4])
local ttl=tonumber(ARGV[5])
local rpm=tonumber(ARGV[6])
local owned=ARGV[7]=='1'
local schoolCap=tonumber(ARGV[8])
redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',now)
redis.call('ZREMRANGEBYSCORE',KEYS[2],'-inf',now)
redis.call('ZREMRANGEBYSCORE',KEYS[3],'-inf',now-60000)
if owned then
 redis.call('ZREMRANGEBYSCORE',KEYS[5],'-inf',now)
 if redis.call('GET',KEYS[4]) then redis.call('ZREM',KEYS[2],id); return -1 end
end
local first=redis.call('ZRANGE',KEYS[2],0,0)[1]
if redis.call('ZCARD',KEYS[1])<cap and (rpm==0 or redis.call('ZCARD',KEYS[3])<rpm) and
 (not first or first==id) and (not owned or redis.call('ZCARD',KEYS[5])<schoolCap) then
 redis.call('ZREM',KEYS[2],id)
 redis.call('ZADD',KEYS[1],now+ttl,id)
 redis.call('PEXPIRE',KEYS[1],ttl+1000)
 if rpm>0 then redis.call('ZADD',KEYS[3],now,id);redis.call('PEXPIRE',KEYS[3],61000) end
 if owned then redis.call('SET',KEYS[4],id,'PX',ttl);redis.call('ZADD',KEYS[5],now+ttl,id);redis.call('PEXPIRE',KEYS[5],ttl+1000) end
 return 1
end
if wait==0 or (not redis.call('ZSCORE',KEYS[2],id) and redis.call('ZCARD',KEYS[2])>=queue) then return -1 end
redis.call('ZADD',KEYS[2],'NX',now+wait,id)
redis.call('PEXPIRE',KEYS[2],wait+1000)
return 0
`
export const RELEASE_RUNTIME_LUA=`
redis.call('ZREM',KEYS[1],ARGV[1])
redis.call('ZREM',KEYS[2],ARGV[1])
if ARGV[2]=='1' then
 if redis.call('GET',KEYS[4])==ARGV[1] then redis.call('DEL',KEYS[4]) end
 redis.call('ZREM',KEYS[5],ARGV[1])
end
return 1
`

type Limits={active:number;queued:number;waitMs:number;rpm?:number;owner?:{id:string;schoolId:string};perSchool?:number}
const hash=(s:string)=>createHash('sha256').update(s).digest('hex')
const delay=(ms:number,signal?:AbortSignal)=>new Promise<void>((resolve,reject)=>{
 const end=()=>{clearTimeout(timer);signal?.removeEventListener('abort',abort);resolve()}
 const abort=()=>{clearTimeout(timer);signal?.removeEventListener('abort',abort);reject(Error('Runtime cancelled'))}
 const timer=setTimeout(end,ms);signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort()
})
export async function acquireRuntime(pool:string,limits:Limits,signal?:AbortSignal):Promise<()=>void>{
 if(!runtimeReady()||!client||draining||signal?.aborted)throw ApiError.serviceUnavailable('Runtime coordination unavailable')
 if(!/^[a-z0-9-]+$/.test(pool))throw Error('Invalid runtime pool')
 const c=client,id=randomUUID(),base=prefix()+':{'+pool+'}',owner=limits.owner
 const keys=[base+':active',base+':queue',base+':starts',base+':owner:'+(owner?hash(owner.schoolId+':'+owner.id):'-'),base+':school:'+(owner?hash(owner.schoolId):'-')]
 const args=[id,String(limits.active),String(limits.queued),String(limits.waitMs),String(LEASE_MS),String(limits.rpm||0),owner?'1':'0',String(limits.perSchool||limits.active)]
 let released=false
 const release=()=>{if(released)return;released=true;void deadline(c.eval(RELEASE_RUNTIME_LUA,{keys,arguments:[id,args[6]]})).catch(()=>{healthyAt=0})}
 const started=performance.now()
 try{
  for(;;){
   if(draining||signal?.aborted||!runtimeReady())throw Error('Runtime cancelled')
   const result=await deadline(c.eval(ACQUIRE_RUNTIME_LUA,{keys,arguments:args}))
   if(result===1){
    if(signal?.aborted||draining){release();throw Error('Runtime cancelled')}
    return release
   }
   if(result!==0||performance.now()-started>=limits.waitMs)throw Error('Runtime capacity busy')
   await delay(Math.min(50,Math.max(1,limits.waitMs-(performance.now()-started))),signal)
  }
 }catch{release();throw ApiError.serviceUnavailable('Runtime capacity unavailable')}
}
export function providerRuntime(pool:'azure'|'sarvam',signal?:AbortSignal){
 const p=pool.toUpperCase()
 return acquireRuntime(pool,{active:runtimeInt('TALKORA_'+p+'_GLOBAL_ACTIVE',pool==='azure'?4:8,1,256),
 queued:runtimeInt('TALKORA_'+p+'_GLOBAL_QUEUED',8,0,256),
 waitMs:runtimeInt('TALKORA_'+p+'_GLOBAL_WAIT_MS',250,50,2000),
 rpm:runtimeInt('TALKORA_'+p+'_GLOBAL_RPM',60,1,60000)},signal)
}

export async function runtimeEval(script:string,keys:string[],args:string[]){
 if(!client?.isReady||!runtimeReady()||draining)throw ApiError.serviceUnavailable('Runtime coordination unavailable')
 try{return await deadline(client.eval(script,{keys,arguments:args}))}
 catch{healthyAt=0;throw ApiError.serviceUnavailable('Runtime coordination unavailable')}
}
export function runtimeKey(kind:string){return prefix()+':{'+kind+'}'}
