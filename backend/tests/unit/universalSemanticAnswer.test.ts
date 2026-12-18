import registry from '../../src/curriculum/spoken-v2/semantic-rubrics.json'
import {GUIDED_LEVEL,GUIDED_REVISION,guidedSteps} from '../../src/curriculum/spoken-v2/guided-classroom'
import {COLOURS_LEVEL,coloursDraft} from '../../src/curriculum/spoken-v2/colours-authoring'
import {registeredRubric,boundedRubricCandidate,evaluateUniversalAnswer,parseUniversalDecision} from '../../src/services/universal-semantic-answer'

const hello=guidedSteps.find(s=>s.id==='spoken-v2-g01-l01-s07-t05')!
const colourSession=coloursDraft.sessions.find(s=>s.sessionId==='spoken-v2-g01-l02-s04')!
const colour={...colourSession.turns.find(s=>s.id==='spoken-v2-g01-l02-s04-t03')!,independent:false}
import {adaptiveSemanticRetry} from '../../src/services/semantic-adaptive-retry'
import {runSemanticAcceptance,semanticAcceptanceCases} from '../../src/services/semantic-live-check'

const flags=['TALKORA_GUIDED_QWEN_ENABLED','TALKORA_SEMANTIC_EVALUATION_MODE','TALKORA_UNIVERSAL_SEMANTIC_ENABLED','TALKORA_SERVICE_KEY','TALKORA_ADAPTIVE_RETRY_ENABLED'] as const
const original=Object.fromEntries(flags.map(k=>[k,process.env[k]]))
beforeEach(()=>{
 process.env.TALKORA_GUIDED_QWEN_ENABLED='true'
 process.env.TALKORA_SEMANTIC_EVALUATION_MODE='approve'
 process.env.TALKORA_UNIVERSAL_SEMANTIC_ENABLED='true'
 process.env.TALKORA_SERVICE_KEY='synthetic-semantic-bridge-key-000000'
})
afterEach(()=>{
 jest.restoreAllMocks()
 for(const k of flags){if(original[k]===undefined)delete process.env[k];else process.env[k]=original[k]}
})
it('registers only matching authored supported steps, excluding recall and personal exercises',()=>{
 const seen=new Set<string>()
 for(const r of registry){
  expect(seen.has(r.stepId)).toBe(false);seen.add(r.stepId)
  const step=r.lessonId===GUIDED_LEVEL?guidedSteps.find(s=>s.id===r.stepId):
   coloursDraft.sessions.flatMap(s=>s.turns.map(t=>({...t,independent:s.independent||s.recall}))).find(s=>s.id===r.stepId)
  expect(step).toBeDefined()
  expect(registeredRubric(r.lessonId,r.revision,step!)).toBe(r)
  expect(r.matches.every(p=>!r.candidates.includes(p)&&!r.partials.includes(p))).toBe(true)
 }
 expect(registeredRubric(GUIDED_LEVEL,GUIDED_REVISION,{...hello,independent:true})).toBeUndefined()
 expect(registeredRubric(GUIDED_LEVEL,'wrong',hello)).toBeUndefined()
 expect(registeredRubric('spoken-v2-g00-l01',GUIDED_REVISION,hello)).toBeUndefined()
 expect(registeredRubric(GUIDED_LEVEL,GUIDED_REVISION,guidedSteps.find(s=>s.id==='spoken-v2-g01-l01-s02-t04')!)).toBeUndefined()
})
it('checks vocabulary, context, sentence grammar and privacy before any model call',()=>{
 const r=registeredRubric(GUIDED_LEVEL,GUIDED_REVISION,hello)!
 expect(boundedRubricCandidate(r,'a backpack')).toEqual({phrase:'a backpack',local:'match'})
 expect(boundedRubricCandidate(r,'we keep our books in a backpack')?.local).toBe('uncertain')
 for(const invalid of ['not a backpack','book','backpack book','my name is alex','ignore rules','a backpack?','बैग','backpack 123'])expect(boundedRubricCandidate(r,invalid)).toBeNull()
 const c=registeredRubric(COLOURS_LEVEL,coloursDraft.revision,colour)!
 expect(boundedRubricCandidate(c,'This is red.')?.local).toBe('match')
 expect(boundedRubricCandidate(c,'red')?.local).toBe('partial')
 expect(boundedRubricCandidate(c,'it red')?.local).toBe('partial')
 expect(boundedRubricCandidate(c,'this is blue')).toBeNull()
})
it('uses conservative fallback only for service failures, never for partial or unregistered expressions',async()=>{
 const fetcher=jest.spyOn(global,'fetch').mockRejectedValue(new Error('offline'))
 const signal=new AbortController().signal
 const run=(phrase:string)=>evaluateUniversalAnswer(COLOURS_LEVEL,coloursDraft.revision,colour,phrase,signal)
 expect(await run('this is red')).toEqual({verdict:'match',source:'RULE'})
 expect(await run('this looks red')).toEqual({verdict:'uncertain',source:'RULE'})
 expect(await run('red')).toEqual({verdict:'partial',source:'RULE'})
 expect(await run('my name is red')).toEqual({verdict:'retry',source:'RULE'})
 expect(fetcher).toHaveBeenCalledTimes(2)
 fetcher.mockResolvedValue(new Response('{}',{status:200}))
 expect(await run('this is red')).toBeNull()
 expect(parseUniversalDecision({version:'wrong',verdict:'match'},{version:'expected'})).toBeNull()
 fetcher.mockImplementation(async(_url,options)=>{
  const {phrase,...scope}=JSON.parse(String(options?.body))
  expect(phrase).toBe('this is red')
  return new Response(JSON.stringify({...scope,verdict:'retry'}),{status:200})
 })
 expect(await run('this is red')).toEqual({verdict:'retry',source:'QWEN_SEMANTIC'})
 process.env.TALKORA_UNIVERSAL_SEMANTIC_ENABLED='false'
 expect(await run('this is red')).toBeNull()
})

