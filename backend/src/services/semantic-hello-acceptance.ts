import rows from '../curriculum/spoken-v2/semantic-hello-lesson-wide.json'
import {GUIDED_LEVEL,GUIDED_REVISION,guidedSteps} from '../curriculum/spoken-v2/guided-classroom'
import {brainOrigin} from '../config/voice-service-origins'
import {env} from '../config/env'
import {evaluateUniversalAnswer,registeredLessonWideRubric,registeredRubric,parseUniversalDecision,UNIVERSAL_SEMANTIC_VERSION,type UniversalVerdict} from './universal-semantic-answer'

/** Test the same scoped evaluator used by the lesson; never count fallback as inference. */
export async function runHelloLessonWideAcceptance(){
 const checks=[]
 for(const r of rows){
  const step=guidedSteps.find(s=>s.id===r.stepId)
  if(!step||!registeredLessonWideRubric(r.lessonId,r.revision,step))throw Error('Invalid lesson-wide scope')
  const phrase=r.matches.includes(r.targets[0])?r.targets[0]:r.matches[0]
  const positive=await evaluateUniversalAnswer(r.lessonId,r.revision,step,phrase,AbortSignal.timeout(6500))
  const localNegative=await evaluateUniversalAnswer(r.lessonId,r.revision,step,r.negativeProbe,AbortSignal.timeout(6500))
  const scope={version:UNIVERSAL_SEMANTIC_VERSION,lessonId:r.lessonId,revision:r.revision,stepId:r.stepId}
  let negative:UniversalVerdict|null=null
  try{
   const response=await fetch(brainOrigin()+'/v2/brain/semantic-negative-probe',{method:'POST',redirect:'error',
    headers:{'Content-Type':'application/json','X-Talkora-Service-Key':process.env.TALKORA_SERVICE_KEY||env.talkoraServiceKey},
    body:JSON.stringify({...scope,phrase:r.negativeProbe}),signal:AbortSignal.timeout(6500)})
   if(response.ok)negative=parseUniversalDecision(await response.json(),scope)
  }catch{/* unavailable, never substitute local results */}
  checks.push({stepId:r.stepId,independent:r.independent,positive:positive?.verdict??'unavailable',source:positive?.source??'NONE',
   localNegative:localNegative?.verdict??'unavailable',modelNegative:negative??'unavailable',
   passed:positive?.verdict==='match'&&positive.source==='QWEN_SEMANTIC'&&localNegative?.verdict==='retry'&&localNegative.source==='RULE'&&negative==='retry'})
 }
 const speaking=guidedSteps.filter(s=>s.listenAfter)
 const existing=speaking.filter(s=>registeredRubric(GUIDED_LEVEL,GUIDED_REVISION,s)).length
 const localOnly=speaking.filter(s=>!registeredRubric(GUIDED_LEVEL,GUIDED_REVISION,s)&&!registeredLessonWideRubric(GUIDED_LEVEL,GUIDED_REVISION,s)).map(s=>s.id)
 return {speakingTasks:speaking.length,existingModelScopes:existing,lessonWideModelScopes:rows.length,localOnly,
  modelChecks:checks.length*2,modelResponses:checks.filter(c=>c.source==='QWEN_SEMANTIC').length+checks.filter(c=>c.modelNegative!=='unavailable').length,
  falseApprovals:checks.filter(c=>c.modelNegative==='match').length,checks,passed:checks.every(c=>c.passed),studentReleaseCertified:false}
}
