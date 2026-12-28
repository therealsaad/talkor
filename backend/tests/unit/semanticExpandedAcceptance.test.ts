import registry from '../../src/curriculum/spoken-v2/semantic-rubrics.json'
import {class2SemanticStep,class2StaffSemanticDecision} from '../../src/services/class2-semantic-staff'
import {multilingualCases,runExpandedSemanticAcceptance} from '../../src/services/semantic-expanded-acceptance'
import {boundedRubricCandidate} from '../../src/services/universal-semantic-answer'
const keys=['TALKORA_GUIDED_QWEN_ENABLED','TALKORA_UNIVERSAL_SEMANTIC_ENABLED','TALKORA_SEMANTIC_EVALUATION_MODE','TALKORA_QWEN_FIRST_VALIDATION_ENABLED','TALKORA_SERVICE_KEY','TALKORA_SEMANTIC_MULTILINGUAL_ENABLED','TALKORA_CLASS2_SEMANTIC_STAFF_ENABLED'] as const
const previous=keys.map(k=>process.env[k])
beforeEach(()=>{
 Object.assign(process.env,{TALKORA_GUIDED_QWEN_ENABLED:'true',TALKORA_UNIVERSAL_SEMANTIC_ENABLED:'true',TALKORA_SEMANTIC_EVALUATION_MODE:'approve',TALKORA_QWEN_FIRST_VALIDATION_ENABLED:'true',TALKORA_SERVICE_KEY:'synthetic-bridge-key-00000000000000',TALKORA_SEMANTIC_MULTILINGUAL_ENABLED:'true',TALKORA_CLASS2_SEMANTIC_STAFF_ENABLED:'true'})
})
afterEach(()=>{
 jest.restoreAllMocks()
 keys.forEach((k,i)=>{const old=previous[i];if(old===undefined)delete process.env[k];else process.env[k]=old})
})
it('maps only bounded English sounds, never translates native answers or accepts private speech',()=>{
 for(const c of multilingualCases){
  const row=registry.find(r=>r.stepId===c.stepId)!
  const candidate=boundedRubricCandidate(row,c.phrase,true)
  if(c.source==='QWEN_SEMANTIC')expect(candidate?.local).toBe('match')
  else if(c.verdict==='partial')expect(candidate?.local).toBe('partial')
  else expect(candidate).toBeNull()
  expect(boundedRubricCandidate(row,c.phrase,false)).toBeNull()
 }
})
it('reconstructs every Class 2 registered scope; excludes pronunciation, open-ended turns and KG',()=>{
 const rows=registry.filter(r=>r.lessonId.startsWith('spoken-v2-g02-'))
 expect(rows).toHaveLength(30)
 for(const r of rows)expect(class2SemanticStep(r.lessonId,r.stepId)).toBeDefined()
 for(const id of ['spoken-v2-g02-l01-s10','spoken-v2-g02-l01-s14','spoken-v2-g02-l02-s12','spoken-v2-g02-l02-s16']){
  expect(class2SemanticStep(id.split('-s')[0],id)).toBeUndefined()
 }
})
it('Class 2 staff preview consults Qwen for canonical speech, with no model call on student route',async()=>{
 const r=registry.find(r=>r.stepId==='spoken-v2-g02-l02-s04')!
 const fetcher=jest.spyOn(global,'fetch').mockImplementation(async(_url,options)=>{
  const {phrase,...scope}=JSON.parse(String(options?.body))
  expect(phrase).toBe('this is my bed')
  return new Response(JSON.stringify({...scope,verdict:'retry'}),{status:200})
 })
 const input={levelId:r.lessonId,stepId:r.stepId,heard:true,ruleAccepted:true,transcript:'दिस इज माय बेड',signal:new AbortController().signal}
 expect(await class2StaffSemanticDecision({...input,staff:false})).toBeNull()
 expect(fetcher).not.toHaveBeenCalled()
 expect(await class2StaffSemanticDecision({...input,staff:true})).toMatchObject({accepted:false,semanticSource:'QWEN_SEMANTIC',semanticVerdict:'retry'})
 expect(fetcher).toHaveBeenCalledTimes(1)
})
it('expanded acceptance counts false accepts even when the baseline matches all positives',async()=>{
 const fetcher=jest.spyOn(global,'fetch').mockImplementation(async(url,options)=>{
  const {phrase,...scope}=JSON.parse(String(options?.body))
  const negative=String(url).endsWith('/semantic-negative-probe')
  return new Response(JSON.stringify({...scope,verdict:negative&&phrase!=='this is blue'?'retry':'match'}),{status:200})
 })
 const report=await runExpandedSemanticAcceptance()
 expect(report.baseline.passed).toBe(true)
 expect(report.multilingualChecks.every(c=>c.passed)).toBe(true)
 expect(report.modelFalseAccepts).toBe(1)
 expect(report.modelNegativeResponses).toBe(6)
 expect(report.passed).toBe(false)
 expect(report.studentReleaseCertified).toBe(false)
 expect(fetcher.mock.calls.filter(([url])=>String(url).endsWith('/semantic-negative-probe'))).toHaveLength(6)
})