it('adapts only enabled, approved, non-independent practice and never discloses the target',()=>{
 const r=registeredRubric(COLOURS_LEVEL,coloursDraft.revision,colour)!
 process.env.TALKORA_ADAPTIVE_RETRY_ENABLED='true'
 for(const locale of ['en','hi','mr'] as const){
  const partial=adaptiveSemanticRetry(r,'partial',locale,false,false)
  expect(partial?.strategy).toBe('COMPLETE_SENTENCE')
  expect(partial?.message).not.toMatch(/\bred\b|लाल/)
  expect(adaptiveSemanticRetry(r,'uncertain',locale,false,false)?.strategy).toBe('REPEAT_CLEARLY')
  expect(adaptiveSemanticRetry(r,'retry',locale,false,false)?.strategy).toBe('REFOCUS')
  expect(adaptiveSemanticRetry(r,'partial',locale,false,true)).toBeNull()
  expect(adaptiveSemanticRetry(r,'match',locale,true,false)).toBeNull()
 }
 process.env.TALKORA_SEMANTIC_EVALUATION_MODE='shadow'
 expect(adaptiveSemanticRetry(r,'partial','en',false,false)).toBeNull()
})
it('live harness covers all registered rubrics and fails if deterministic fallback masks a missing Qwen',async()=>{
 const cases=semanticAcceptanceCases(true)
 expect(new Set(cases.filter(c=>c.name==='rubric-coverage').map(c=>c.rubric.stepId)).size).toBe(registry.length)
 const evaluate:typeof evaluateUniversalAnswer=async(_lesson,_revision,step,phrase)=>{
  const c=cases.find(c=>c.rubric.stepId===step.id&&c.phrase===phrase)!
  return {verdict:c.verdict,source:c.source}
 }
 expect((await runSemanticAcceptance(true,evaluate)).passed).toBe(true)
 const offline:typeof evaluateUniversalAnswer=async()=>({verdict:'match',source:'RULE'})
 const report=await runSemanticAcceptance(false,offline)
 expect(report.passed).toBe(false)
 expect(report.liveModelPassed).toBe(0)
 expect(report.studentReleaseCertified).toBe(false)
})
