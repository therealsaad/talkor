import coloursLessonWideRegistry from '../curriculum/spoken-v2/semantic-colours-lesson-wide.json'
import lessonWideRegistry from '../curriculum/spoken-v2/semantic-hello-lesson-wide.json'
import registry from '../curriculum/spoken-v2/semantic-rubrics.json'
import reviewed from '../curriculum/spoken-v2/semantic-curriculum-reviewed.json'
import {draftPracticeRubric,type DraftPracticeRow} from '../curriculum/spoken-v2/universal-draft-practice'
import {brainOrigin} from '../config/voice-service-origins'
import {logger} from '../utils/logger'
import {env} from '../config/env'
import type {SemanticCircuitBreaker} from './semantic-circuit-breaker'
import {canonicalSpokenEnglish} from './semantic-transliteration'
import {semanticMode} from './semantic-answer-evaluator'
import {pictureIdentificationCandidate,type PictureContext} from '../curriculum/spoken-v2/reviewed-picture-context'

export const UNIVERSAL_SEMANTIC_VERSION='semantic-answer-v2'
export type UniversalVerdict='match'|'partial'|'retry'|'uncertain'
type Rubric=typeof registry[number] | typeof reviewed[number]
export const registeredSemanticRows:readonly Rubric[]=Object.freeze([...registry,...reviewed])
export type LessonWideRubric={lessonId:string;revision:string;stepId:string;kind:string;target:string;targets:string[];question:string;grammar:string;independent:boolean;matches:string[];candidates:string[];partials:string[];negativeProbe:string;pictureContext?:PictureContext}
export type SemanticStep={id:string;text:string;targets:readonly string[];listenAfter:boolean;independent:boolean}
export type SemanticDecision={verdict:UniversalVerdict;source:'RULE'|'QWEN_SEMANTIC'}
export function universalSemanticEnabled(){
 return process.env.TALKORA_UNIVERSAL_SEMANTIC_ENABLED==='true'&&semanticMode()!=='off'
}
export function registeredRubric(lessonId:string,revision:string,step:SemanticStep):Rubric|undefined{
 if(!step.listenAfter||step.independent||step.targets.length!==1)return undefined
 return registeredSemanticRows.find(r=>r.lessonId===lessonId&&r.revision===revision&&r.stepId===step.id&&r.question===step.text&&r.target===step.targets[0])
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
 const row=registeredLessonWideRubric(lessonId,revision,step)
 if(!row)return undefined
 // Flags are associated with explicit registries, never guessed from an unknown lesson.
 const flag=coloursLessonWideRegistry.some(r=>r===row)?'TALKORA_COLOURS_LESSON_WIDE_ENABLED':
  lessonWideRegistry.some(r=>r===row)?'TALKORA_HELLO_LESSON_WIDE_ENABLED':undefined
 if(!flag||process.env[flag]!=='true'||step.independent&&process.env.TALKORA_SEMANTIC_RECALL_ENABLED!=='true')return undefined
 return row
}
// Closed, compositional grammars for reviewed Class 1 picture, context and colour tasks.
// Every word is fixed or a reviewed target; no wildcard captures learner data.
// Novel forms are model-only (uncertain on outage), never new rule matches.
export function composedPictureCandidate(r:Rubric|LessonWideRubric|DraftPracticeRow,phrase:string){
 if('pictureContext' in r&&r.pictureContext&&pictureIdentificationCandidate(r.pictureContext,phrase))return true
 if(r.lessonId!=='spoken-v2-g01-l01'||r.kind!=='vocabulary'||r.grammar!=='not-required'||('targets' in r&&r.targets.length!==1))return false
 const target='targets' in r?r.targets[0]:r.target
 const nouns:Record<string,string>={boy:'boy',girl:'girl',teacher:'teacher',friend:'friend',school:'school',book:'book',bag:'(?:bag|backpack|school bag|schoolbag|book bag|bookbag|rucksack|satchel)'}
 if(!('targets' in r)){nouns.school='(?:school|schoolhouse)';nouns.book='(?:book|notebook|storybook|textbook)'}
 if(!Object.prototype.hasOwnProperty.call(nouns,target))return false
 const prefix='(?:(?:i think |i guess )?(?:(?:this|that|it|he|she) (?:is|s) |i (?:can see|see|am looking at) )|here is |there is )?'
 const determiner='(?:(?:a|the|my|our|your|his|her|their) )?'
 return new RegExp('^'+prefix+determiner+nouns[target]+'$').test(phrase)
}
const colours=new Set(['red','blue','green','yellow','black','white','pink','orange','brown','purple'])
export function composedColourCandidate(r:Rubric|LessonWideRubric|DraftPracticeRow,phrase:string){
 if(r.lessonId!=='spoken-v2-g01-l02'||('targets' in r&&r.targets.length!==1))return false
 const target='targets' in r?r.targets[0]:r.target
 if(!colours.has(target))return false
 // Word-repetition practice stays exact; card identification and full sentences may vary.
 if(!(r.kind==='sentence'&&r.grammar==='complete-colour-sentence')&&
    !(r.kind==='vocabulary'&&r.grammar==='not-required'&&'targets' in r&&r.question==='Look at this card. What colour is it?'))return false
 const prefix='(?:i (?:think|guess) )?(?:(?:this|that|it) (?:is|s|looks) |(?:this card|that card|the card|the colour|the color) is |i (?:can see|see) )'
 return new RegExp('^'+prefix+target+'(?: in (?:colour|color))?$').test(phrase)
}
export function composedContextCandidate(r:Rubric|LessonWideRubric|DraftPracticeRow,phrase:string){
 if(r.lessonId!=='spoken-v2-g01-l01'||r.kind!=='contextual'||r.grammar!=='not-required'||'targets' in r)return false
 if(r.target==='bag'&&['spoken-v2-g01-l01-s04-t06','spoken-v2-g01-l01-s07-t05'].includes(r.stepId))
  return /^(?:i|we) (?:carry|keep|put) (?:(?:my|our|the) )?books in (?:(?:a|the|my|our) )?(?:bag|backpack|school bag|schoolbag|book bag|bookbag|rucksack|satchel)$/.test(phrase)
 if(r.target==='teacher'&&r.stepId==='spoken-v2-g01-l01-s03-t07')
  return /^(?:(?:a|an|the|my|our) )?(?:teacher|educator|instructor) (?:helps (?:me|us) learn|teaches (?:me|us)(?: english)?)$/.test(phrase)
 return false
}
/** Only server-authored finite classroom grammars may expand the exact lists.
 * This admits a candidate to Qwen, not to deterministic progress. */
