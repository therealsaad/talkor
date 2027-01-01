import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto'
import {distributedRuntimeEnabled,runtimeEval,runtimeKey} from './redis-coordination'

export const distributedHandoffsEnabled=()=>distributedRuntimeEnabled()&&process.env.TALKORA_DISTRIBUTED_HANDOFFS_ENABLED==='true'
function encryptionKey(){
 const key=Buffer.from(process.env.TALKORA_RUNTIME_ENCRYPTION_KEY||'','base64')
 if(key.length!==32)throw Error('Runtime handoffs require a dedicated 32-byte base64 encryption key')
 return key
}
export function validateHandoffConfig(){
 if(process.env.TALKORA_DISTRIBUTED_HANDOFFS_ENABLED==='true'){
  if(!distributedRuntimeEnabled())throw Error('Distributed handoffs require Redis runtime')
  encryptionKey()
 }
}
const digest=(s:string)=>createHash('sha256').update(s).digest('hex')
function encrypt(value:unknown,aad:string){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',encryptionKey(),iv)
 cipher.setAAD(Buffer.from(aad))
 const bytes=Buffer.concat([cipher.update(JSON.stringify(value),'utf8'),cipher.final()])
 return Buffer.concat([iv,cipher.getAuthTag(),bytes]).toString('base64')
}
function decrypt<T>(encoded:string,aad:string):T{
 const bytes=Buffer.from(encoded,'base64')
 const decipher=createDecipheriv('aes-256-gcm',encryptionKey(),bytes.subarray(0,12))
 decipher.setAuthTag(bytes.subarray(12,28));decipher.setAAD(Buffer.from(aad))
 return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString('utf8')) as T
}
const ISSUE=`
local t=redis.call('TIME');local now=tonumber(t[1])*1000+math.floor(tonumber(t[2])/1000)
redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',now)
local old=redis.call('GET',KEYS[2])
if old then redis.call('DEL',old);redis.call('ZREM',KEYS[1],old) end
if redis.call('ZCARD',KEYS[1])>=tonumber(ARGV[3]) then return 0 end
redis.call('SET',KEYS[3],ARGV[1],'PX',ARGV[2])
redis.call('SET',KEYS[2],KEYS[3],'PX',ARGV[2])
redis.call('ZADD',KEYS[1],now+tonumber(ARGV[2]),KEYS[3])
redis.call('PEXPIRE',KEYS[1],tonumber(ARGV[2])+1000)
return 1
`
const TAKE=`
local entry=redis.call('GET',KEYS[2])
if not entry then return false end
if ARGV[1]~='' and string.sub(entry,1,64)~=ARGV[1] then return false end
redis.call('DEL',KEYS[2]);redis.call('ZREM',KEYS[1],KEYS[2])
return entry
`
/** Only opaque one-use credentials, encrypted briefly in Redis. The original
 * Mongo/auth/cursor checks are still required at consumption. No raw audio,
 * persistent student record, or transcript in Redis plaintext. */
export async function issueHandoff(kind:string,binding:string,value:unknown,ttl:number,capacity:number){
 const ticket=randomBytes(24).toString('hex'),base=runtimeKey(kind),scope=digest(binding)
 const key=base+':entry:'+ticket
 const encoded=scope+encrypt(value,key+':'+scope)
 if(encoded.length>20000)return null
 const issued=await runtimeEval(ISSUE,[base+':index',base+':owner:'+scope,key],[encoded,String(ttl),String(capacity)])
 return issued===1?ticket:null
}
export async function takeHandoff<T>(kind:string,ticket:unknown,binding?:string):Promise<T|null>{
 if(typeof ticket!=='string'||! /^[a-f0-9]{48}$/.test(ticket))return null
 const base=runtimeKey(kind),key=base+':entry:'+ticket
 const result=await runtimeEval(TAKE,[base+':index',key],[binding===undefined?'':digest(binding)])
 if(typeof result!=='string'||result.length<=64||result.length>20000)return null
 try{return decrypt<T>(result.slice(64),key+':'+result.slice(0,64))}catch{return null}
}
