import registry from '../curriculum/spoken-v2/semantic-rubrics.json'
import negatives from '../curriculum/spoken-v2/semantic-negative-probes.json'
import {brainOrigin} from '../config/voice-service-origins'
import {env} from '../config/env'
import {evaluateUniversalAnswer,parseUniversalDecision,UNIVERSAL_SEMANTIC_VERSION,type UniversalVerdict} from './universal-semantic-answer'
import {performance} from 'node:perf_hooks'
import {runSemanticAcceptance} from './semantic-live-check'
type Case={stepId:string;phrase:string;verdict:UniversalVerdict;source:'RULE'|'QWEN_SEMANTIC'}
export const multilingualCases:readonly Case[]=[
 {stepId:'spoken-v2-g01-l01-s07-t05',phrase:'अ बैकपैक',verdict:'match',source:'QWEN_SEMANTIC'},
 {stepId:'spoken-v2-g01-l02-s01-t03',phrase:'रेड',verdict:'match',source:'QWEN_SEMANTIC'},
 {stepId:'spoken-v2-g01-l02-s04-t03',phrase:'दिस इज रेड',verdict:'match',source:'QWEN_SEMANTIC'},
 {stepId:'spoken-v2-g01-l02-s04-t03',phrase:'this is रेड',verdict:'match',source:'QWEN_SEMANTIC'},
 {stepId:'spoken-v2-g02-l01-s01',phrase:'गुड मॉर्निंग टीचर',verdict:'match',source:'QWEN_SEMANTIC'},
 {stepId:'spoken-v2-g02-l02-s04',phrase:'दिस इज माय बेड',verdict:'match',source:'QWEN_SEMANTIC'},
 {stepId:'spoken-v2-g01-l02-s04-t03',phrase:'लाल',verdict:'retry',source:'RULE'},
 {stepId:'spoken-v2-g01-l02-s04-t03',phrase:'रेड है',verdict:'retry',source:'RULE'},
 {stepId:'spoken-v2-g01-l02-s04-t03',phrase:'रेड नाही',verdict:'retry',source:'RULE'},
 {stepId:'spoken-v2-g01-l02-s04-t03',phrase:'रेड',verdict:'partial',source:'RULE'},
 {stepId:'spoken-v2-g01-l02-s04-t03',phrase:'मेरा नाम रेड',verdict:'retry',source:'RULE'},
 {stepId:'spoken-v2-g01-l02-s04-t03',phrase:'दिस इज ब्लू',verdict:'retry',source:'RULE'},
]
function rubric(id:string){
 const r=registry.find(row=>row.stepId===id)
 if(!r)throw Error('Missing synthetic expanded rubric')
 return r
}
export async function runExpandedSemanticAcceptance(){
 const baseline=await runSemanticAcceptance(true)
 const checks=[]
 for(const c of multilingualCases){
  const r=rubric(c.stepId),start=performance.now()
  const result=await evaluateUniversalAnswer(r.lessonId,r.revision,{id:r.stepId,text:r.question,targets:[r.target],listenAfter:true,independent:false},c.phrase,AbortSignal.timeout(6500)).catch(()=>null)
  checks.push({stepId:c.stepId,expected:c.verdict,expectedSource:c.source,actual:result?.verdict??'unavailable',source:result?.source??'NONE',elapsedMs:Math.round(performance.now()-start),passed:result?.verdict===c.verdict&&result?.source===c.source})
 }
 const negativeChecks=[]
 for(const c of negatives){
  const r=rubric(c.stepId)
  const scope={version:UNIVERSAL_SEMANTIC_VERSION,lessonId:r.lessonId,revision:r.revision,stepId:r.stepId}
  let verdict:UniversalVerdict|null=null
  const start=performance.now()
  try{
   const res=await fetch(brainOrigin()+'/v2/brain/semantic-negative-probe',{method:'POST',redirect:'error',
    headers:{'Content-Type':'application/json','X-Talkora-Service-Key':process.env.TALKORA_SERVICE_KEY||env.talkoraServiceKey},
    body:JSON.stringify({...scope,phrase:c.phrase}),signal:AbortSignal.timeout(6500)})
   if(res.ok)verdict=parseUniversalDecision(await res.json(),scope)
  }catch{/* never substitute rule output for a live negative probe */}
  negativeChecks.push({stepId:c.stepId,expected:'retry',actual:verdict??'unavailable',elapsedMs:Math.round(performance.now()-start),passed:verdict==='retry'})
 }
 return {baseline,multilingualChecks:checks,negativeChecks,passed:baseline.passed&&checks.every(c=>c.passed)&&negativeChecks.every(c=>c.passed),
  modelFalseAccepts:negativeChecks.filter(c=>c.actual==='match').length,modelNegativeResponses:negativeChecks.filter(c=>c.actual!=='unavailable').length,
  studentReleaseCertified:false}
}
