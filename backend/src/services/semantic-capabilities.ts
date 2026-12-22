import {createHash} from 'node:crypto'
import baseline from '../curriculum/spoken-v2/semantic-rubrics.json'
import hello from '../curriculum/spoken-v2/semantic-hello-lesson-wide.json'
import colours from '../curriculum/spoken-v2/semantic-colours-lesson-wide.json'
import negatives from '../curriculum/spoken-v2/semantic-negative-probes.json'
import {brainOrigin} from '../config/voice-service-origins'
import {env} from '../config/env'
import {CANONICAL_QWEN_MODEL,canonicalQwenConfigured} from '../config/qwen-runtime'
import {UNIVERSAL_SEMANTIC_VERSION} from './universal-semantic-answer'

export const REQUIRED_SEMANTIC_EVALUATION_POLICY='semantic-answer-policy-8.16.2'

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
 return Object.fromEntries(Object.entries({baseline,hello,colours,negatives}).map(([name,rows])=>[name,{
  count:rows.length,sha256:createHash('sha256').update(canonical(rows),'utf8').digest('hex')
 }]))
}
export function verifySemanticCapabilities(value:unknown,expectedModel:string,expectedPolicy?:string){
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
 return {passed:true,reason:'registries_and_configured_model_match',...(expectedPolicy?{evaluationPolicy:expectedPolicy}:{})}
}
/** Authenticated preflight checks exact registry contents, not just HTTP readiness.
 * Does not claim actual inference or any production release. */
export async function checkSemanticCapabilities(expectedPolicy?:string){
 const key=process.env.TALKORA_SERVICE_KEY||env.talkoraServiceKey
 if(key.length<32)return {passed:false,reason:'missing_service_credential'}
 if(!canonicalQwenConfigured())return {passed:false,reason:'configured_model_mismatch'}
 try{
  const res=await fetch(brainOrigin()+'/v2/brain/semantic-capabilities',{method:'GET',redirect:'error',
   headers:{'X-Talkora-Service-Key':key},signal:AbortSignal.timeout(3500)})
  if(!res.ok)return {passed:false,reason:'http_status',status:res.status}
  return verifySemanticCapabilities(await res.json(),CANONICAL_QWEN_MODEL,expectedPolicy)
 }catch{return {passed:false,reason:'transport_or_invalid_response'}}
}
