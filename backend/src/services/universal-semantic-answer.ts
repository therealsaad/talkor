import coloursLessonWideRegistry from '../curriculum/spoken-v2/semantic-colours-lesson-wide.json'
import lessonWideRegistry from '../curriculum/spoken-v2/semantic-hello-lesson-wide.json'
import registry from '../curriculum/spoken-v2/semantic-rubrics.json'
import {brainOrigin} from '../config/voice-service-origins'
import {logger} from '../utils/logger'
import {env} from '../config/env'
import type {SemanticCircuitBreaker} from './semantic-circuit-breaker'
import {canonicalSpokenEnglish} from './semantic-transliteration'
import {semanticMode} from './semantic-answer-evaluator'

export const UNIVERSAL_SEMANTIC_VERSION='semantic-answer-v2'
export type UniversalVerdict='match'|'partial'|'retry'|'uncertain'
type Rubric=typeof registry[number]
export type LessonWideRubric={lessonId:string;revision:string;stepId:string;kind:string;target:string;targets:string[];question:string;grammar:string;independent:boolean;matches:string[];candidates:string[];partials:string[];negativeProbe:string}
export type SemanticStep={id:string;text:string;targets:readonly string[];listenAfter:boolean;independent:boolean}
export type SemanticDecision={verdict:UniversalVerdict;source:'RULE'|'QWEN_SEMANTIC'}
export function universalSemanticEnabled(){
 return process.env.TALKORA_UNIVERSAL_SEMANTIC_ENABLED==='true'&&semanticMode()!=='off'
}
export function registeredRubric(lessonId:string,revision:string,step:SemanticStep):Rubric|undefined{
 if(!step.listenAfter||step.independent||step.targets.length!==1)return undefined
 return registry.find(r=>r.lessonId===lessonId&&r.revision===revision&&r.stepId===step.id&&r.question===step.text&&r.target===step.targets[0])
}
/** New scopes are separately opt-in. Match the full authored target array
 * and assessment status; legacy coaching and memory still use registeredRubric. */
export function registeredLessonWideRubric(lessonId:string,revision:string,step:SemanticStep):LessonWideRubric|undefined{
 if(!step.listenAfter)return undefined
 return [...lessonWideRegistry,...coloursLessonWideRegistry].find(r=>r.lessonId===lessonId&&r.revision===revision&&r.stepId===step.id&&
  r.question===step.text&&r.independent===step.independent&&r.targets.length===step.targets.length&&r.targets.every((target,i)=>target===step.targets[i]))
}
export function registeredValidationRubric(lessonId:string,revision:string,step:SemanticStep){
 const old=registeredRubric(lessonId,revision,step)
 if(old)return old
 const flag=lessonId==='spoken-v2-g01-l02'?'TALKORA_COLOURS_LESSON_WIDE_ENABLED':'TALKORA_HELLO_LESSON_WIDE_ENABLED'
 if(process.env[flag]!=='true'||step.independent&&process.env.TALKORA_SEMANTIC_RECALL_ENABLED!=='true')return undefined
 return registeredLessonWideRubric(lessonId,revision,step)
}
// Only exact authored expressions can cross the brain boundary. No identity,
// IDs of children, raw audio, unrelated words, arbitrary prompts or names.
export function boundedRubricCandidate(r:Rubric|LessonWideRubric,transcript:string|null,allowTransliteration=false){
 if(!transcript||transcript.length>120)return null
 const normalized=transcript.normalize('NFKC').toLowerCase().trim()
 const raw=allowTransliteration?canonicalSpokenEnglish(normalized):normalized
 if(!raw||! /^[a-z '’.,!]+$/.test(raw))return null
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
export async function evaluateUniversalAnswer(lessonId:string,revision:string,step:SemanticStep,transcript:string|null,signal:AbortSignal,breaker?:SemanticCircuitBreaker):Promise<SemanticDecision|null>{
 if(!universalSemanticEnabled()||signal.aborted)return null
 const rubric=registeredValidationRubric(lessonId,revision,step)
 if(!rubric)return null
 const candidate=boundedRubricCandidate(rubric,transcript,process.env.TALKORA_SEMANTIC_MULTILINGUAL_ENABLED==='true')
 if(!candidate)return {verdict:'retry',source:'RULE'}
 if(candidate.local==='partial')return {verdict:'partial',source:'RULE'}
 const scope={version:UNIVERSAL_SEMANTIC_VERSION,lessonId,revision,stepId:step.id}
 const fallback:SemanticDecision={verdict:candidate.local,source:'RULE'}
 const key=process.env.TALKORA_SERVICE_KEY||env.talkoraServiceKey
 // Do not silently replace an explicit model rejection with a rule match.
 // On genuine service failure only the conservative reviewed patterns qualify.
 const unavailable=(reason:string,meta:Record<string,unknown>={})=>{
  logger.warn('Universal semantic evaluation unavailable',{...scope,reason,...meta})
 }
 if(key.length<32){unavailable('missing_service_credential');return null}
 let origin:string
 try{origin=brainOrigin()}catch{unavailable('invalid_origin');return null}
 const settle=breaker?.acquire()
 if(breaker&&settle===null){unavailable('circuit_open',{fallback:'RULE'});return fallback}
 try{
  const response=await fetch(origin+'/v2/brain/semantic-answer-v2',{method:'POST',redirect:'error',
   headers:{'Content-Type':'application/json','X-Talkora-Service-Key':key},
   body:JSON.stringify({...scope,phrase:candidate.phrase}),signal:AbortSignal.any([signal,AbortSignal.timeout(4500)])})
  if(signal.aborted){settle?.('neutral');return null}
  if(!response.ok){
   // In Qwen-first mode only explicit transient status codes can trigger
   // fallback. A 503 can also mean missing service authentication in Python.
   const transient=breaker?[429,500,502,504].includes(response.status):response.status>=500
   settle?.(transient?'transient':'healthy')
   unavailable('http_status',{status:response.status,fallback:transient?'RULE':'NONE'})
   return transient?fallback:null
  }
  const payload=await response.json().catch(()=>null)
  const result=parseUniversalDecision(payload,scope)
  if(signal.aborted){settle?.('neutral');return null}
  settle?.('healthy')
  if(!result){unavailable('invalid_scoped_response');return null}
  return {verdict:result,source:'QWEN_SEMANTIC'}
 }catch{
  if(signal.aborted){settle?.('neutral');return null}
  settle?.('transient')
  unavailable('transport_or_timeout',{fallback:'RULE'})
  return fallback
 }
}


