import registry from '../curriculum/spoken-v2/semantic-rubrics.json'
import {brainOrigin} from '../config/voice-service-origins'
import {env} from '../config/env'
import {semanticMode} from './semantic-answer-evaluator'

export const UNIVERSAL_SEMANTIC_VERSION='semantic-answer-v2'
export type UniversalVerdict='match'|'partial'|'retry'|'uncertain'
type Rubric=typeof registry[number]
type Step={id:string;text:string;targets:readonly string[];listenAfter:boolean;independent:boolean}
type Decision={verdict:UniversalVerdict;source:'RULE'|'QWEN_SEMANTIC'}
export function universalSemanticEnabled(){
 return process.env.TALKORA_UNIVERSAL_SEMANTIC_ENABLED==='true'&&semanticMode()!=='off'
}
export function registeredRubric(lessonId:string,revision:string,step:Step):Rubric|undefined{
 if(!step.listenAfter||step.independent||step.targets.length!==1)return undefined
 return registry.find(r=>r.lessonId===lessonId&&r.revision===revision&&r.stepId===step.id&&r.question===step.text&&r.target===step.targets[0])
}
// Only exact authored expressions can cross the brain boundary. No identity,
// IDs of children, raw audio, unrelated words, arbitrary prompts or names.
export function boundedRubricCandidate(r:Rubric,transcript:string|null){
 if(!transcript||transcript.length>120)return null
 const raw=transcript.normalize('NFKC').toLowerCase().trim()
 if(!/^[a-z '’.,!]+$/.test(raw))return null
 const phrase=raw.replace(/[.,!]+$/,'').replace(/['’]/g,' ').replace(/ +/g,' ').trim()
 if(r.matches.includes(phrase))return {phrase,local:'match' as const}
 if(r.candidates.includes(phrase))return {phrase,local:'uncertain' as const}
 if(r.partials.includes(phrase))return {phrase,local:'partial' as const}
 return null
}
export function parseUniversalDecision(value:unknown,scope:Record<string,string>):UniversalVerdict|null{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==Object.keys(scope).length+1)return null
 const result=value as Record<string,unknown>
 if(Object.entries(scope).some(([k,v])=>result[k]!==v))return null
 return result.verdict==='match'||result.verdict==='partial'||result.verdict==='retry'||result.verdict==='uncertain'?result.verdict:null
}
export async function evaluateUniversalAnswer(lessonId:string,revision:string,step:Step,transcript:string|null,signal:AbortSignal):Promise<Decision|null>{
 if(!universalSemanticEnabled()||signal.aborted)return null
 const rubric=registeredRubric(lessonId,revision,step)
 if(!rubric)return null
 const candidate=boundedRubricCandidate(rubric,transcript)
 if(!candidate)return {verdict:'retry',source:'RULE'}
 if(candidate.local==='partial')return {verdict:'partial',source:'RULE'}
 const scope={version:UNIVERSAL_SEMANTIC_VERSION,lessonId,revision,stepId:step.id}
 const fallback:Decision={verdict:candidate.local,source:'RULE'}
 const key=process.env.TALKORA_SERVICE_KEY||env.talkoraServiceKey
 // Do not silently replace an explicit model rejection with a rule match.
 // On genuine service failure only the conservative reviewed patterns qualify.
 if(key.length<32)return null
 try{
  const response=await fetch(brainOrigin()+'/v2/brain/semantic-answer-v2',{method:'POST',redirect:'error',
   headers:{'Content-Type':'application/json','X-Talkora-Service-Key':key},
   body:JSON.stringify({...scope,phrase:candidate.phrase}),signal:AbortSignal.any([signal,AbortSignal.timeout(4500)])})
  if(signal.aborted)return null
  if(!response.ok)return response.status>=500?fallback:null
  const payload=await response.json().catch(()=>null)
  const result=parseUniversalDecision(payload,scope)
  if(signal.aborted)return null
  return result?{verdict:result,source:'QWEN_SEMANTIC'}:null
 }catch{return signal.aborted?null:fallback}
}
