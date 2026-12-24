import {createHash} from 'node:crypto'
import baseline from '../curriculum/spoken-v2/semantic-rubrics.json'
import curriculum from '../curriculum/spoken-v2/semantic-curriculum-reviewed.json'
import hello from '../curriculum/spoken-v2/semantic-hello-lesson-wide.json'
import colours from '../curriculum/spoken-v2/semantic-colours-lesson-wide.json'
import drafts from '../curriculum/spoken-v2/universal-draft-practice.json'
import negatives from '../curriculum/spoken-v2/semantic-negative-probes.json'
import {brainOrigin} from '../config/voice-service-origins'
import {env} from '../config/env'
import {CANONICAL_QWEN_MODEL,canonicalQwenConfigured} from '../config/qwen-runtime'
import {UNIVERSAL_SEMANTIC_VERSION} from './universal-semantic-answer'

export const REQUIRED_SEMANTIC_EVALUATION_POLICY='semantic-answer-policy-8.16.5'
const baseBrainFlags=['TALKORA_GUIDED_QWEN_ENABLED','TALKORA_UNIVERSAL_SEMANTIC_ENABLED','TALKORA_SEMANTIC_EVALUATION_ENABLED'] as const
const scopedBrainFlags=['TALKORA_HELLO_LESSON_WIDE_ENABLED','TALKORA_COLOURS_LESSON_WIDE_ENABLED','TALKORA_SEMANTIC_RECALL_ENABLED','TALKORA_CLASS2_SEMANTIC_STAFF_ENABLED','TALKORA_CURRICULUM_SEMANTIC_STAFF_ENABLED','TALKORA_SEMANTIC_NEGATIVE_PROBE_ENABLED'] as const
export function requiredBrainSemanticFlags(config:NodeJS.ProcessEnv=process.env):string[]{
 return [...baseBrainFlags,...scopedBrainFlags.filter(flag=>config[flag]==='true')]
}
/** Full Class 1 Qwen-first pilot configuration; not an authorization or live inference. */
export function localQwenFirstConfiguration(config:NodeJS.ProcessEnv=process.env){
 const flags=['TALKORA_GUIDED_QWEN_ENABLED','TALKORA_GUIDED_CONVERSATION_ENABLED','TALKORA_UNIVERSAL_SEMANTIC_ENABLED','TALKORA_QWEN_FIRST_VALIDATION_ENABLED','TALKORA_HELLO_LESSON_WIDE_ENABLED','TALKORA_COLOURS_LESSON_WIDE_ENABLED','TALKORA_SEMANTIC_RECALL_ENABLED','TALKORA_SEMANTIC_MULTILINGUAL_ENABLED']
 const missing=flags.filter(flag=>config[flag]!=='true')
 const mode=config.TALKORA_SEMANTIC_EVALUATION_MODE==='approve'?'approve':config.TALKORA_SEMANTIC_EVALUATION_MODE==='shadow'?'shadow':'off'
 if(mode==='off')missing.push('TALKORA_SEMANTIC_EVALUATION_MODE')
 return {passed:missing.length===0,missing,mode,authoritativeConfigured:missing.length===0&&mode==='approve'}
}


function canonical(value:unknown):string{
 if(Array.isArray(value))return '['+value.map(canonical).join(',')+']'
 if(value!==null&&typeof value==='object'){
  const obj=value as Record<string,unknown>
  return '{'+Object.keys(obj).sort().map(k=>JSON.stringify(k)+':'+canonical(obj[k])).join(',')+'}'
 }
 const json=JSON.stringify(value)
 if(json===undefined)throw Error('Non-JSON registry value')
 return json
}
export function semanticRegistryFingerprints(){
 return Object.fromEntries(Object.entries({baseline,hello,colours,negatives,curriculum,drafts}).map(([name,rows])=>[name,{
  count:rows.length,sha256:createHash('sha256').update(canonical(rows),'utf8').digest('hex')
 }]))
}
export function verifySemanticCapabilities(value:unknown,expectedModel:string,expectedPolicy?:string,requiredFlags:readonly string[]=[]){
 if(!value||typeof value!=='object'||Array.isArray(value))return {passed:false,reason:'invalid_response'}
 const result=value as Record<string,unknown>
 if(result.version!==UNIVERSAL_SEMANTIC_VERSION||result.inferenceVerified!==false||result.studentReleaseCertified!==false)
  return {passed:false,reason:'incompatible_contract'}
 if(result.model!==expectedModel)return {passed:false,reason:'configured_model_mismatch'}
 if(expectedPolicy!==undefined&&result.evaluationPolicy!==expectedPolicy)
  return {passed:false,reason:'evaluation_policy_mismatch',expectedPolicy}
 if(!result.registries||typeof result.registries!=='object'||Array.isArray(result.registries))return {passed:false,reason:'missing_registries'}
 const remote=result.registries as Record<string,unknown>
 for(const [name,local] of Object.entries(semanticRegistryFingerprints())){
  const row=remote[name] as Record<string,unknown>|undefined
  if(!row||row.count!==local.count||row.sha256!==local.sha256)return {passed:false,reason:'registry_mismatch',registry:name}
 }
 if(requiredFlags.length){
  if(!result.enabledFlags||typeof result.enabledFlags!=='object'||Array.isArray(result.enabledFlags))
   return {passed:false,reason:'missing_runtime_flags',missingFlags:[...requiredFlags]}
  const enabled=result.enabledFlags as Record<string,unknown>
  const missingFlags=requiredFlags.filter(flag=>enabled[flag]!==true)
  if(missingFlags.length)return {passed:false,reason:'brain_semantic_flags_disabled',missingFlags}
 }
 return {passed:true,reason:'registries_and_configured_model_match',...(expectedPolicy?{evaluationPolicy:expectedPolicy}:{})}
}
/** Authenticated preflight checks exact registry contents, not just HTTP readiness.
 * Also verifies effective remote flags for every locally requested scope.
 * Does not claim actual inference or any production release. */
export async function checkSemanticCapabilities(expectedPolicy?:string,requiredFlags=requiredBrainSemanticFlags()){
 const key=process.env.TALKORA_SERVICE_KEY||env.talkoraServiceKey
 if(key.length<32)return {passed:false,reason:'missing_service_credential'}
 if(!canonicalQwenConfigured())return {passed:false,reason:'configured_model_mismatch'}
 try{
  const res=await fetch(brainOrigin()+'/v2/brain/semantic-capabilities',{method:'GET',redirect:'error',
   headers:{'X-Talkora-Service-Key':key},signal:AbortSignal.timeout(3500)})
  if(!res.ok)return {passed:false,reason:'http_status',status:res.status}
  return verifySemanticCapabilities(await res.json(),CANONICAL_QWEN_MODEL,expectedPolicy,requiredFlags)
 }catch{return {passed:false,reason:'transport_or_invalid_response'}}
}
