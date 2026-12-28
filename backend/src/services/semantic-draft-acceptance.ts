import {draftPracticeRows as reviewed,draftSemanticStep} from '../curriculum/spoken-v2/universal-draft-practice'
import {brainOrigin} from '../config/voice-service-origins'
import {env} from '../config/env'
import {evaluateUniversalAnswer,parseUniversalDecision,UNIVERSAL_SEMANTIC_VERSION,type UniversalVerdict} from './universal-semantic-answer'

/** Synthetic fixtures only. Fallback never counts as live inference. */
export async function runDraftSemanticAcceptance(evaluate= evaluateUniversalAnswer, request=fetch){
 const checks:{stepId:string;case:string;expected:UniversalVerdict;actual:string;source:string;passed:boolean}[]=[]
 for(const r of reviewed){
  const scope={revision:r.revision,step:draftSemanticStep(r)}
  const cases=[
   ...r.matches.map(phrase=>({phrase,expected:'match' as const,source:'QWEN_SEMANTIC',name:'model'})),
   ...r.candidates.map(phrase=>({phrase,expected:'match' as const,source:'QWEN_SEMANTIC',name:'equivalent'})),
   ...r.partials.map(phrase=>({phrase,expected:'partial' as const,source:'RULE',name:'partial'})),
   {phrase:r.negativeProbe,expected:'retry' as const,source:'RULE',name:'wrong-object'},
  ]
  for(const c of cases){
   const result=scope?await evaluate(r.lessonId,scope.revision,scope.step,c.phrase,AbortSignal.timeout(6500),undefined,true).catch(()=>null):null
   checks.push({stepId:r.stepId,case:c.name,expected:c.expected,actual:result?.verdict??'unavailable',source:result?.source??'NONE',passed:result?.verdict===c.expected&&result?.source===c.source})
  }
  const contract={version:UNIVERSAL_SEMANTIC_VERSION,lessonId:r.lessonId,revision:r.revision,stepId:r.stepId}
  let verdict:UniversalVerdict|null=null
  try{
   const key=process.env.TALKORA_SERVICE_KEY||env.talkoraServiceKey
   if(scope&&key.length>=32){
    const res=await request(brainOrigin()+'/v2/brain/semantic-negative-probe',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json','X-Talkora-Service-Key':key},body:JSON.stringify({...contract,phrase:r.negativeProbe}),signal:AbortSignal.timeout(6500)})
    if(res.ok)verdict=parseUniversalDecision(await res.json(),contract)
   }
  }catch{/* Never count a rule refusal as a model negative probe. */}
  checks.push({stepId:r.stepId,case:'model-negative',expected:'retry',actual:verdict??'unavailable',source:verdict?'QWEN_SEMANTIC':'NONE',passed:verdict==='retry'})
 }
 const levels=[...new Set(reviewed.map(r=>r.address))].map(address=>{const cases=checks.filter(c=>c.stepId.startsWith('spoken-v2-'+address+'-'));return {address,checks:cases.length,passed:cases.length>0&&cases.every(c=>c.passed)}})
 return {checks,levels,liveModelPassed:checks.filter(c=>c.source==='QWEN_SEMANTIC'&&c.passed).length,passed:levels.length===95&&levels.every(r=>r.passed),studentReleaseCertified:false as const}
}
