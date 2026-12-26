import registry from '../../src/curriculum/spoken-v2/semantic-rubrics.json'
import {qwenFirstApplies,evaluateQwenFirstAnswer,resolveQwenFirstDecision} from '../../src/services/qwen-first-validation'
import {evaluateUniversalAnswer} from '../../src/services/universal-semantic-answer'
import {SemanticCircuitBreaker} from '../../src/services/semantic-circuit-breaker'

const row=registry.find(r=>r.stepId==='spoken-v2-g01-l02-s04-t03')!
const step={id:row.stepId,text:row.question,targets:[row.target],listenAfter:true,independent:false}
const keys=['TALKORA_GUIDED_QWEN_ENABLED','TALKORA_UNIVERSAL_SEMANTIC_ENABLED','TALKORA_SEMANTIC_EVALUATION_MODE','TALKORA_QWEN_FIRST_VALIDATION_ENABLED','TALKORA_SERVICE_KEY'] as const
const previous=keys.map(k=>process.env[k])
const signal=()=>new AbortController().signal
beforeEach(()=>{
 Object.assign(process.env,{TALKORA_GUIDED_QWEN_ENABLED:'true',TALKORA_UNIVERSAL_SEMANTIC_ENABLED:'true',TALKORA_SEMANTIC_EVALUATION_MODE:'approve',TALKORA_QWEN_FIRST_VALIDATION_ENABLED:'true',TALKORA_SERVICE_KEY:'synthetic-bridge-key-00000000000000'})
})
afterEach(()=>{
 jest.restoreAllMocks()
 keys.forEach((k,i)=>{const old=previous[i];if(old===undefined)delete process.env[k];else process.env[k]=old})
})

it('opts in only authorized, exact registered speaking steps, not KG, recall, silence or unregistered units',()=>{
 expect(qwenFirstApplies(row.lessonId,row.revision,step,true,true)).toBe(true)
 for(const r of registry){
  const s={id:r.stepId,text:r.question,targets:[r.target],listenAfter:true,independent:false}
  expect(qwenFirstApplies(r.lessonId,r.revision,s,true,true)).toBe(true)
 }
 expect(qwenFirstApplies(row.lessonId,row.revision,step,false,true)).toBe(false)
 expect(qwenFirstApplies(row.lessonId,row.revision,step,true,false)).toBe(false)
 expect(qwenFirstApplies(row.lessonId,row.revision,{...step,independent:true},true,true)).toBe(false)
 expect(qwenFirstApplies(row.lessonId,'wrong',step,true,true)).toBe(false)
 expect(qwenFirstApplies('spoken-v2-g00-l01',row.revision,step,true,true)).toBe(false)
 process.env.TALKORA_QWEN_FIRST_VALIDATION_ENABLED='false'
 expect(qwenFirstApplies(row.lessonId,row.revision,step,true,true)).toBe(false)
})

it('actually calls Qwen on exact matches; no rule override of model retry, partial or uncertain',async()=>{
 const fetcher=jest.spyOn(global,'fetch')
 for(const r of registry){
  const s={id:r.stepId,text:r.question,targets:[r.target],listenAfter:true,independent:false}
  for(const verdict of ['match','retry','partial','uncertain'] as const){
   fetcher.mockImplementationOnce(async(_url,options)=>{
    const {phrase,...scope}=JSON.parse(String(options?.body))
    expect(phrase).toBe(r.matches[0])
    return new Response(JSON.stringify({...scope,verdict}),{status:200})
   })
   const decision=await evaluateQwenFirstAnswer(r.lessonId,r.revision,s,r.matches[0],signal())
   expect(decision).toEqual({verdict,source:'QWEN_SEMANTIC'})
   expect(resolveQwenFirstDecision(true,decision,'approve')).toEqual({
    accepted:verdict==='match',evaluationSource:verdict==='match'?'QWEN_SEMANTIC':'RETRY',disagreement:verdict!=='match',
   })
   expect(resolveQwenFirstDecision(true,decision,'shadow').accepted).toBe(true)
  }
 }
 expect(fetcher).toHaveBeenCalledTimes(registry.length*4)
 expect(resolveQwenFirstDecision(false,{verdict:'match',source:'QWEN_SEMANTIC'},'approve').accepted).toBe(true)
 expect(resolveQwenFirstDecision(false,{verdict:'match',source:'QWEN_SEMANTIC'},'shadow').accepted).toBe(false)
})

