import {greetingTurn,greetingsId} from '../curriculum/spoken-v2/greetings'
import {homeId} from '../curriculum/spoken-v2/my-home'
import {toysId} from '../curriculum/spoken-v2/toys-and-play'
import {spokenTeachingRegistry} from '../curriculum/spoken-v2/teaching-registry'
import {registeredRubric,registeredSemanticRows,type SemanticStep} from './universal-semantic-answer'
import {qwenFirstApplies,evaluateQwenFirstAnswer,resolveQwenFirstDecision} from './qwen-first-validation'

export const CLASS2_SEMANTIC_REVISION='v1'
function normalizedModel(value:string){
 return value.toLowerCase().replace(/[^a-z ]/g,' ').replace(/ +/g,' ').trim().replace('you re','you are')
}
/** Reconstruct reviewed practice scopes from an explicit server teaching unit.
 * Catalog/route membership is not enough. No client question, model, revision,
 * independent response or acoustic exercise can register itself. */
export function reviewedStaffSemanticStep(levelId:string,stepId:string):{revision:string;step:SemanticStep}|undefined{
 const unit=spokenTeachingRegistry.getUnit(levelId)
 if(!unit||unit.grade<1)return undefined
 const r=registeredSemanticRows.find(row=>row.lessonId===levelId&&row.revision===unit.publishedRevision&&row.stepId===stepId)
 if(!r||(!levelId.startsWith('spoken-v2-g02-')&&(!('audience' in r)||r.audience!=='staff')))return undefined
 const [id,part]=stepId.split('-t')
 const session=spokenTeachingRegistry.getSession(stepId)
 const greeting=levelId===greetingsId?greetingTurn(id,Number(part??0)):null
 const prompt=levelId===greetingsId?greeting:session?.unit.levelId===levelId?session.prompt:null
 if(!prompt||prompt.independent||!prompt.model)return undefined
 const model=normalizedModel(prompt.model)
 if(!r.matches.includes(model)||('reviewedModel' in r&&r.reviewedModel!==model))return undefined
 const target=levelId===greetingsId?model:session?.prompt.words[0]
 if(!target)return undefined
 const step={id:stepId,text:prompt.question,targets:[target],listenAfter:true,independent:false}
 return registeredRubric(levelId,unit.publishedRevision,step)?{revision:unit.publishedRevision,step}:undefined
}
export function reviewedStaffSemanticScopes(levelId:string){
 return registeredSemanticRows.filter(r=>r.lessonId===levelId&&!!reviewedStaffSemanticStep(levelId,r.stepId))
}
export function reviewedStaffSemanticFlag(levelId:string){
 return levelId.startsWith('spoken-v2-g02-')?'TALKORA_CLASS2_SEMANTIC_STAFF_ENABLED':'TALKORA_CURRICULUM_SEMANTIC_STAFF_ENABLED'
}
type ReviewedSemanticInput={levelId:string;stepId:string;heard:boolean;ruleAccepted:boolean;transcript:string|null;signal:AbortSignal}
async function reviewedSemanticDecision(input:ReviewedSemanticInput){
 if(process.env[reviewedStaffSemanticFlag(input.levelId)]!=='true')return null
 const scope=reviewedStaffSemanticStep(input.levelId,input.stepId)
 if(!scope||!qwenFirstApplies(input.levelId,scope.revision,scope.step,true,input.heard))return null
 const semantic=await evaluateQwenFirstAnswer(input.levelId,scope.revision,scope.step,input.transcript,input.signal)
 return {...resolveQwenFirstDecision(input.ruleAccepted,semantic),semanticSource:semantic?.source??'NONE',semanticVerdict:semantic?.verdict??null}
}
/** Staff rehearsal never grants student authorization or produces receipts. */
export async function reviewedStaffSemanticDecision(input:ReviewedSemanticInput&{staff:boolean}){
 return input.staff?reviewedSemanticDecision(input):null
}
/** The existing published student route must first verify school, enrolment,
 * PUBLISHED level, current cursor and signed prompt. Do not infer release from
 * the rubric, and do not apply this model to independent/assessment turns. */
export async function reviewedStudentSemanticDecision(input:ReviewedSemanticInput&{published:boolean}){
 if(!input.published||![greetingsId,homeId,toysId].includes(input.levelId))return null
 return reviewedSemanticDecision(input)
}
export function class2SemanticStep(levelId:string,stepId:string):SemanticStep|undefined{
 return levelId.startsWith('spoken-v2-g02-')?reviewedStaffSemanticStep(levelId,stepId)?.step:undefined
}
export const class2StaffSemanticDecision=reviewedStaffSemanticDecision
