import {createHash} from 'node:crypto'
import baseline from '../curriculum/spoken-v2/semantic-rubrics.json'
import curriculum from '../curriculum/spoken-v2/semantic-curriculum-reviewed.json'
import hello from '../curriculum/spoken-v2/semantic-hello-lesson-wide.json'
import colours from '../curriculum/spoken-v2/semantic-colours-lesson-wide.json'
import drafts from '../curriculum/spoken-v2/universal-draft-practice.json'
import intelligence from '../curriculum/spoken-v2/semantic-intelligence-expressions.json'
import likes from '../curriculum/spoken-v2/semantic-likes-lesson-wide.json'
import negatives from '../curriculum/spoken-v2/semantic-negative-probes.json'
import {brainOrigin} from '../config/voice-service-origins'
import {env} from '../config/env'
import {CANONICAL_QWEN_MODEL,canonicalQwenConfigured} from '../config/qwen-runtime'
import {UNIVERSAL_SEMANTIC_VERSION} from './universal-semantic-answer'

export const REQUIRED_SEMANTIC_EVALUATION_POLICY='semantic-answer-policy-8.16.6'
export const REQUIRED_SEMANTIC_INPUT_POLICY='semantic-input-policy-v2'
export const REQUIRED_SEMANTIC_INTELLIGENCE_POLICY='semantic-intelligence-policy-v1'
const baseBrainFlags=['TALKORA_GUIDED_QWEN_ENABLED','TALKORA_UNIVERSAL_SEMANTIC_ENABLED','TALKORA_SEMANTIC_EVALUATION_ENABLED'] as const
const scopedBrainFlags=['TALKORA_SEMANTIC_INTELLIGENCE_V2_ENABLED','TALKORA_GRADE4_SEMANTIC_ENABLED','TALKORA_HELLO_LESSON_WIDE_ENABLED','TALKORA_COLOURS_LESSON_WIDE_ENABLED','TALKORA_SEMANTIC_RECALL_ENABLED','TALKORA_CLASS2_SEMANTIC_STAFF_ENABLED','TALKORA_CURRICULUM_SEMANTIC_STAFF_ENABLED','TALKORA_SEMANTIC_NEGATIVE_PROBE_ENABLED'] as const
export function requiredBrainSemanticFlags(config:NodeJS.ProcessEnv=process.env):string[]{
 return [...baseBrainFlags,...scopedBrainFlags.filter(flag=>config[flag]==='true')]
}
export {localQwenFirstConfiguration,productionClassroomSemanticConfiguration} from '../config/semantic-runtime'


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
 return Object.fromEntries(Object.entries({baseline,hello,colours,negatives,curriculum,drafts,...(process.env.TALKORA_GRADE4_SEMANTIC_ENABLED==='true'?{likes}:{}),...(process.env.TALKORA_SEMANTIC_INTELLIGENCE_V2_ENABLED==='true'?{intelligence}:{})}).map(([name,rows])=>[name,{
  count:rows.length,sha256:createHash('sha256').update(canonical(rows),'utf8').digest('hex')
 }]))
}
export type ExpectedCloudProviderChain = {
 providerChain: string[]
 primaryProvider: 'mixlayer'
 primaryModel: 'qwen/qwen3.5-4b-free'
 fallbackModel: 'qwen3:4b-instruct'
}

export function expectedCloudProviderChain(config:NodeJS.ProcessEnv=process.env):ExpectedCloudProviderChain|null{
 if(config.TALKORA_CLOUD_STUDENT_TRAFFIC_ENABLED!=='YES')return null
 return {
  providerChain:(config.TALKORA_EXPECTED_BRAIN_PROVIDER_CHAIN||'').split(',').map(x=>x.trim()).filter(Boolean),
  primaryProvider:'mixlayer',
  primaryModel:'qwen/qwen3.5-4b-free',
  fallbackModel:'qwen3:4b-instruct',
 }
}

export function verifySemanticCapabilities(value:unknown,expectedModel:string,expectedPolicy?:string,requiredFlags:readonly string[]=[],expectedCloud?:ExpectedCloudProviderChain|null){
 if(!value||typeof value!=='object'||Array.isArray(value))return {passed:false,reason:'invalid_response'}
 const result=value as Record<string,unknown>
 if(result.version!==UNIVERSAL_SEMANTIC_VERSION||result.inferenceVerified!==false||result.studentReleaseCertified!==false)
  return {passed:false,reason:'incompatible_contract'}
 if(result.model!==expectedModel)return {passed:false,reason:'configured_model_mismatch'}
 if(expectedPolicy!==undefined&&result.evaluationPolicy!==expectedPolicy)
  return {passed:false,reason:'evaluation_policy_mismatch',expectedPolicy}
 // A registry can match while the independently implemented screen or model
 // rubric has drifted. Require explicit versions whenever Phase 2 is requested.
 if(requiredFlags.includes('TALKORA_GRADE4_SEMANTIC_ENABLED')||
    requiredFlags.includes('TALKORA_SEMANTIC_INTELLIGENCE_V2_ENABLED')){
  if(result.semanticInputPolicy!==REQUIRED_SEMANTIC_INPUT_POLICY)
   return {passed:false,reason:'semantic_input_policy_mismatch',expectedPolicy:REQUIRED_SEMANTIC_INPUT_POLICY}
 }
 if(requiredFlags.includes('TALKORA_SEMANTIC_INTELLIGENCE_V2_ENABLED')&&
    result.semanticIntelligencePolicy!==REQUIRED_SEMANTIC_INTELLIGENCE_POLICY)
  return {passed:false,reason:'semantic_intelligence_policy_mismatch',expectedPolicy:REQUIRED_SEMANTIC_INTELLIGENCE_POLICY}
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
 if(!expectedCloud&&result.studentTrafficGateEnabled===true)
  return {passed:false,reason:'unexpected_cloud_student_traffic_enabled'}
 if(expectedCloud){
  const chain=Array.isArray(result.providerChain)?result.providerChain as Array<Record<string,unknown>>:[]
  const actual=chain.map(row=>({provider:row?.provider,model:row?.model}))
  const expected=expectedCloud.providerChain.map((provider,index)=>({
   provider,model:index===0?expectedCloud.primaryModel:index===expectedCloud.providerChain.length-1?expectedCloud.fallbackModel:
     provider==='bytez'?'Qwen/Qwen3-4B-Instruct-2507':''
  }))
  if(expectedCloud.providerChain.length!==3||expectedCloud.providerChain.join(',')!=='mixlayer,bytez,ollama'||
     JSON.stringify(actual)!==JSON.stringify(expected)||
     result.primaryProvider!==expectedCloud.primaryProvider||result.primaryModel!==expectedCloud.primaryModel||
     result.runtimeMode!=='approved-production-candidate'||result.studentTrafficGateEnabled!==true)
   return {passed:false,reason:'provider_chain_mismatch'}
 }
 return {passed:true,reason:'registries_and_configured_model_match',...(expectedPolicy?{evaluationPolicy:expectedPolicy}:{}),
  ...(expectedCloud?{primaryProvider:expectedCloud.primaryProvider,primaryModel:expectedCloud.primaryModel}: {})}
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
  return verifySemanticCapabilities(await res.json(),CANONICAL_QWEN_MODEL,expectedPolicy,requiredFlags,expectedCloudProviderChain())
 }catch{return {passed:false,reason:'transport_or_invalid_response'}}
}
