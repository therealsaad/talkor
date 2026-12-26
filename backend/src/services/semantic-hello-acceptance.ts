import coloursRows from '../curriculum/spoken-v2/semantic-colours-lesson-wide.json'
import {COLOURS_LEVEL,coloursDraft} from '../curriculum/spoken-v2/colours-authoring'
import {coloursSteps} from './colours-guided-progress'
import {performance} from 'node:perf_hooks'
import rows from '../curriculum/spoken-v2/semantic-hello-lesson-wide.json'
import {GUIDED_LEVEL,GUIDED_REVISION,guidedSteps} from '../curriculum/spoken-v2/guided-classroom'
import {brainOrigin} from '../config/voice-service-origins'
import {env} from '../config/env'
import {evaluateUniversalAnswer,registeredLessonWideRubric,registeredRubric,parseUniversalDecision,UNIVERSAL_SEMANTIC_VERSION,type UniversalVerdict,type LessonWideRubric,type SemanticStep} from './universal-semantic-answer'

/** Test the same scoped evaluator used by the lesson; never count fallback as inference. */
export async function runLessonWideAcceptance(lessonId:string,revision:string,steps:readonly SemanticStep[],rows:readonly LessonWideRubric[]){
 const checks=[]
 for(const r of rows){
  const step=steps.find(s=>s.id===r.stepId)
  if(!step||!registeredLessonWideRubric(r.lessonId,r.revision,step))throw Error('Invalid lesson-wide scope')
  const phrase=r.matches.includes(r.targets[0])?r.targets[0]:r.matches[0]
  const positiveStart=performance.now()
  const positive=await evaluateUniversalAnswer(r.lessonId,r.revision,step,phrase,AbortSignal.timeout(6500))
  const positiveMs=Math.round(performance.now()-positiveStart)
  const localNegative=await evaluateUniversalAnswer(r.lessonId,r.revision,step,r.negativeProbe,AbortSignal.timeout(6500))
  const scope={version:UNIVERSAL_SEMANTIC_VERSION,lessonId:r.lessonId,revision:r.revision,stepId:r.stepId}
  const negativeStart=performance.now()
  let negative:UniversalVerdict|null=null
  try{
   const response=await fetch(brainOrigin()+'/v2/brain/semantic-negative-probe',{method:'POST',redirect:'error',
    headers:{'Content-Type':'application/json','X-Talkora-Service-Key':process.env.TALKORA_SERVICE_KEY||env.talkoraServiceKey},
    body:JSON.stringify({...scope,phrase:r.negativeProbe}),signal:AbortSignal.timeout(6500)})
   if(response.ok)negative=parseUniversalDecision(await response.json(),scope)
  }catch{/* unavailable, never substitute local results */}
  const negativeMs=Math.round(performance.now()-negativeStart)
  checks.push({positiveMs,negativeMs,stepId:r.stepId,independent:r.independent,positive:positive?.verdict??'unavailable',source:positive?.source??'NONE',
   localNegative:localNegative?.verdict??'unavailable',modelNegative:negative??'unavailable',
   passed:positive?.verdict==='match'&&positive.source==='QWEN_SEMANTIC'&&localNegative?.verdict==='retry'&&localNegative.source==='RULE'&&negative==='retry'})
 }
 const speaking=steps.filter(s=>s.listenAfter)
 const existing=speaking.filter(s=>registeredRubric(lessonId,revision,s)).length
 const localOnly=speaking.filter(s=>!registeredRubric(lessonId,revision,s)&&!registeredLessonWideRubric(lessonId,revision,s)).map(s=>s.id)
 const latency=checks.flatMap(c=>[...(c.source==='QWEN_SEMANTIC'?[c.positiveMs]:[]),...(c.modelNegative!=='unavailable'?[c.negativeMs]:[])]).sort((a,b)=>a-b)
 return {modelP95Ms:latency.length?latency[Math.ceil(latency.length*.95)-1]:null,speakingTasks:speaking.length,existingModelScopes:existing,lessonWideModelScopes:rows.length,localOnly,
  modelChecks:checks.length*2,modelResponses:checks.filter(c=>c.source==='QWEN_SEMANTIC').length+checks.filter(c=>c.modelNegative!=='unavailable').length,
  falseApprovals:checks.filter(c=>c.modelNegative==='match').length,checks,passed:checks.every(c=>c.passed),studentReleaseCertified:false}
}


export function runHelloLessonWideAcceptance(){return runLessonWideAcceptance(GUIDED_LEVEL,GUIDED_REVISION,guidedSteps,rows)}
export function runColoursLessonWideAcceptance(){return runLessonWideAcceptance(COLOURS_LEVEL,coloursDraft.revision,coloursSteps,coloursRows)}

/** Additional synthetic 8.16 cases: the original 334 checks remain intact. */
export async function runComposedPictureAcceptance(){
 const cases=[
  {stepId:'spoken-v2-g01-l01-s13-t05',phrase:'this is my friend'},
  {stepId:'spoken-v2-g01-l01-s13-t05',phrase:'i think that is our friend'},
  {stepId:'spoken-v2-g01-l01-s13-t05',phrase:'दिस इज माय फ्रेंड'},
  {stepId:'spoken-v2-g01-l01-s13-t04',phrase:'this is our teacher'},
  {stepId:'spoken-v2-g01-l01-s13-t07',phrase:'i can see my book'},
  {stepId:'spoken-v2-g01-l01-s13-t08',phrase:'here is my backpack'},
 ]
 const checks=[]
 for(const c of cases){
  const step=guidedSteps.find(s=>s.id===c.stepId)
  if(!step)throw Error('Missing composed picture scope')
  const result=await evaluateUniversalAnswer(GUIDED_LEVEL,GUIDED_REVISION,step,c.phrase,AbortSignal.timeout(6500))
  checks.push({stepId:c.stepId,source:result?.source??'NONE',verdict:result?.verdict??'unavailable',
   passed:result?.source==='QWEN_SEMANTIC'&&result.verdict==='match'})
 }
 return {checks,passed:checks.every(c=>c.passed),studentReleaseCertified:false}
}

