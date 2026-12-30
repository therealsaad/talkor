import {createHash} from 'node:crypto'
import {distributedRuntimeEnabled,runtimeEval,runtimeKey} from './redis-coordination'

type Row={key:string;sha256:string;textHash:string;tempo:number}
const digest=(s:string)=>createHash('sha256').update(s).digest('hex')
function key(hash:string){return runtimeKey('approved-media')+':'+digest([process.env.AWS_REGION,process.env.AWS_S3_BUCKET,hash].join(':'))}
function verified(rows:unknown,hash:string,count:number):rows is Row[]{
 return Array.isArray(rows)&&rows.length===count&&rows.every(r=>r&&typeof r.key==='string'&&typeof r.tempo==='number'&&/^[a-f0-9]{64}$/.test(r.sha256)&&/^[a-f0-9]{64}$/.test(r.textHash))&&digest(JSON.stringify(rows))===hash
}
/** Cache only a complete reviewed manifest keyed to configured S3 bucket and
 * review digest. Student consent/publication and audio byte checks are not cached. */
export async function loadApprovedMedia(hash:string,count:number):Promise<Row[]|null>{
 if(!distributedRuntimeEnabled()||!/^[a-f0-9]{64}$/.test(hash))return null
 try{
  const value=await runtimeEval("return redis.call('GET',KEYS[1])",[key(hash)],[])
  if(typeof value!=='string'||value.length>250000)return null
  const rows:unknown=JSON.parse(value);return verified(rows,hash,count)?rows:null
 }catch{return null}
}
export async function saveApprovedMedia(hash:string,rows:Row[]){
 if(!distributedRuntimeEnabled()||!verified(rows,hash,rows.length))return
 const json=JSON.stringify(rows);if(json.length>250000)return
 try{await runtimeEval("return redis.call('SET',KEYS[1],ARGV[1],'EX',300)",[key(hash)],[json])}catch{/* cache miss: S3 remains authoritative */}
}
