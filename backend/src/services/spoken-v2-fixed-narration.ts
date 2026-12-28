import { createHash } from 'node:crypto'
import type { FixedNarrationLine } from '../curriculum/spoken-v2/fixed-narration-manifest'
import { activeHelloNarration } from '../curriculum/spoken-v2/hello-narration'
import { S3Service } from './S3Service'
import { createFixedLineCache } from './fixed-line-cache'
import { hasExpectedAudioHeader } from './voice-audio-format'
import { ApiError } from '../utils/ApiError'
const cache=createFixedLineCache<Buffer>({maxItems:16,ttlMs:6*60*60*1000})
/** Read only, never generate on a learner request or cache live responses. */
export async function readSpokenNarration(line:FixedNarrationLine){
 const audio=await cache.getOrCreate(line.s3Key,async()=>{
  const head=await S3Service.headAudio(line.s3Key)
  if(!head||!head.contentLength||head.contentLength>2*1024*1024||head.contentLength<256||head.contentType!=='audio/wav'||!head.sha256||head.serverSideEncryption!=='AES256')return null
  const bytes=await S3Service.getAudio(line.s3Key)
  if(!bytes||bytes.length!==head.contentLength||!hasExpectedAudioHeader(bytes,'audio/wav')||createHash('sha256').update(bytes).digest('hex')!==head.sha256)return null
  return bytes
 })
 if(!audio)throw ApiError.serviceUnavailable('Fixed Priya narration is not ready')
 return {text:line.text,audioBase64:audio.toString('base64'),contentType:'audio/wav',provider:'priya-v7'}
}

// Existing publishing and verification scripts keep their stable Hello entry point.
export async function readHelloNarration(id:string,revision?:'v1'|'v2'){
 const line=activeHelloNarration(revision).find(x=>x.id===id)
 if(!line)throw ApiError.notFound()
 return readSpokenNarration(line)
}

// Warm only the next server-owned English WAV. Never synthesize, write to S3,
// or accept a client-provided key. The existing read cache coalesces demand.
const warming=new Set<string>()
export function prefetchSpokenNarration(line:FixedNarrationLine){
 if(cache.peek(line.s3Key)||warming.has(line.s3Key)||warming.size>=2)return
 warming.add(line.s3Key)
 void readSpokenNarration(line).catch(()=>undefined).finally(()=>warming.delete(line.s3Key))
}
