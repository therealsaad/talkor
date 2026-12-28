import {createCipheriv,createDecipheriv,createHmac,randomBytes} from 'node:crypto'
import {createClient} from '@redis/client'
import type {Request,Response,NextFunction} from 'express'
import {env} from '../config/env'
import {logger} from '../utils/logger'
import {errorCategory} from '../utils/error-category'
import {capacityInt} from '../providers/voice/azure-capacity'

type Owner={id:string;schoolId?:string}
type RedisClient={
 isReady:boolean
 isOpen:boolean
 connect:()=>Promise<unknown>
 ping:()=>Promise<unknown>
 eval:(script:string,options:{keys:string[];arguments:string[]})=>Promise<unknown>
 on:(event:'error',listener:(error:Error)=>void)=>unknown
 destroy:()=>void
}
type Release=()=>void

const ACQUIRE=`
local nowParts=redis.call('TIME')
local now=tonumber(nowParts[1])*1000+math.floor(tonumber(nowParts[2])/1000)
redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',now)
redis.call('ZREMRANGEBYSCORE',KEYS[2],'-inf',now)
if redis.call('GET',KEYS[3]) then return 0 end
if redis.call('ZCARD',KEYS[1])>=tonumber(ARGV[1]) then return 0 end
if redis.call('ZCARD',KEYS[2])>=tonumber(ARGV[2]) then return 0 end
local leaseTtl=tonumber(ARGV[3])
local expiry=now+leaseTtl
redis.call('ZADD',KEYS[1],expiry,ARGV[4])
redis.call('ZADD',KEYS[2],expiry,ARGV[4])
-- Keep only bounded-lived empty sorted-set keys after the final lease leaves.
redis.call('PEXPIRE',KEYS[1],leaseTtl*2)
redis.call('PEXPIRE',KEYS[2],leaseTtl*2)
redis.call('SET',KEYS[3],ARGV[4],'PX',leaseTtl)
return 1
`

const RENEW=`
local nowParts=redis.call('TIME')
local now=tonumber(nowParts[1])*1000+math.floor(tonumber(nowParts[2])/1000)
local globalExpiry=redis.call('ZSCORE',KEYS[1],ARGV[1])
local schoolExpiry=redis.call('ZSCORE',KEYS[2],ARGV[1])
local studentToken=redis.call('GET',KEYS[3])
if not globalExpiry or not schoolExpiry or studentToken~=ARGV[1] then return 0 end
if tonumber(globalExpiry)<=now or tonumber(schoolExpiry)<=now then return 0 end
local expiry=now+tonumber(ARGV[2])
redis.call('ZADD',KEYS[1],expiry,ARGV[1])
redis.call('ZADD',KEYS[2],expiry,ARGV[1])
redis.call('PEXPIRE',KEYS[1],tonumber(ARGV[2])*2)
redis.call('PEXPIRE',KEYS[2],tonumber(ARGV[2])*2)
redis.call('PEXPIRE',KEYS[3],ARGV[2])
return 1
`

const RELEASE=`
redis.call('ZREM',KEYS[1],ARGV[1])
redis.call('ZREM',KEYS[2],ARGV[1])
if redis.call('GET',KEYS[3])==ARGV[1] then redis.call('DEL',KEYS[3]) end
return 1
`

export class DistributedVoiceAdmissionUnavailable extends Error{
 constructor(){super('Distributed voice admission unavailable');this.name='DistributedVoiceAdmissionUnavailable'}
}

function digest(value:string){
 return createHmac('sha256',process.env.RATE_LIMIT_KEY_SECRET||env.jwtSecret).update(value).digest('hex')
}

function redisNamespace(){
 const base=(process.env.TALKORA_REDIS_VOICE_NAMESPACE||'talkora:{voice}:v1').trim()
 if(!base||base.length>96)throw new Error('Invalid Redis voice namespace')
 const withTag=base.includes('{')||base.includes('}')?base:base+':{voice}'
 if((withTag.match(/\{/g)||[]).length!==1||(withTag.match(/\}/g)||[]).length!==1||
   withTag.indexOf('{')>withTag.indexOf('}'))throw new Error('Redis voice namespace requires one hash tag')
 return withTag
}

