/** Authored finite expression policy; no raw free-form learner text. The new
 * grammar can make a candidate eligible, never a deterministic acceptance. */
export type IntelligenceScope={lessonId:string;revision:string;stepId:string}
export type ExpressionRule=IntelligenceScope&{pattern:string;positive:string;negative:string}
export function intelligenceEnabled(config:Record<string,string|undefined>=process.env){
 return config.TALKORA_SEMANTIC_INTELLIGENCE_V2_ENABLED==='true'
}
export function scopedIntelligenceCandidate(rows:readonly ExpressionRule[],scope:IntelligenceScope,phrase:string,enabled:boolean){
 if(!enabled||phrase.length>120||! /^[a-z]+(?: [a-z]+){0,11}$/.test(phrase))return false
 const row=rows.find(r=>r.lessonId===scope.lessonId&&r.revision===scope.revision&&r.stepId===scope.stepId)
 return !!row&&new RegExp('^(?:'+row.pattern+')$').test(phrase)
}
/** A reviewed incomplete response cannot count as mastery. */
export function capIncompleteVerdict<T extends 'match'|'partial'|'retry'|'uncertain'>(verdict:T,knownIncomplete:boolean):T|'partial'{
 return knownIncomplete&&verdict==='match'?'partial':verdict
}