it('fallback is restricted to reviewed matches on transient failure; invalid contract, auth and cancellation cannot advance',async()=>{
 const breaker=new SemanticCircuitBreaker()
 const fetcher=jest.spyOn(global,'fetch')
 const run=(phrase='this is red',s=signal())=>evaluateUniversalAnswer(row.lessonId,row.revision,step,phrase,s,breaker)
 for(const status of [401,403,404,422,503]){
  fetcher.mockResolvedValueOnce(new Response('',{status}))
  expect(resolveQwenFirstDecision(true,await run(),'approve').accepted).toBe(false)
 }
 fetcher.mockResolvedValueOnce(new Response('{}',{status:200}))
 expect(resolveQwenFirstDecision(true,await run(),'approve').accepted).toBe(false)
 fetcher.mockResolvedValueOnce(new Response('',{status:502}))
 expect(resolveQwenFirstDecision(true,await run(),'approve')).toMatchObject({accepted:true,evaluationSource:'RULE'})
 fetcher.mockRejectedValueOnce(Error('offline'))
 expect(resolveQwenFirstDecision(true,await run('this looks red'),'approve').accepted).toBe(false)
 const before=fetcher.mock.calls.length
 for(const phrase of ['red','my name is red','this is blue']){
  expect(resolveQwenFirstDecision(true,await run(phrase),'approve').accepted).toBe(false)
 }
 expect(fetcher).toHaveBeenCalledTimes(before)
 const abort=new AbortController();abort.abort()
 expect(await run('this is red',abort.signal)).toBeNull()
 expect(fetcher).toHaveBeenCalledTimes(before)
})

it('opens after three transient failures and permits one recovery probe after cooldown',()=>{
 let now=1000
 const breaker=new SemanticCircuitBreaker(()=>now,3,15000)
 for(let i=0;i<3;i++)breaker.acquire()!('transient')
 expect(breaker.acquire()).toBeNull()
 now+=15000
 const probe=breaker.acquire()!
 expect(probe).not.toBeNull()
 expect(breaker.acquire()).toBeNull()
 probe('transient')
 expect(breaker.acquire()).toBeNull()
 now+=15000
 breaker.acquire()!('healthy')
 expect(breaker.acquire()).not.toBeNull()
})

it('skips transport during an outage and restores Qwen authority on a successful recovery probe',async()=>{
 let now=1000
 const breaker=new SemanticCircuitBreaker(()=>now)
 const fetcher=jest.spyOn(global,'fetch').mockRejectedValue(Error('offline'))
 const run=()=>evaluateUniversalAnswer(row.lessonId,row.revision,step,'this is red',signal(),breaker)
 for(let i=0;i<4;i++)expect(await run()).toEqual({verdict:'match',source:'RULE'})
 expect(fetcher).toHaveBeenCalledTimes(3)
 now+=15000
 fetcher.mockImplementationOnce(async(_url,options)=>{
  const {phrase,...scope}=JSON.parse(String(options?.body))
  return new Response(JSON.stringify({...scope,verdict:'retry'}),{status:200})
 })
 const decision=await run()
 expect(decision).toEqual({verdict:'retry',source:'QWEN_SEMANTIC'})
 expect(resolveQwenFirstDecision(true,decision,'approve').accepted).toBe(false)
 expect(fetcher).toHaveBeenCalledTimes(4)
})

it('reports model latency and discrepancies without treating fallback as model acceptance',async()=>{
 const {runSemanticAcceptance,semanticAcceptanceCases}=await import('../../src/services/semantic-live-check')
 const cases=semanticAcceptanceCases(true)
 const report=await runSemanticAcceptance(true,async(_lesson,_rev,s,phrase)=>{
  const c=cases.find(x=>x.rubric.stepId===s.id&&x.phrase===phrase)!
  if(c.name==='synonym')return {verdict:'match',source:'RULE'}
  if(c.name==='contextual')return {verdict:'retry',source:'QWEN_SEMANTIC'}
  return {verdict:c.verdict,source:c.source}
 })
 expect(report.passed).toBe(false)
 expect(report.diagnostics).toMatchObject({modelResponses:cases.filter(c=>c.source==='QWEN_SEMANTIC').length-1,modelDisagreements:1,ruleFallbacks:1,unavailable:0,modelNegativeCases:0})
 expect(report.diagnostics.modelP95Ms).not.toBeNull()
 expect(report.studentReleaseCertified).toBe(false)
})
