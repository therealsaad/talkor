/** Read-only operator gate. Technical preflight is never a student release. */
import {env} from '../config/env'
import {CANONICAL_QWEN_MODEL} from '../config/qwen-runtime'
import {brainOrigin} from '../config/voice-service-origins'
import {sharedRateLimitsEnabled} from '../middleware/mongo-rate-limit-store'
import {checkSemanticCapabilities,REQUIRED_SEMANTIC_EVALUATION_POLICY,productionClassroomSemanticConfiguration} from '../services/semantic-capabilities'
import {semanticCurriculumReadiness} from '../services/semantic-curriculum-readiness'

async function main(){
 const checks: Array<{name:string;passed:boolean;detail:string}>=[]
 const add=(name:string,passed:boolean,detail:string)=>checks.push({name,passed,detail})
 const key=process.env.TALKORA_SERVICE_KEY||env.talkoraServiceKey
 add('service_authentication',key.length>=32,'Credential presence only, never printed')
 add('sarvam_configuration',env.speechProvider==='sarvam'&&env.sarvamSttModel==='saaras:v4'&&!!env.sarvamApiKey.trim(),'Configuration, not a live voice test')
 add('azure_configuration',!!env.azureSpeechKey.trim(),'Configuration, not a live voice test')
 add('distributed_rate_limits',sharedRateLimitsEnabled(),'Configuration only; exercise real multi-replica capacity separately')
 add('production_model_contract',process.env.TALKORA_QWEN_EXPECTED_MODEL?.trim()===CANONICAL_QWEN_MODEL,'Production requires the explicit canonical Qwen model; brain readiness verifies its 16K runner')
 add('production_node_environment',env.isProd,'Run only against the intended production configuration')
 const semanticConfig=productionClassroomSemanticConfiguration()
 add('local_semantic_configuration',semanticConfig.passed,semanticConfig.passed?'Authoritative mode: '+semanticConfig.mode:'Missing flags: '+semanticConfig.missing.join(', '))
 add('review_hash_configuration',/^[a-f0-9]{64}$/.test(process.env.TALKORA_GUIDED_PILOT_REVIEW_HASH||'')&&/^[a-f0-9]{64}$/.test(process.env.TALKORA_COLOURS_REVIEW_HASH||''),'Presence only; verify reviewed media hashes using existing checks')
 let origin:string|undefined
 try{
  origin=brainOrigin()
  const loopback=['localhost','127.0.0.1','[::1]'].includes(new URL(origin).hostname)
  add('brain_origin',!loopback||process.env.TALKORA_BRAIN_COLOCATED==='YES','Validated origin; production loopback must be explicitly colocated')
 }catch{add('brain_origin',false,'Invalid configured service origin')}
 if(origin&&key.length>=32){
  let ready=false
  try{
   const res=await fetch(origin+'/v1/brain/ready',{headers:{'X-Talkora-Service-Key':key},redirect:'error',signal:AbortSignal.timeout(3500)})
   const body:unknown=await res.json()
   ready=res.ok&&typeof body==="object"&&body!==null&&"ready" in body&&body.ready===true
  }catch{/* never print service credentials or URL */}
  add('brain_loaded',ready,'Readiness is not semantic acceptance')
  const cap=await checkSemanticCapabilities(REQUIRED_SEMANTIC_EVALUATION_POLICY)
  add('semantic_registry_model_and_runtime_flags',cap.passed,cap.reason+('missingFlags' in cap&&cap.missingFlags?' ('+cap.missingFlags.join(', ')+')':''))
 }else{
  add('brain_loaded',false,'Missing valid origin or service credential')
  add('semantic_registry_and_model',false,'Missing valid origin or service credential')
 }
 const inventory=semanticCurriculumReadiness()
 const technicalPreflightPassed=checks.every(c=>c.passed)
 console.log(JSON.stringify({checks,technicalPreflightPassed,studentReleaseCertified:false,
  curriculum:{nonKgAddresses:inventory.nonKgAddresses,guidedAdapters:inventory.guidedAdapters,staffSemanticAdapters:inventory.staffSemanticAdapters},
  remainingAcceptance:['Real semantic suite on intended model and revision','Live Sarvam microphone and Azure Priya audio rehearsal','Reviewed narration bytes and human review hash','Independent recall educator approval and school/student consent','Measured load, distributed rate limits, rollback and authenticated signed-ACK journey','Explicit authorized publication']},null,2))
 if(!technicalPreflightPassed)process.exitCode=1
}
void main().catch(()=>{console.error('AI launch preflight unavailable');process.exitCode=1})