export function composedClassroomCandidate(r:Rubric|LessonWideRubric|DraftPracticeRow,phrase:string){
 if(!r.lessonId.startsWith('spoken-v2-g02-')||r.revision!=='v1'||!('composedPattern' in r)||typeof r.composedPattern!=='string')return false
 return new RegExp('^(?:'+r.composedPattern+')r:Rubric|LessonWideRubric|DraftPracticeRow,transcript:string|null,allowTransliteration=false){
 if(!transcript||transcript.length>120)return null
 const normalized=transcript.normalize('NFKC').toLowerCase().trim()
 // A single terminal question mark from STT can indicate a tentative answer.
 // It never becomes a deterministic match; explicit questions still fail the grammar.
 const tentative=normalized.endsWith('?')
 let input=(tentative?normalized.slice(0,-1):normalized).trim().replace(/।$/u,'')
 // Sarvam may format this exact reviewed counting sentence as a numeral.
 if(r.stepId==='spoken-v2-g02-l02-s11'&&/^(?:windows )?there are 2 windows(?: here)?[.!]?$/.test(input))input=input.replace('2','two')
 const raw=allowTransliteration?canonicalSpokenEnglish(input):input
 if(!raw||! /^[a-z '’.,!]+$/.test(raw))return null
 const phrase=raw.replace(/[.,!]+$/,'').replace(/['’]/g,' ').replace(/ +/g,' ').trim()
 if(!phrase||phrase.length>120||phrase.split(' ').length>12)return null
 if(r.matches.includes(phrase))return {phrase,local:tentative?'uncertain' as const:'match' as const}
 if(r.candidates.includes(phrase))return {phrase,local:'uncertain' as const}
 if(r.partials.includes(phrase))return {phrase,local:'partial' as const}
 if(composedPictureCandidate(r,phrase)||composedColourCandidate(r,phrase)||composedContextCandidate(r,phrase)||composedClassroomCandidate(r,phrase))return {phrase,local:'uncertain' as const}
 return null
}
export function parseUniversalDecision(value:unknown,scope:Record<string,string>):UniversalVerdict|null{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==Object.keys(scope).length+1)return null
 const result=value as Record<string,unknown>
 if(Object.entries(scope).some(([k,v])=>result[k]!==v))return null
 return result.verdict==='match'||result.verdict==='partial'||result.verdict==='retry'||result.verdict==='uncertain'?result.verdict:null
}
export async function evaluateUniversalAnswer(lessonId:string,revision:string,step:SemanticStep,transcript:string|null,signal:AbortSignal,breaker?:SemanticCircuitBreaker,allowStaffDraft=false):Promise<SemanticDecision|null>{
 if(!universalSemanticEnabled()||signal.aborted)return null
 const rubric=allowStaffDraft?draftPracticeRubric(lessonId,revision,step):registeredValidationRubric(lessonId,revision,step)
 if(!rubric)return null
 const candidate=boundedRubricCandidate(rubric,transcript,process.env.TALKORA_SEMANTIC_MULTILINGUAL_ENABLED==='true')
 const scope={version:UNIVERSAL_SEMANTIC_VERSION,lessonId,revision,stepId:step.id}
 const trace=(reason:string,extra:Record<string,unknown>={})=>{
  if(process.env.TALKORA_GUIDED_TURN_TIMING==='true')logger.info('Semantic validation path',{...scope,reason,...extra})
 }
 if(!candidate){trace('privacy_or_curriculum_prefilter',{modelInvoked:false});return {verdict:'retry',source:'RULE'}}
 if(candidate.local==='partial'){trace('reviewed_partial',{modelInvoked:false});return {verdict:'partial',source:'RULE'}}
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
  trace('model_request',{candidateClass:rubric.matches.includes(candidate.phrase)?'reviewed_match':rubric.candidates.includes(candidate.phrase)?'reviewed_candidate':'composed_candidate'})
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
  trace('model_verdict',{verdict:result});return {verdict:result,source:'QWEN_SEMANTIC'}
 }catch{
  if(signal.aborted){settle?.('neutral');return null}
  settle?.('transient')
  unavailable('transport_or_timeout',{fallback:'RULE'})
  return fallback
 }
}

/** Distinguish a privacy pre-filter from an actual model decision and a reviewed
 * fallback, without recording the learner utterance. No authority is added. */
export function semanticDecisionPath(decision:SemanticDecision|null|undefined){
 if(!decision)return 'NO_DECISION'
 if(decision.source==='QWEN_SEMANTIC')return 'QWEN_VERDICT'
 if(decision.verdict==='retry')return 'PREFILTER_RETRY'
 if(decision.verdict==='partial')return 'REVIEWED_PARTIAL'
 if(decision.verdict==='match')return 'REVIEWED_FALLBACK'
 return 'NO_CREDIT_FALLBACK'
}
).test(phrase)
}
export function boundedRubricCandidate(r:Rubric|LessonWideRubric|DraftPracticeRow,transcript:string|null,allowTransliteration=false){
 if(!transcript||transcript.length>120)return null
 const normalized=transcript.normalize('NFKC').toLowerCase().trim()
 // A single terminal question mark from STT can indicate a tentative answer.
 // It never becomes a deterministic match; explicit questions still fail the grammar.
 const tentative=normalized.endsWith('?')
 const input=(tentative?normalized.slice(0,-1):normalized).trim().replace(/।$/u,'')
 const raw=allowTransliteration?canonicalSpokenEnglish(input):input
 if(!raw||! /^[a-z '’.,!]+$/.test(raw))return null
 const phrase=raw.replace(/[.,!]+$/,'').replace(/['’]/g,' ').replace(/ +/g,' ').trim()
 if(!phrase||phrase.length>120||phrase.split(' ').length>12)return null
 if(r.matches.includes(phrase))return {phrase,local:tentative?'uncertain' as const:'match' as const}
 if(r.candidates.includes(phrase))return {phrase,local:'uncertain' as const}
 if(r.partials.includes(phrase))return {phrase,local:'partial' as const}
 if(composedPictureCandidate(r,phrase)||composedColourCandidate(r,phrase)||composedContextCandidate(r,phrase))return {phrase,local:'uncertain' as const}
 return null
}
export function parseUniversalDecision(value:unknown,scope:Record<string,string>):UniversalVerdict|null{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==Object.keys(scope).length+1)return null
 const result=value as Record<string,unknown>
 if(Object.entries(scope).some(([k,v])=>result[k]!==v))return null
 return result.verdict==='match'||result.verdict==='partial'||result.verdict==='retry'||result.verdict==='uncertain'?result.verdict:null
}
export async function evaluateUniversalAnswer(lessonId:string,revision:string,step:SemanticStep,transcript:string|null,signal:AbortSignal,breaker?:SemanticCircuitBreaker,allowStaffDraft=false):Promise<SemanticDecision|null>{
 if(!universalSemanticEnabled()||signal.aborted)return null
 const rubric=allowStaffDraft?draftPracticeRubric(lessonId,revision,step):registeredValidationRubric(lessonId,revision,step)
 if(!rubric)return null
 const candidate=boundedRubricCandidate(rubric,transcript,process.env.TALKORA_SEMANTIC_MULTILINGUAL_ENABLED==='true')
 const scope={version:UNIVERSAL_SEMANTIC_VERSION,lessonId,revision,stepId:step.id}
 const trace=(reason:string,extra:Record<string,unknown>={})=>{
  if(process.env.TALKORA_GUIDED_TURN_TIMING==='true')logger.info('Semantic validation path',{...scope,reason,...extra})
 }
 if(!candidate){trace('privacy_or_curriculum_prefilter',{modelInvoked:false});return {verdict:'retry',source:'RULE'}}
 if(candidate.local==='partial'){trace('reviewed_partial',{modelInvoked:false});return {verdict:'partial',source:'RULE'}}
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
  trace('model_request',{candidateClass:rubric.matches.includes(candidate.phrase)?'reviewed_match':rubric.candidates.includes(candidate.phrase)?'reviewed_candidate':'composed_candidate'})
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
  trace('model_verdict',{verdict:result});return {verdict:result,source:'QWEN_SEMANTIC'}
 }catch{
  if(signal.aborted){settle?.('neutral');return null}
  settle?.('transient')
  unavailable('transport_or_timeout',{fallback:'RULE'})
  return fallback
 }
}

/** Distinguish a privacy pre-filter from an actual model decision and a reviewed
 * fallback, without recording the learner utterance. No authority is added. */
export function semanticDecisionPath(decision:SemanticDecision|null|undefined){
 if(!decision)return 'NO_DECISION'
 if(decision.source==='QWEN_SEMANTIC')return 'QWEN_VERDICT'
 if(decision.verdict==='retry')return 'PREFILTER_RETRY'
 if(decision.verdict==='partial')return 'REVIEWED_PARTIAL'
 if(decision.verdict==='match')return 'REVIEWED_FALLBACK'
 return 'NO_CREDIT_FALLBACK'
}