export class RedisVoiceAdmission{
 private readonly prefix:string
 private readonly leaseMs:number
 constructor(private readonly client:RedisClient,namespace=redisNamespace(),leaseMs=30_000){
  if(!Number.isSafeInteger(leaseMs)||leaseMs<5_000||leaseMs>120_000)throw new Error('Invalid distributed voice lease')
  if((namespace.match(/\{/g)||[]).length!==1||(namespace.match(/\}/g)||[]).length!==1||
     namespace.indexOf('{')>namespace.indexOf('}'))throw new Error('Redis voice keys must share one hash slot')
  this.prefix=namespace
  this.leaseMs=leaseMs
 }
 private keys(owner:Owner){
  if(!owner.id||!owner.schoolId)throw new Error('Student and school scope required')
  const school=digest(owner.schoolId)
  const student=digest(owner.schoolId+'\0'+owner.id)
  return [
   this.prefix+':active',
   this.prefix+':school:'+school,
   this.prefix+':student:'+student,
  ]
 }
 async acquire(owner:Owner,maxActive:number,maxPerSchool:number,onLeaseLost?:()=>void):Promise<Release|null>{
  if(!this.client.isReady)throw new DistributedVoiceAdmissionUnavailable()
  const token=randomBytes(24).toString('hex')
  const keys=this.keys(owner)
  let granted:number
  try{
   granted=Number(await this.client.eval(ACQUIRE,{
    keys,arguments:[String(maxActive),String(maxPerSchool),String(this.leaseMs),token],
   }))
  }catch{throw new DistributedVoiceAdmissionUnavailable()}
  if(granted!==1)return null
  let releasePromise:Promise<void>|undefined
  let lost=false
  const release=()=>{
   if(releasePromise)return
   clearInterval(heartbeat)
   releasePromise=this.client.eval(RELEASE,{keys,arguments:[token]})
    .then(()=>undefined)
    .catch(error=>{logger.warn('Distributed voice lease release deferred to expiry',{errorCategory:errorCategory(error)})})
  }
  const lose=()=>{
   if(lost)return
   lost=true
   try{onLeaseLost?.()}catch{/* request teardown must not mask lease loss */}
   release()
  }
  const heartbeat=setInterval(()=>{
   if(releasePromise)return
   void this.client.eval(RENEW,{keys,arguments:[token,String(this.leaseMs)]})
    .then(result=>{if(Number(result)!==1)lose()})
    .catch(()=>lose())
  },Math.max(1_000,Math.floor(this.leaseMs/3)))
  heartbeat.unref?.()
  return release
 }
}

let client:RedisClient|undefined
let admission:RedisVoiceAdmission|undefined

export function distributedVoiceAdmissionEnabled(){
 return process.env.TALKORA_DISTRIBUTED_VOICE_ADMISSION_ENABLED==='true'
}

export function distributedRealtimeStateEnabled(){
 return process.env.TALKORA_DISTRIBUTED_REALTIME_STATE_ENABLED==='true'
}

const STATE_PUT=`
if redis.call('SET',KEYS[1],ARGV[1],'PX',ARGV[2],'NX') then return 1 end
return 0
`
const STATE_TAKE=`
local value=redis.call('GET',KEYS[1])
if value then redis.call('DEL',KEYS[1]) end
return value
`
const STATE_PUT_SCOPED=`
if redis.call('SET',KEYS[1],ARGV[1],'PX',ARGV[2],'NX') then
 local previous=redis.call('GET',KEYS[2])
 if previous then redis.call('DEL',previous) end
 redis.call('SET',KEYS[2],KEYS[1],'PX',ARGV[2])
 return 1
end
return 0
`
const STATE_TAKE_SCOPED=`
if redis.call('GET',KEYS[2])~=KEYS[1] then return nil end
local value=redis.call('GET',KEYS[1])
redis.call('DEL',KEYS[1],KEYS[2])
return value
`


