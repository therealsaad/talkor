import {greetingTurn,greetingsId} from '../curriculum/spoken-v2/greetings'
import {homeId,homePrompts} from '../curriculum/spoken-v2/my-home'
import registry from '../curriculum/spoken-v2/semantic-rubrics.json'
import {registeredRubric,type SemanticStep} from './universal-semantic-answer'
import {qwenFirstApplies,evaluateQwenFirstAnswer,resolveQwenFirstDecision} from './qwen-first-validation'

export const CLASS2_SEMANTIC_REVISION='v1'
const units=[greetingsId,homeId]
function normalizedModel(value:string){
 return value.toLowerCase().replace(/[^a-z ]/g,' ').replace(/ +/g,' ').trim().replace('you re','you are')
}
/** Reconstruct scope from the live authored lesson, never client-provided text.
 * Only a static registered model sentence is eligible; independent turns and
 * acoustic pronunciation/chant work are intentionally excluded. */
export function class2SemanticStep(levelId:string,stepId:string):SemanticStep|undefined{
 if(!units.includes(levelId))return undefined
 const r=registry.find(r=>r.lessonId===levelId&&r.revision===CLASS2_SEMANTIC_REVISION&&r.stepId===stepId)
 if(!r)return undefined
 const [id,part]=stepId.split('-t')
 const prompt=levelId===greetingsId?greetingTurn(id,Number(part??0)):homePrompts.find(p=>p.id===stepId)
 if(!prompt||prompt.independent||!prompt.model)return undefined
 const model=normalizedModel(prompt.model)
 if(!r.matches.includes(model))return undefined
 const target=levelId===greetingsId?model:(prompt as typeof homePrompts[number]).words[0]
 const step={id:stepId,text:prompt.question,targets:[target],listenAfter:true,independent:false}
 return registeredRubric(levelId,CLASS2_SEMANTIC_REVISION,step)?step:undefined
}
export async function class2StaffSemanticDecision(input:{levelId:string;stepId:string;staff:boolean;heard:boolean;ruleAccepted:boolean;transcript:string|null;signal:AbortSignal}){
 if(!input.staff||process.env.TALKORA_CLASS2_SEMANTIC_STAFF_ENABLED!=='true')return null
 const step=class2SemanticStep(input.levelId,input.stepId)
 if(!step||!qwenFirstApplies(input.levelId,CLASS2_SEMANTIC_REVISION,step,true,input.heard))return null
 const semantic=await evaluateQwenFirstAnswer(input.levelId,CLASS2_SEMANTIC_REVISION,step,input.transcript,input.signal)
 return {...resolveQwenFirstDecision(input.ruleAccepted,semantic),semanticSource:semantic?.source??'NONE',semanticVerdict:semantic?.verdict??null}
}
