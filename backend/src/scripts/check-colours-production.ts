/** Operator-only, read-only production preflight. No student IDs, releases,
 * progress writes, audio synthesis or credential output. Model probe uses synthetic input. */
import {createHash} from 'node:crypto'
import {performance} from 'node:perf_hooks'
import {env} from '../config/env'
import {brainOrigin} from '../config/voice-service-origins'
import {coloursDraft,coloursMicroturnNarrationDraft} from '../curriculum/spoken-v2/colours-authoring'
import {coloursBrainEncouragement} from '../services/colours-brain-encouragement'
import {S3Service} from '../services/S3Service'
import {readSpokenNarration} from '../services/spoken-v2-fixed-narration'
import {sharedRateLimitsEnabled} from '../middleware/mongo-rate-limit-store'

async function main(){
 const media=coloursMicroturnNarrationDraft(),expected=process.env.TALKORA_COLOURS_REVIEW_HASH||''
 const checks:{name:string;passed:boolean;detail:string}[]=[]
 const add=(name:string,passed:boolean,detail:string)=>checks.push({name,passed,detail})
 add('Sarvam configuration',env.speechProvider==='sarvam'&&env.sarvamSttModel==='saaras:v4'&&!!env.sarvamApiKey.trim(),'Configuration only; live STT not exercised')
 add('Azure configuration',!!env.azureSpeechKey.trim(),'Configuration only; live TTS not exercised')
 add('Distributed rate limits',sharedRateLimitsEnabled(),'Configuration only; Mongo health not exercised')
 add('Teacher contract',process.env.TALKORA_TEACHER_CONTRACT_V2==='true'&&process.env.TALKORA_COLOURS_QWEN_ENABLED==='true'&&(process.env.TALKORA_SERVICE_KEY||env.talkoraServiceKey).length>=32,'Versioned contract and service credential configured')
 try{const origin=brainOrigin();const loopback=['localhost','127.0.0.1','[::1]'].includes(new URL(origin).hostname);add('Brain origin',!env.isProd||!loopback||process.env.TALKORA_BRAIN_COLOCATED==='YES','Production loopback requires explicit colocated deployment acknowledgement')}
 catch{add('Brain origin',false,'Invalid or insecure server-owned origin')}
 const step=coloursDraft.sessions.flatMap(s=>s.turns).find(t=>t.listenAfter)!
 for(const locale of ['en','hi','mr'] as const){
  const start=performance.now()
  const reply=await coloursBrainEncouragement(step.id,false,locale,AbortSignal.timeout(9000)).catch(()=>null)
  add('Qwen '+locale,!!reply,reply?'Validated synthetic response in '+Math.round(performance.now()-start)+' ms':'Unavailable, rejected or authored fallback; check Python adapter and credentials')
 }
 const rows:{key:string;sha256:string;textHash:string;tempo:number}[]=[]
 let valid=0
 const failures:Record<string,number>={}
 const fail=(code:string)=>{failures[code]=(failures[code]||0)+1}
 const missingAWS=['AWS_REGION','AWS_ACCESS_KEY_ID','AWS_SECRET_ACCESS_KEY','AWS_S3_BUCKET'].filter(k=>!process.env[k]?.trim())
 add('S3 configuration',missingAWS.length===0,missingAWS.length?'Missing '+missingAWS.join(', '):'Required settings present; credentials not printed')
 for(const line of missingAWS.length?[]:media){
  try{
   const head=await S3Service.headAudio(line.s3Key)
   if(!head?.sha256){fail('missing-object-or-digest');continue}
   const audio=await readSpokenNarration(line)
   const sha256=createHash('sha256').update(Buffer.from(audio.audioBase64,'base64')).digest('hex')
   if(sha256!==head.sha256){fail('digest-mismatch');continue}
   rows.push({key:line.s3Key,sha256,textHash:line.textHash,tempo:line.tempo});valid++
  }catch(error){
   const name=(error as {name?:string})?.name
   const safe=['AccessDenied','InvalidAccessKeyId','SignatureDoesNotMatch','ExpiredToken','PermanentRedirect','NoSuchBucket','TimeoutError','CredentialsProviderError']
   fail(name&&safe.includes(name)?name:'media-read-failed')
  }
 }
 add('Reviewed Priya WAV bytes',valid===media.length,valid+'/'+media.length+' verified'+(Object.keys(failures).length?' ('+Object.entries(failures).map(([k,v])=>k+': '+v).join(', ')+')':''))
 const hash=createHash('sha256').update(JSON.stringify(rows)).digest('hex')
 add('Approved media hash',valid===media.length&&/^[a-f0-9]{64}$/.test(expected)&&hash===expected,'Must match the human-reviewed full revision')
 const passed=checks.every(c=>c.passed)
 console.log(JSON.stringify({revision:coloursDraft.revision,checks,technicalPreflightPassed:passed,studentReleaseEnabled:process.env.TALKORA_COLOURS_STUDENT_ENABLED==='YES',studentReleaseCertified:false,remainingAcceptance:['Authenticated real student journey','Live Sarvam/Azure browser test','School approval and student consent','Capacity and educator review']},null,2))
 if(!passed)process.exitCode=1
}
void main().catch(()=>{console.error('Colours production preflight failed; check service configuration');process.exitCode=1})