function realtimeStateKeyMaterial():Buffer{
 const encoded=(process.env.TALKORA_REDIS_STATE_ENCRYPTION_KEY||'').trim()
 if(encoded.length!==44)throw new Error('TALKORA_REDIS_STATE_ENCRYPTION_KEY must be a base64-encoded 32-byte key')
 const key=Buffer.from(encoded,'base64')
 if(key.length!==32||key.toString('base64')!==encoded)
  throw new Error('TALKORA_REDIS_STATE_ENCRYPTION_KEY must be a base64-encoded 32-byte key')
 return key
}

function encryptRealtimeState(value:unknown,key:Buffer):string{
 const iv=randomBytes(12)
 const cipher=createCipheriv('aes-256-gcm',key,iv)
 const ciphertext=Buffer.concat([cipher.update(JSON.stringify(value),'utf8'),cipher.final()])
 return Buffer.concat([iv,cipher.getAuthTag(),ciphertext]).toString('base64url')
}

function decryptRealtimeState(value:string,key:Buffer):unknown{
 const packed=Buffer.from(value,'base64url')
 if(packed.length<29)throw new Error('Invalid encrypted realtime state')
 const iv=packed.subarray(0,12),tag=packed.subarray(12,28),ciphertext=packed.subarray(28)
 const decipher=createDecipheriv('aes-256-gcm',key,iv)
 decipher.setAuthTag(tag)
 return JSON.parse(Buffer.concat([decipher.update(ciphertext),decipher.final()]).toString('utf8'))
}

/** Shared one-use ticket/receipt storage. Redis sees only encrypted payloads
 * and HMAC-derived keys from opaque random references, never bearer tokens or transcripts. */
export class RedisRealtimeState{
 private readonly prefix:string
 private readonly indexKey:Buffer
 constructor(private readonly redis:RedisClient,private readonly key:Buffer,namespace=redisNamespace()){
  if(key.length!==32)throw new Error('Realtime state encryption key must be 32 bytes')
  if(namespace.split('{').length!==2||namespace.split('}').length!==2||
    namespace.indexOf('{')>namespace.indexOf('}'))throw new Error('Realtime state keys must share one Redis hash slot')
  this.prefix=namespace+':state:'
  // Separate the lookup-key derivation from the AES-GCM encryption key.
  this.indexKey=createHmac('sha256',key).update('talkora-realtime-state-index-v1').digest()
 }
 redisKey(kind:'ticket'|'recognition'|'progressive',id:string,scopeBinding=''){
  if(!/^[a-f0-9]{48}$/.test(id))throw new Error('Invalid realtime state reference')
  const reference=createHmac('sha256',this.indexKey).update(kind).update('\\0')
   .update(scopeBinding).update('\\0').update(id).digest('hex')
  return this.prefix+kind+':'+reference
 }
 scopeRedisKey(kind:'ticket'|'recognition'|'progressive',scopeBinding:string){
  if(!scopeBinding||scopeBinding.length>2048)throw new Error('Invalid realtime state scope')
  const reference=createHmac('sha256',this.indexKey).update(kind).update('\\0')
   .update('scope').update('\\0').update(scopeBinding).digest('hex')
  return this.prefix+kind+':scope:'+reference
 }
 async put(kind:'ticket'|'recognition'|'progressive',id:string,value:unknown,ttlMs:number,scopeBinding=''){
  if(!this.redis.isReady)throw new DistributedVoiceAdmissionUnavailable()
  if(!Number.isSafeInteger(ttlMs)||ttlMs<1000||ttlMs>120_000)throw new Error('Invalid realtime state TTL')
  try{
   const result=Number(await this.redis.eval(STATE_PUT,{
    keys:[this.redisKey(kind,id,scopeBinding)],arguments:[encryptRealtimeState(value,this.key),String(ttlMs)],
   }))
   if(result!==1)throw new Error('Realtime state reference collision')
  }catch{throw new DistributedVoiceAdmissionUnavailable()}
 }
 async take<T=unknown>(kind:'ticket'|'recognition'|'progressive',id:string,scopeBinding=''):Promise<T|null>{
  if(!this.redis.isReady)throw new DistributedVoiceAdmissionUnavailable()
  try{
   const sealed=await this.redis.eval(STATE_TAKE,{keys:[this.redisKey(kind,id,scopeBinding)],arguments:[]})
   if(typeof sealed!=='string')return null
   return decryptRealtimeState(sealed,this.key) as T
  }catch{throw new DistributedVoiceAdmissionUnavailable()}
 }
 async putScoped(kind:'ticket'|'recognition'|'progressive',id:string,value:unknown,ttlMs:number,scopeBinding:string){
  if(!this.redis.isReady)throw new DistributedVoiceAdmissionUnavailable()
  if(!Number.isSafeInteger(ttlMs)||ttlMs<1000||ttlMs>120_000)throw new Error('Invalid realtime state TTL')
  const keys=[this.redisKey(kind,id,scopeBinding),this.scopeRedisKey(kind,scopeBinding)]
  try{
   const result=Number(await this.redis.eval(STATE_PUT_SCOPED,{
    keys,arguments:[encryptRealtimeState(value,this.key),String(ttlMs)],
   }))
   if(result!==1)throw new Error('Realtime state reference collision')
  }catch{throw new DistributedVoiceAdmissionUnavailable()}
 }
 async takeScoped<T=unknown>(kind:'ticket'|'recognition'|'progressive',id:string,scopeBinding:string):Promise<T|null>{
  if(!this.redis.isReady)throw new DistributedVoiceAdmissionUnavailable()
  const keys=[this.redisKey(kind,id,scopeBinding),this.scopeRedisKey(kind,scopeBinding)]
  try{
   const sealed=await this.redis.eval(STATE_TAKE_SCOPED,{keys,arguments:[]})
   if(typeof sealed!=='string')return null
   return decryptRealtimeState(sealed,this.key) as T
  }catch{throw new DistributedVoiceAdmissionUnavailable()}
 }

}

