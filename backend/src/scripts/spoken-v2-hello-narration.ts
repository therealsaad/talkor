import 'dotenv/config'
/** Dry run by default. Run locally with existing Priya and AWS credentials.
 * No arbitrary text, no student data, no production process writes. */
import fs from 'node:fs/promises'
import 'dotenv/config'
import path from 'node:path'
import { createHash } from 'node:crypto'
import {coloursMicroturnNarrationDraft,coloursDraft} from '../curriculum/spoken-v2/colours-authoring'
import {guidedSteps,GUIDED_REVISION} from '../curriculum/spoken-v2/guided-classroom'
import { helloNarration,HELLO_PRIYA_VOICE } from '../curriculum/spoken-v2/hello-narration'
import { parsePriyaHealth,checkPriyaHealth } from '../services/priya-tts-health'
import { hasExpectedAudioHeader } from '../services/voice-audio-format'
import { S3Service } from '../services/S3Service'
import { buildColoursNarrationReview } from '../services/colours-narration-review'
import { checkNarrationFfmpeg,slowHelloNarrationWav } from '../services/spoken-v2-narration-tempo'
const hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex')
import {fetchPriya} from '../config/voice-service-origins'
function validLocal(line:typeof helloNarration[number],bytes:Buffer,meta:Record<string,unknown>){
 return meta.voice===line.voice&&meta.textHash===line.textHash&&meta.sha256===hash(bytes)&&meta.language===line.language&&meta.revision===line.revision&&meta.tempo===line.tempo&&bytes.length<=2*1024*1024&&hasExpectedAudioHeader(bytes,'audio/wav')
}
async function main(){
 const args=process.argv.slice(2)
 const generate=args.includes('--generate'),upload=args.includes('--upload')
 if(generate&&upload)throw Error('Separate generation and reviewed upload')
 const all=args.includes('--all')
 const guided=args.includes('--guided-draft')
 const colours=args.includes('--colours-draft')
 if(guided&&colours)throw Error('Choose one lesson revision')
 const checkLocal=args.includes('--check-local'),verify=args.includes('--verify'),reviewPack=args.includes('--review-pack')
 if([generate,upload,checkLocal,verify,reviewPack].filter(Boolean).length>1)throw Error('Choose one operation')
 if(reviewPack&&(!colours||!all))throw Error('Review pack requires --colours-draft --all')
 if((guided||colours)&&(upload||checkLocal||verify)&&!all)throw Error('Guided media review and upload require --all')
 const guidedLines=guidedSteps.map(step=>step.line)
 const selected=colours?coloursMicroturnNarrationDraft():guided?guidedLines:helloNarration
 const defaultDir=colours?'tmp/spoken-v2-colours-'+coloursDraft.revision:guided?'tmp/spoken-v2-hello-'+GUIDED_REVISION:'tmp/spoken-v2-hello-v2'
 const i=args.indexOf('--out')
 const dir=path.resolve(i>=0?args[i+1]||defaultDir:defaultDir)
 const lines=all?selected:selected.slice(0,1)
 if(!generate&&!upload&&!checkLocal&&!verify&&!reviewPack){console.log(JSON.stringify({mode:'dry-run',count:lines.length,lines},null,2));return}
 if(process.env.NODE_ENV==='production')throw Error('Local development/staging only')
 // Preflight the entire local revision before the first cloud write.
 const local=async()=>{
  const files=await Promise.all(lines.map(async line=>{
   const dest=path.join(dir,line.output)
   const bytes=await fs.readFile(dest)
   const meta=JSON.parse(await fs.readFile(dest+'.json','utf8'))
   if(!validLocal(line,bytes,meta))throw Error('Invalid narration provenance: '+line.id)
   return {line,bytes,digest:hash(bytes)}
  }))
  const reviewHash=hash(Buffer.from(JSON.stringify(files.map(({line,digest})=>({key:line.s3Key,sha256:digest,textHash:line.textHash,tempo:line.tempo})))))
  return {files,reviewHash}
 }
 if(reviewPack){
  const {files,reviewHash}=await local()
  const output=path.join(dir,'review-'+reviewHash+'.html')
  const html=buildColoursNarrationReview(coloursDraft.revision,reviewHash,files.map(({line,digest})=>({id:line.id,text:line.text,output:line.output,sha256:digest})))
  try{await fs.writeFile(output,html,{flag:'wx'})}
  catch(error){
   if((error as NodeJS.ErrnoException).code!=='EEXIST')throw error
   if(await fs.readFile(output,'utf8')!==html)throw Error('Existing review pack differs from the current manifest; keep it and select a clean --out folder')
  }
  console.log(JSON.stringify({mode:'review-pack',count:files.length,reviewHash,output,approved:false},null,2))
  return
 }
 if(checkLocal){
  const {files,reviewHash}=await local()
  console.log(JSON.stringify({mode:'local-check',revision:selected[0].revision,count:files.length,reviewHash},null,2))
  return
 }
 if(generate){
  if(process.env.TALKORA_SPOKEN_V2_GENERATE!=='YES')throw Error('Explicit generation opt-in required')
  await checkNarrationFfmpeg()
  const probe=await fetchPriya('/health',{redirect:'error',signal:AbortSignal.timeout(7000)})
  if(!probe.ok)throw Error('Priya health unavailable (HTTP '+probe.status+'). Check the configured TTS service.')
  const health=parsePriyaHealth(await probe.json())
  const issues=checkPriyaHealth(health)
  if(health.voiceId!==HELLO_PRIYA_VOICE)throw Error('Exact Priya v7 is not ready: wrong voice ID')
  if(issues.length)throw Error('Exact Priya v7 is not ready: '+issues.join('; '))
  await fs.mkdir(dir,{recursive:true})
  for(const line of lines){
   const dest=path.join(dir,line.output)
   let existing:Buffer|undefined
   try{existing=await fs.readFile(dest)}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e}
   if(existing){const meta=JSON.parse(await fs.readFile(dest+'.json','utf8'));if(!validLocal(line,existing,meta))throw Error('Existing local file is not valid for this revision: '+line.id+'; choose a clean --out folder');console.log('EXISTS',line.id);continue}
   const response=await fetchPriya('/v1/tts',{method:'POST',redirect:'error',
    headers:{'Content-Type':'application/json',...(process.env.AI_SERVICE_API_KEY?{'X-Service-API-Key':process.env.AI_SERVICE_API_KEY}:{})},
    body:JSON.stringify({text:line.text,voice:HELLO_PRIYA_VOICE,language:'en-IN'}),signal:AbortSignal.timeout(180000)})
   if(!response.ok)throw Error('Priya generation failed: '+response.status)
   const original=Buffer.from(await response.arrayBuffer())
   const bytes=await slowHelloNarrationWav(original)
   await fs.writeFile(dest,bytes,{flag:'wx'})
   await fs.writeFile(dest+'.json',JSON.stringify({voice:line.voice,textHash:line.textHash,sha256:hash(bytes),language:line.language,revision:line.revision,tempo:line.tempo}),{flag:'wx'})
   console.log('GENERATED',line.id,bytes.length)
  }
 }else{
  if(upload&&(process.env.TALKORA_SPOKEN_V2_S3_WRITE!=='YES'||process.env.TALKORA_SPOKEN_V2_AUDIO_CHECKED!=='YES'))throw Error('Explicit asset quality check and S3 write opt-in required')
  const {files,reviewHash}=await local()
  if((guided||colours)&&upload&&process.env.TALKORA_SPOKEN_V2_REVIEW_HASH!==reviewHash)throw Error('Review all guided clips and set TALKORA_SPOKEN_V2_REVIEW_HASH to the current --check-local reviewHash')
  // The private draft prefix is media storage only; no student registry or release is changed.
  async function verifyObject(item:typeof files[number]){
   const {line,bytes,digest}=item
   const existing=await S3Service.headAudio(line.s3Key)
   if(!existing)return false
   if(existing.sha256!==digest||existing.contentLength!==bytes.length||existing.contentType!=='audio/wav'||existing.serverSideEncryption!=='AES256')throw Error('Existing object differs; bump revision, never overwrite: '+line.id)
   const remote=await S3Service.getAudio(line.s3Key)
   if(!remote||remote.length!==bytes.length||hash(remote)!==digest||!hasExpectedAudioHeader(remote,'audio/wav'))throw Error('Remote byte verification failed: '+line.id)
   return true
  }
  // Detect all existing-object conflicts before uploading any missing object.
  const missing:typeof files=[]
  for(const item of files){
   if(await verifyObject(item))console.log('VERIFIED',item.line.id)
   else missing.push(item)
  }
  if(verify&&missing.length)throw Error('Missing S3 objects: '+missing.map(item=>item.line.id).join(', '))
  if(upload)for(const item of missing){
   const {line,bytes,digest}=item
   await S3Service.putAudio(line.s3Key,bytes,'audio/wav',{sha256:digest,voice:line.voice,textsha256:line.textHash,revision:line.revision,tempo:String(line.tempo)},'*')
   if(!await verifyObject(item))throw Error('Uploaded object not found: '+line.id)
   console.log('UPLOADED AND VERIFIED',line.id)
  }
  console.log(JSON.stringify({mode:upload?'uploaded-and-verified':'verified',revision:selected[0].revision,count:files.length,reviewHash,studentPlayable:false},null,2))
 }
}
main().catch(e=>{console.error(e instanceof Error?e.message:'Narration failed');process.exitCode=1})
