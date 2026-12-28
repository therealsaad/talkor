import {semanticMode} from './semantic-answer-evaluator'
import {evaluateUniversalAnswer,registeredValidationRubric,universalSemanticEnabled,type SemanticDecision,type SemanticStep} from './universal-semantic-answer'
import {SemanticCircuitBreaker} from './semantic-circuit-breaker'

const breaker=new SemanticCircuitBreaker()

/** Only existing authorized, registered speaking turns (including opt-in recall) opt in.
 * Social/help handlers retain their original routing; this does not grant access. */
export function qwenFirstApplies(lessonId:string,revision:string,step:SemanticStep,eligible:boolean,heard:boolean):boolean{
 return process.env.TALKORA_QWEN_FIRST_VALIDATION_ENABLED==='true'&&
  universalSemanticEnabled()&&eligible&&heard&&!!registeredValidationRubric(lessonId,revision,step)
}

export function evaluateQwenFirstAnswer(lessonId:string,revision:string,step:SemanticStep,transcript:string|null,signal:AbortSignal){
 return evaluateUniversalAnswer(lessonId,revision,step,transcript,signal,breaker)
}

/** The old rule decision is observational in approve mode, not a second
 * opportunity to accept a Qwen reject/uncertain or an invalid response.
 * Shadow mode remains non-authoritative. Only the reviewed fallback verdict
 * returned by the semantic evaluator can grant fallback acceptance. */
export function resolveQwenFirstDecision(ruleAccepted:boolean,semantic:SemanticDecision|null,mode=semanticMode(),requireModel=false){
 const accepted=mode==='approve'
  ? requireModel?semantic?.source==='QWEN_SEMANTIC'&&semantic.verdict==='match':semantic?.verdict==='match'
  : ruleAccepted
 const evaluationSource=accepted?(mode==='approve'?semantic!.source:'RULE'):'RETRY'
 return {accepted,evaluationSource,disagreement:semantic?.source==='QWEN_SEMANTIC'&&ruleAccepted!==(semantic.verdict==='match')}
}