let realtimeState:RedisRealtimeState|undefined

export async function storeDistributedRealtimeState(kind:'ticket'|'recognition'|'progressive',id:string,value:unknown,ttlMs:number,scopeBinding=''){
 if(!distributedRealtimeStateEnabled()||!realtimeState)throw new DistributedVoiceAdmissionUnavailable()
 await realtimeState.put(kind,id,value,ttlMs,scopeBinding)
}
export async function consumeDistributedRealtimeState<T=unknown>(kind:'ticket'|'recognition'|'progressive',id:string,scopeBinding=''):Promise<T|null>{
 if(!distributedRealtimeStateEnabled()||!realtimeState)throw new DistributedVoiceAdmissionUnavailable()
 return realtimeState.take<T>(kind,id,scopeBinding)
}
export async function storeScopedDistributedRealtimeState(kind:'ticket'|'recognition'|'progressive',id:string,value:unknown,ttlMs:number,scopeBinding:string){
 if(!distributedRealtimeStateEnabled()||!realtimeState)throw new DistributedVoiceAdmissionUnavailable()
 await realtimeState.putScoped(kind,id,value,ttlMs,scopeBinding)
}
export async function consumeScopedDistributedRealtimeState<T=unknown>(kind:'ticket'|'recognition'|'progressive',id:string,scopeBinding:string):Promise<T|null>{
 if(!distributedRealtimeStateEnabled()||!realtimeState)throw new DistributedVoiceAdmissionUnavailable()
 return realtimeState.takeScoped<T>(kind,id,scopeBinding)
}


/** One deterministic limit set for every distributed voice path. A shared
 * Redis counter must never be incremented with route-dependent ceilings. */
export function distributedVoiceCapacity(){
 return {
  maxActive:capacityInt('TALKORA_DISTRIBUTED_VOICE_MAX_ACTIVE',8,1,64),
  maxPerSchool:capacityInt('TALKORA_DISTRIBUTED_VOICE_MAX_PER_SCHOOL',4,1,32),
 }
}

function distributedVoiceStatePreflight(){
 if(!distributedRealtimeStateEnabled())return true
 realtimeStateKeyMaterial()
 return true
}

