/** Dry run by default. Run locally with existing Priya and AWS credentials.
 * No arbitrary text, no student data, no production process writes. */
import fs from 'node:fs/promises'
import path from 'node:path'
import { createHash } from 'node:crypto'
import guidedDraft from '../curriculum/spoken-v2/hello-guided-microturns-draft.json'
import { helloNarration,HELLO_PRIYA_VOICE } from '../curriculum/spoken-v2/hello-narration'
import { parsePriyaHealth,checkPriyaHealth } from '../services/priya-tts-health'
import { hasExpectedAudioHeader } from '../services/voice-audio-format'
import { S3Service } from '../services/S3Service'
import { checkNarrationFfmpeg,slowHelloNarrationWav } from '../services/spoken-v2-narration-tempo'
const hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex')
const url='http://127.0.0.1:8001'
function validLocal(line:typeof helloNarration[number],bytes:Buffer,meta:Record<string,unknown>){
 return meta.voice===line.voice&&meta.textHash===line.textHash&&meta.sha256===hash(bytes)&&meta.language===line.language&&meta.revision===line.revision&&meta.tempo===line.tempo&&bytes.length<=2*1024*1024&&hasExpectedAudioHeader(bytes,'audio/wav')
}
async function main(){
 const args=process.argv.slice(2)
 const generate=args.includes('--generate'),upload=args.includes('--upload')
 if(generate&&upload)throw Error('Separate generation and reviewed upload')
 const all=args.includes('--all')
 const guided=args.includes('--guided-draft')
 if(guided&&upload)throw Error('Guided draft is not approved for S3 upload or student release')
 const guidedLines: (typeof helloNarration)[number][]=guidedDraft.sessions.flatMap(session=>session.turns.map(turn=>{
  const textHash=createHash('sha256').update(turn.text).digest('hex')
  const output=turn.id+'-'+textHash+'.wav'
  return {id:turn.id,text:turn.text,textHash,voice:HELLO_PRIYA_VOICE,language:'en-IN' as const,revision:guidedDraft.revision,tempo:0.85,s3Key:'spoken-v2/class-01/level-01/narration/'+guidedDraft.revision+'/'+HELLO_PRIYA_VOICE+'/'+output,output}
 }))
 const selected=guided?guidedLines:helloNarration
 const defaultDir=guided?'tmp/spoken-v2-hello-'+guidedDraft.revision:'tmp/spoken-v2-hello-v2'
 const i=args.indexOf('--out')
 const dir=path.resolve(i>=0?args[i+1]||defaultDir:defaultDir)
 const lines=all?selected:selected.slice(0,1)
 if(!generate&&!upload){console.log(JSON.stringify({mode:'dry-run',count:lines.length,lines},null,2));return}
 if(process.env.NODE_ENV==='production')throw Error('Local development/staging only')
 if(generate){
  if(process.env.TALKORA_SPOKEN_V2_GENERATE!=='YES')throw Error('Explicit generation opt-in required')
  await checkNarrationFfmpeg()
  const probe=await fetch(url+'/health',{redirect:'error',signal:AbortSignal.timeout(7000)})
  if(!probe.ok)throw Error('Priya health unavailable')
  const health=parsePriyaHealth(await probe.json())
  if(health.voiceId!==HELLO_PRIYA_VOICE||checkPriyaHealth(health).length)throw Error('Exact Priya v7 is not ready')
  await fs.mkdir(dir,{recursive:true})
  for(const line of lines){
   const dest=path.join(dir,line.output)
   let existing:Buffer|undefined
   try{existing=await fs.readFile(dest)}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e}
   if(existing){const meta=JSON.parse(await fs.readFile(dest+'.json','utf8'));if(!validLocal(line,existing,meta))throw Error('Existing local file is not valid for this revision: '+line.id+'; choose a clean --out folder');console.log('EXISTS',line.id);continue}
   const response=await fetch(url+'/v1/tts',{method:'POST',redirect:'error',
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
  if(process.env.TALKORA_SPOKEN_V2_S3_WRITE!=='YES'||process.env.TALKORA_SPOKEN_V2_AUDIO_CHECKED!=='YES')throw Error('Explicit asset quality check and S3 write opt-in required')
  for(const line of lines){
   const dest=path.join(dir,line.output)
   const bytes=await fs.readFile(dest)
   const meta=JSON.parse(await fs.readFile(dest+'.json','utf8'))
   const digest=hash(bytes)
   if(!validLocal(line,bytes,meta))throw Error('Invalid narration provenance')
   const existing=await S3Service.headAudio(line.s3Key)
   if(existing){if(existing.sha256!==digest||existing.contentLength!==bytes.length||existing.contentType!=='audio/wav'||existing.serverSideEncryption!=='AES256')throw Error('Existing object differs; bump revision, never overwrite');console.log('VERIFIED',line.id);continue}
   await S3Service.putAudio(line.s3Key,bytes,'audio/wav',{sha256:digest,voice:line.voice,textsha256:line.textHash,revision:line.revision,tempo:String(line.tempo)},'*')
   console.log('UPLOADED',line.id)
  }
 }
}
main().catch(e=>{console.error(e instanceof Error?e.message:'Narration failed');process.exitCode=1})
