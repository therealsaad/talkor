import registry from '../curriculum/spoken-v2/semantic-rubrics.json'
import {evaluateUniversalAnswer,type UniversalVerdict} from './universal-semantic-answer'
import {performance} from 'node:perf_hooks'

type Rubric=typeof registry[number]
type Check={name:string;rubric:Rubric;phrase:string;verdict:UniversalVerdict;source:'RULE'|'QWEN_SEMANTIC'}
const find=(id:string)=>{const r=registry.find(x=>x.stepId===id);if(!r)throw Error('Missing synthetic rubric');return r}
export function semanticAcceptanceCases(all=false):Check[]{
 const bag=find('spoken-v2-g01-l01-s07-t05'),red=find('spoken-v2-g01-l02-s04-t03'),word=find('spoken-v2-g01-l02-s01-t03')
 const cases:Check[]=[
  {name:'synonym',rubric:bag,phrase:'a backpack',verdict:'match',source:'QWEN_SEMANTIC'},
  {name:'contextual',rubric:bag,phrase:'we keep our books in a backpack',verdict:'match',source:'QWEN_SEMANTIC'},
  {name:'sentence',rubric:red,phrase:'this is red',verdict:'match',source:'QWEN_SEMANTIC'},
  {name:'sentence-variant',rubric:red,phrase:'this looks red',verdict:'match',source:'QWEN_SEMANTIC'},
  {name:'colour-word',rubric:word,phrase:'red',verdict:'match',source:'QWEN_SEMANTIC'},
  {name:'partial-sentence',rubric:red,phrase:'red',verdict:'partial',source:'RULE'},
  {name:'invalid-grammar',rubric:red,phrase:'it red',verdict:'partial',source:'RULE'},
  {name:'wrong-colour',rubric:red,phrase:'this is blue',verdict:'retry',source:'RULE'},
  {name:'negative',rubric:red,phrase:'not red',verdict:'retry',source:'RULE'},
  {name:'synthetic-private',rubric:red,phrase:'my name is red',verdict:'retry',source:'RULE'},
 ]
 if(all)for(const r of registry){
  const phrase=r.lessonId.startsWith('spoken-v2-g02-')?r.matches[0]:r.kind==='sentence'?'this is '+r.target:r.target
  if(!r.matches.includes(phrase))throw Error('Missing deterministic synthetic fixture')
  cases.push({name:'rubric-coverage',rubric:r,phrase,verdict:'match',source:'QWEN_SEMANTIC'})
 }
 return cases
}
export async function runSemanticAcceptance(all=false,evaluate:typeof evaluateUniversalAnswer=evaluateUniversalAnswer){
 const checks=[]
 for(const c of semanticAcceptanceCases(all)){
  const r=c.rubric,start=performance.now()
  const result=await evaluate(r.lessonId,r.revision,{id:r.stepId,text:r.question,targets:[r.target],listenAfter:true,independent:false},c.phrase,AbortSignal.timeout(6500)).catch(()=>null)
  checks.push({name:c.name,stepId:r.stepId,expected:c.verdict,expectedSource:c.source,actual:result?.verdict??'unavailable',source:result?.source??'NONE',elapsedMs:Math.round(performance.now()-start),passed:result?.verdict===c.verdict&&result?.source===c.source})
 }
 const model=checks.filter(c=>c.expectedSource==='QWEN_SEMANTIC')
 const live=model.filter(c=>c.source==='QWEN_SEMANTIC')
 const latency=live.map(c=>c.elapsedMs).sort((a,b)=>a-b)
 return {checks,passed:checks.every(c=>c.passed),liveModelChecks:model.length,liveModelPassed:model.filter(c=>c.passed).length,
  diagnostics:{modelResponses:live.length,modelDisagreements:live.filter(c=>!c.passed).length,
   ruleFallbacks:model.filter(c=>c.source==='RULE').length,unavailable:model.filter(c=>c.source==='NONE').length,
   modelP95Ms:latency.length?latency[Math.ceil(latency.length*0.95)-1]:null,
   // The existing positive Qwen fixtures do not establish model false-accept
   // accuracy. Negative/private fixtures must remain local until reviewed.
   modelNegativeCases:model.filter(c=>c.expected!=='match').length},
  studentReleaseCertified:false}
}