/** New scoped candidate cases are separate from the original 340 checks.
 * Positive cases require real Qwen; negatives must never cross the normal bridge. */
export async function runComposedClassroomAcceptance(){
 const cases=[
  {name:'baseline-picture',stepId:'spoken-v2-g01-l01-s07-t02',phrase:'here is my textbook',expected:'match',source:'QWEN_SEMANTIC'},
  {name:'baseline-context',stepId:'spoken-v2-g01-l01-s07-t05',phrase:'we put our books in our school bag',expected:'match',source:'QWEN_SEMANTIC'},
  {name:'teacher-context',stepId:'spoken-v2-g01-l01-s03-t07',phrase:'our teacher teaches us english',expected:'match',source:'QWEN_SEMANTIC'},
  {name:'colour-sentence',stepId:'spoken-v2-g01-l02-s04-t03',phrase:'this card is red',expected:'match',source:'QWEN_SEMANTIC'},
  {name:'colour-recall-sentence',stepId:'spoken-v2-g01-l02-s12-t03',phrase:'i guess that looks pink',expected:'match',source:'QWEN_SEMANTIC'},
  {name:'colour-card',stepId:'spoken-v2-g01-l02-s13-t03',phrase:'that card is blue',expected:'match',source:'QWEN_SEMANTIC'},
  {name:'tentative-stt',stepId:'spoken-v2-g01-l01-s07-t05',phrase:'a backpack?',expected:'match',source:'QWEN_SEMANTIC'},
  {name:'tentative-multilingual-stt',stepId:'spoken-v2-g01-l02-s13-t03',phrase:'ब्लू?',expected:'match',source:'QWEN_SEMANTIC'},
  {name:'wrong-picture',stepId:'spoken-v2-g01-l01-s07-t02',phrase:'here is my bag',expected:'retry',source:'RULE'},
  {name:'private-expression',stepId:'spoken-v2-g01-l01-s07-t05',phrase:'we put our books in our school bag alice',expected:'retry',source:'RULE'},
  {name:'negated-colour',stepId:'spoken-v2-g01-l02-s04-t03',phrase:'this card is not red',expected:'retry',source:'RULE'},
  {name:'contradictory-colour',stepId:'spoken-v2-g01-l02-s13-t03',phrase:'that card is blue and red',expected:'retry',source:'RULE'},
  {name:'picture-boy',stepId:'spoken-v2-g01-l01-s13-t05',phrase:'boy',expected:'match',source:'QWEN_SEMANTIC'},
  {name:'picture-girl',stepId:'spoken-v2-g01-l01-s13-t05',phrase:'girl',expected:'match',source:'QWEN_SEMANTIC'},
  {name:'picture-students',stepId:'spoken-v2-g01-l01-s13-t05',phrase:'students',expected:'match',source:'QWEN_SEMANTIC'},
  {name:'picture-pair',stepId:'spoken-v2-g01-l01-s13-t05',phrase:'a boy and a girl',expected:'match',source:'QWEN_SEMANTIC'},
  {name:'picture-friends',stepId:'spoken-v2-g01-l01-s13-t05',phrase:'they are friends',expected:'match',source:'QWEN_SEMANTIC'},
  {name:'picture-composed-group',stepId:'spoken-v2-g01-l01-s13-t05',phrase:'i can see two school students',expected:'match',source:'QWEN_SEMANTIC'},
  {name:'picture-code-mix',stepId:'spoken-v2-g01-l01-s13-t05',phrase:'स्टूडेंट्स',expected:'match',source:'QWEN_SEMANTIC'},
  {name:'picture-unrelated',stepId:'spoken-v2-g01-l01-s13-t05',phrase:'teacher',expected:'retry',source:'RULE'},
  {name:'picture-negation',stepId:'spoken-v2-g01-l01-s13-t05',phrase:'not a boy',expected:'retry',source:'RULE'},
  {name:'picture-wrong-group',stepId:'spoken-v2-g01-l01-s13-t05',phrase:'two boys',expected:'retry',source:'RULE'},
  {name:'picture-private',stepId:'spoken-v2-g01-l01-s13-t05',phrase:'girl alice',expected:'retry',source:'RULE'},
  {name:'repeat-scope',stepId:'spoken-v2-g01-l02-s01-t03',phrase:'this card is red',expected:'retry',source:'RULE'},
 ] as const
 const checks=[]
 for(const c of cases){
  const hello=c.stepId.startsWith(GUIDED_LEVEL+'-'),step=hello?guidedSteps.find(s=>s.id===c.stepId):coloursSteps.find(s=>s.id===c.stepId)
  if(!step)throw Error('Missing composed classroom scope')
  const start=performance.now()
  const result=await evaluateUniversalAnswer(hello?GUIDED_LEVEL:COLOURS_LEVEL,hello?GUIDED_REVISION:coloursDraft.revision,step,c.phrase,AbortSignal.timeout(6500))
  checks.push({name:c.name,stepId:c.stepId,expected:c.expected,expectedSource:c.source,actual:result?.verdict??'unavailable',
   source:result?.source??'NONE',elapsedMs:Math.round(performance.now()-start),passed:result?.verdict===c.expected&&result.source===c.source})
 }
 return {checks,passed:checks.every(c=>c.passed),studentReleaseCertified:false}
}
