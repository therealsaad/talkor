import {createHmac,randomBytes} from 'node:crypto'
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

/** One deterministic limit set for every distributed voice path. A shared
 * Redis counter must never be incremented with route-dependent ceilings. */
export function distributedVoiceCapacity(){
 return {
  maxActive:capacityInt('TALKORA_DISTRIBUTED_VOICE_MAX_ACTIVE',8,1,64),
  maxPerSchool:capacityInt('TALKORA_DISTRIBUTED_VOICE_MAX_PER_SCHOOL',4,1,32),
 }
}

export async function prepareDistributedVoiceAdmission(){
 if(!distributedVoiceAdmissionEnabled())return {enabled:false,coordination:'process-local'}
 if(admission&&client?.isReady)return {enabled:true,coordination:'redis-distributed'}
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
 client=undefined;admission=undefined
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
