import rawRows from '../../src/curriculum/spoken-v2/semantic-colours-lesson-wide.json'
import {COLOURS_LEVEL,coloursDraft} from '../../src/curriculum/spoken-v2/colours-authoring'
import {coloursSteps} from '../../src/services/colours-guided-progress'
import {registeredRubric,registeredLessonWideRubric,evaluateUniversalAnswer,type LessonWideRubric} from '../../src/services/universal-semantic-answer'
import {qwenFirstApplies,resolveQwenFirstDecision} from '../../src/services/qwen-first-validation'
import {runColoursLessonWideAcceptance} from '../../src/services/semantic-hello-acceptance'
import {semanticRegistryFingerprints,verifySemanticCapabilities,checkSemanticCapabilities} from '../../src/services/semantic-capabilities'
import {guidedSkillCoverage} from '../../src/services/guided-learning-insights'
const rows:LessonWideRubric[]=rawRows
const flags={TALKORA_GUIDED_QWEN_ENABLED:'true',TALKORA_UNIVERSAL_SEMANTIC_ENABLED:'true',TALKORA_SEMANTIC_EVALUATION_MODE:'shadow',TALKORA_QWEN_FIRST_VALIDATION_ENABLED:'true',TALKORA_COLOURS_LESSON_WIDE_ENABLED:'true',TALKORA_SEMANTIC_RECALL_ENABLED:'true',TALKORA_SERVICE_KEY:'synthetic-bridge-key-00000000000000',TALKORA_QWEN_EXPECTED_MODEL:'qwen3:4b-instruct'}
const old=Object.fromEntries(Object.keys(flags).map(k=>[k,process.env[k]]))
const step=(id:string)=>coloursSteps.find(s=>s.id===id)!
beforeEach(()=>{Object.assign(process.env,flags)})
afterEach(()=>{jest.restoreAllMocks();for(const k of Object.keys(flags)){if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k]}})
it('accounts for all 76 speaking turns without altering the reviewed 40 original scopes',()=>{
 const speaking=coloursSteps.filter(s=>s.listenAfter)
 expect(speaking).toHaveLength(76)
 expect(speaking.filter(s=>registeredRubric(COLOURS_LEVEL,coloursDraft.revision,s))).toHaveLength(40)
 expect(rows).toHaveLength(36)
 expect(speaking.filter(s=>registeredLessonWideRubric(COLOURS_LEVEL,coloursDraft.revision,s))).toHaveLength(36)
 expect(rows.every(r=>r.independent)).toBe(true)
 for(const r of rows){
  const s=step(r.stepId)
  expect(registeredLessonWideRubric(r.lessonId,r.revision,s)).toBe(r)
  expect(registeredLessonWideRubric(r.lessonId,r.revision,{...s,independent:false})).toBeUndefined()
  expect(qwenFirstApplies(r.lessonId,r.revision,s,true,true)).toBe(true)
  expect(qwenFirstApplies(r.lessonId,r.revision,s,false,true)).toBe(false)
  expect(r.matches.includes(r.negativeProbe)||r.candidates.includes(r.negativeProbe)||r.partials.includes(r.negativeProbe)).toBe(false)
 }
 const complete=guidedSkillCoverage(COLOURS_LEVEL,coloursDraft.revision,coloursSteps,coloursSteps.length)
 expect(complete).toMatchObject({semanticScopePlanned:76,semanticScopeAcknowledged:76,mastery:'not-assessed'})
})
it('requires both opt-ins and keeps wrong, partial and private phrases local',async()=>{
 const s=step('spoken-v2-g01-l02-s12-t02')
 delete process.env.TALKORA_SEMANTIC_RECALL_ENABLED
 expect(qwenFirstApplies(COLOURS_LEVEL,coloursDraft.revision,s,true,true)).toBe(false)
 process.env.TALKORA_SEMANTIC_RECALL_ENABLED='true'
 delete process.env.TALKORA_COLOURS_LESSON_WIDE_ENABLED
 expect(qwenFirstApplies(COLOURS_LEVEL,coloursDraft.revision,s,true,true)).toBe(false)
 process.env.TALKORA_COLOURS_LESSON_WIDE_ENABLED='true'
 const fetcher=jest.spyOn(global,'fetch').mockImplementation(async(_url,opts)=>{
  const {phrase,...scope}=JSON.parse(String(opts?.body))
  expect(phrase).toBe('this is red')
  return new Response(JSON.stringify({...scope,verdict:'retry'}),{status:200})
 })
 const evaluate=(phrase:string)=>evaluateUniversalAnswer(COLOURS_LEVEL,coloursDraft.revision,s,phrase,new AbortController().signal)
 const decision=await evaluate('this is red')
 expect(decision).toEqual({verdict:'retry',source:'QWEN_SEMANTIC'})
 expect(resolveQwenFirstDecision(true,decision,'approve').accepted).toBe(false)
 expect(await evaluate('red')).toEqual({verdict:'partial',source:'RULE'})
 for(const phrase of ['not red','this is blue','my name is red'])expect(await evaluate(phrase)).toEqual({verdict:'retry',source:'RULE'})
 expect(fetcher).toHaveBeenCalledTimes(1)
})
it('requires real model output for 72 positive and negative checks, without counting fallback as success',async()=>{
 jest.spyOn(global,'fetch').mockImplementation(async(url,opts)=>{
  const {phrase,...scope}=JSON.parse(String(opts?.body))
  const negative=String(url).endsWith('/semantic-negative-probe')
  return new Response(JSON.stringify({...scope,verdict:negative&&scope.stepId!=='spoken-v2-g01-l02-s12-t02'?'retry':'match'}),{status:200})
 })
 const report=await runColoursLessonWideAcceptance()
 expect(report).toMatchObject({speakingTasks:76,existingModelScopes:40,lessonWideModelScopes:36,localOnly:[],modelChecks:72,modelResponses:72,falseApprovals:1,passed:false,studentReleaseCertified:false})
 expect(report.modelP95Ms).not.toBeNull()
})
it('preflight fails closed on stale registries, wrong model, auth or invalid JSON',async()=>{
 const registries=semanticRegistryFingerprints()
 const payload={version:'semantic-answer-v2',model:'qwen3:4b-instruct',registries,inferenceVerified:false,studentReleaseCertified:false}
 expect(verifySemanticCapabilities(payload,payload.model).passed).toBe(true)
 expect(verifySemanticCapabilities({...payload,registries:{...registries,colours:{count:35,sha256:'invalid'}}},payload.model)).toMatchObject({passed:false,reason:'registry_mismatch',registry:'colours'})
 expect(verifySemanticCapabilities(payload,'wrong').passed).toBe(false)
 const fetcher=jest.spyOn(global,'fetch').mockResolvedValueOnce(new Response('',{status:401})).mockResolvedValueOnce(new Response(JSON.stringify(payload),{status:200}))
 expect(await checkSemanticCapabilities()).toMatchObject({passed:false,status:401})
 expect(await checkSemanticCapabilities()).toMatchObject({passed:true})
 expect(fetcher).toHaveBeenCalledTimes(2)
})
