import {semanticMode} from './semantic-answer-evaluator'
import type {SemanticDecision} from './universal-semantic-answer'

/** Optional optimization only after an authoritative, actual Qwen verdict.
 * Grading and progress remain unchanged; explicit help stays outside this path. */
export function fastSemanticFeedback(primary:boolean,decision:SemanticDecision|null|undefined){
 return process.env.TALKORA_GUIDED_FAST_SEMANTIC_FEEDBACK==='true'&&semanticMode()==='approve'&&primary&&decision?.source==='QWEN_SEMANTIC'
}
