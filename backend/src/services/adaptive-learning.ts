import {registeredLessonWideRubric,registeredRubric,boundedRubricCandidate,type SemanticStep,type UniversalVerdict} from './universal-semantic-answer'
import {qwenFirstApplies,evaluateQwenFirstAnswer,resolveQwenFirstDecision} from './qwen-first-validation'
import {semanticSchoolRolloutAllowed} from './semantic-school-rollout'
import {guidedPilotEligible} from './guided-classroom-access'
import {explicitSemanticRepeat} from './semantic-adaptive-retry'

export const adaptiveLearningEnabled=()=>process.env.TALKORA_ADAPTIVE_LEARNING_ENABLED==='YES'&&process.env.TALKORA_GUIDED_MEMORY_ENABLED==='YES'
const supportedKinds=new Set(['vocabulary','sentence','contextual'])
/** Only authored, single-concept, non-independent speaking. No names, personal
 * answers, assessments or unregistered curriculum; no historical backfill. */
export function adaptiveMemoryRubric(levelId:string,revision:string,step:SemanticStep){
 if(!['spoken-v2-g01-l01','spoken-v2-g01-l02'].includes(levelId))return undefined
 const baseline=registeredRubric(levelId,revision,step)
 if(baseline||!adaptiveLearningEnabled())return baseline
 if(!step.listenAfter||step.independent||step.targets.length!==1)return undefined
 const wide=registeredLessonWideRubric(levelId,revision,step)
 return wide&&supportedKinds.has(wide.kind)&&wide.target===step.targets[0]&&wide.matches.length?wide:undefined
}
type Row={stepId:string;reviews:number;dueAt:Date;expiresAt:Date}
type PlanItem<T extends Row>=T&{topic:string;skill:string}
export type ReviewStage='first-review'|'repeat-practice'|'spaced-practice'
export function reviewStage(reviews:number):ReviewStage{
 return reviews===0?'first-review':reviews<3?'repeat-practice':'spaced-practice'
}
/** Queue only due, unexpired recorded prompts. Oldest due first, then
 * fewer acknowledged reviews; first pass diversifies concepts without inventing
 * difficulty, ability, or weakness. Return no topic/answer to the browser. */
export function selectAdaptiveRevision<T extends Row>(rows:readonly PlanItem<T>[],now:Date,limit=5){
 const valid=rows.filter(row=>row.expiresAt>now&&Number.isSafeInteger(row.reviews)&&row.reviews>=0&&row.reviews<=5)
 const due=valid.filter(row=>row.dueAt<=now).sort((a,b)=>a.dueAt.getTime()-b.dueAt.getTime()||a.reviews-b.reviews||a.stepId.localeCompare(b.stepId))
 const selected:PlanItem<T>[]=[],seenTopics=new Set<string>(),seenSteps=new Set<string>()
 const cap=Math.max(0,Math.min(5,Math.floor(limit)))
 for(const row of due){
  if(selected.length>=cap)break
  if(seenTopics.has(row.topic)||seenSteps.has(row.stepId))continue
  selected.push(row);seenTopics.add(row.topic);seenSteps.add(row.stepId)
 }
 for(const row of due){
  if(selected.length>=cap)break
  if(seenSteps.has(row.stepId))continue
  selected.push(row);seenSteps.add(row.stepId)
 }
 const counts={firstReview:0,repeatPractice:0,spacedPractice:0}
 for(const row of valid){if(row.reviews===0)counts.firstReview++;else if(row.reviews<3)counts.repeatPractice++;else counts.spacedPractice++}
 const future=valid.filter(row=>row.dueAt>now&&row.dueAt<row.expiresAt).sort((a,b)=>a.dueAt.getTime()-b.dueAt.getTime())
 return {selected,dueCount:due.length,recordedItems:valid.length,counts,nextDueAt:future[0]?.dueAt??null,
  recommendation:due.length?'practice-now' as const:future.length?'return-later' as const:'continue-lesson' as const,mastery:'not-assessed' as const}
}
type Actor={id:string;schoolId?:string;role:string}
type Locale='en'|'hi'|'mr'
type ReviewResult={accepted:boolean;verdict:UniversalVerdict;source:'RULE'|'QWEN_SEMANTIC'|'NONE'}
/** Reuse the existing scoped semantic validator, with the SAME pilot/school
 * rollout rule. A model rejection never gets a second local approval.
 * Explicit repeat requests and non-candidates do not send free speech. */
export async function evaluateAdaptiveRevision(levelId:string,revision:string,step:SemanticStep,transcript:string|null,actor:Actor,signal:AbortSignal):Promise<ReviewResult>{
 const rubric=adaptiveMemoryRubric(levelId,revision,step)
 const candidate=rubric?boundedRubricCandidate(rubric,transcript):null
 const local=candidate?.local??'retry'
 if(!rubric||signal.aborted||explicitSemanticRepeat(transcript))return {accepted:false,verdict:'retry',source:'NONE'}
 const eligible=guidedPilotEligible(actor)||semanticSchoolRolloutAllowed(actor.schoolId,levelId,revision)
 if(adaptiveLearningEnabled()&&qwenFirstApplies(levelId,revision,step,eligible,!!transcript?.trim())){
  const semantic=await evaluateQwenFirstAnswer(levelId,revision,step,transcript,signal)
  const decision=resolveQwenFirstDecision(local==='match',semantic)
  // Shadow never turns model feedback into student-facing evidence.
  const authoritative=process.env.TALKORA_SEMANTIC_EVALUATION_MODE==='approve'
  return {accepted:!signal.aborted&&decision.accepted,verdict:authoritative?(semantic?.verdict??'uncertain'):local,source:authoritative?(semantic?.source??'NONE'):'RULE'}
 }
 return {accepted:local==='match',verdict:local,source:'RULE'}
}
const feedback:Record<'partial'|'uncertain'|'retry'|'repeat',Record<Locale,string>>={
 partial:{en:'Good start! Try the whole answer.',hi:'अच्छी शुरुआत! पूरा जवाब बोलने की कोशिश करो।',mr:'छान सुरुवात! पूर्ण उत्तर देण्याचा प्रयत्न कर.'},
 uncertain:{en:'Take your time. Say the answer slowly and clearly.',hi:'आराम से। जवाब धीरे और साफ़ बोलो।',mr:'निवांतपणे. उत्तर हळू आणि स्पष्ट बोल.'},
 retry:{en:'Good try! Look at the picture and listen again.',hi:'अच्छी कोशिश! चित्र देखो और फिर से सुनो।',mr:'छान प्रयत्न! चित्र बघ आणि पुन्हा ऐक.'},
 repeat:{en:'Of course. Listen to the question again.',hi:'ज़रूर। सवाल फिर से सुनो।',mr:'नक्की. प्रश्न पुन्हा ऐक.'},
}
export function adaptiveRevisionFeedback(result:ReviewResult,locale:Locale,repeat:boolean){
 if(result.accepted)return null
 const strategy=repeat?'repeat':result.verdict==='partial'?'partial':result.verdict==='uncertain'?'uncertain':'retry'
 return {strategy,message:feedback[strategy][locale]}
}