export async function prepareDistributedVoiceAdmission(){
 if(distributedRealtimeStateEnabled()&&!distributedVoiceAdmissionEnabled())
  throw new Error('Distributed realtime state requires distributed voice admission')
 distributedVoiceStatePreflight()
 if(!distributedVoiceAdmissionEnabled())return {enabled:false,coordination:'process-local'}
 if(admission&&client?.isReady){
  if(distributedRealtimeStateEnabled()&&!realtimeState)
   realtimeState=new RedisRealtimeState(client,realtimeStateKeyMaterial())
  return {enabled:true,coordination:'redis-distributed'}
 }
 const url=(process.env.TALKORA_REDIS_URL||'').trim()
 if(!url.startsWith('redis://')&&!url.startsWith('rediss://'))
  throw new Error('TALKORA_REDIS_URL required for distributed voice admission')
 if(env.isProd&&url.startsWith('redis://')&&process.env.TALKORA_REDIS_PRIVATE_NETWORK_APPROVED!=='YES')
  throw new Error('Production Redis requires TLS or explicit private-network approval')
 const configuredNamespace=(process.env.TALKORA_REDIS_VOICE_NAMESPACE||'').trim()
 if(env.isProd&&(!configuredNamespace||configuredNamespace==='talkora:{voice}:v1'))
  throw new Error('Production requires an environment-specific voice Redis namespace')
 const instance=createClient({
  url,
  disableOfflineQueue:true,
  commandsQueueMaxLength:256,
  socket:{
   connectTimeout:1_000,
   reconnectStrategy:retries=>retries>5?new Error('Redis reconnect limit reached'):Math.min(200*retries,1_000),
  },
 }) as unknown as RedisClient
 instance.on('error',error=>logger.warn('Redis voice admission client error',{errorCategory:errorCategory(error)}))
 try{
  await instance.connect()
  await instance.ping()
  // Exercise script permissions at startup, before the first classroom turn.
  if(Number(await instance.eval('return 1',{keys:[],arguments:[]}))!==1)
   throw new Error('Redis voice admission script preflight failed')
  admission=new RedisVoiceAdmission(instance,undefined,
   capacityInt('TALKORA_GUIDED_ADMISSION_LEASE_MS',30_000,5_000,120_000))
  client=instance
  if(distributedRealtimeStateEnabled())realtimeState=new RedisRealtimeState(instance,realtimeStateKeyMaterial())
  logger.info('Distributed voice admission ready')
  return {enabled:true,coordination:'redis-distributed'}
 }catch{
  if(instance.isOpen)instance.destroy()
  throw new Error('Distributed voice admission Redis preflight failed')
 }
}

export async function acquireDistributedVoiceAdmission(owner:Owner,maxActive:number,maxPerSchool:number,onLeaseLost?:()=>void){
 if(!distributedVoiceAdmissionEnabled())throw new DistributedVoiceAdmissionUnavailable()
 if(!admission||!client?.isReady)throw new DistributedVoiceAdmissionUnavailable()
 return admission.acquire(owner,maxActive,maxPerSchool,onLeaseLost)
}

export async function closeDistributedVoiceAdmission(){
 const instance=client
 client=undefined;admission=undefined;realtimeState=undefined
 if(instance?.isOpen)instance.destroy()
}

/** Async Express middleware adapter; capacity and infrastructure failures fail closed. */
export function distributedGuidedTurnAdmission(req:Request,res:Response,next:NextFunction,
 maxActive:number,maxPerSchool:number,onBusy:(error:Error)=>void,onUnavailable:(error:Error)=>void){
 if(!distributedVoiceAdmissionEnabled())return next()
 if(req.auth?.role!=='STUDENT')return next()
 void acquireDistributedVoiceAdmission(req.auth,maxActive,maxPerSchool,()=>res.destroy())
  .then(release=>{
   if(!release){onBusy(new Error('capacity'));return}
   let done=false
   const finish=()=>{
    if(done)return
    done=true;res.off('finish',finish);res.off('close',finish);release()
   }
   res.once('finish',finish);res.once('close',finish)
   if(res.destroyed){finish();return}
   next()
  })
  .catch(()=>onUnavailable(new DistributedVoiceAdmissionUnavailable()))
}
