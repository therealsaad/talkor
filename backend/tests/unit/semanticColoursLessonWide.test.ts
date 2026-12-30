import rawRows from '../../src/curriculum/spoken-v2/semantic-colours-lesson-wide.json'
import {COLOURS_LEVEL,coloursDraft} from '../../src/curriculum/spoken-v2/colours-authoring'
import {coloursSteps} from '../../src/services/colours-guided-progress'
import {registeredRubric,registeredLessonWideRubric,registeredValidationRubric,boundedRubricCandidate,evaluateUniversalAnswer,semanticDecisionPath,type LessonWideRubric} from '../../src/services/universal-semantic-answer'
import {qwenFirstApplies,resolveQwenFirstDecision} from '../../src/services/qwen-first-validation'
import {runColoursLessonWideAcceptance,runHelloLessonWideAcceptance,runComposedClassroomAcceptance} from '../../src/services/semantic-hello-acceptance'
import {runExpandedSemanticAcceptance} from '../../src/services/semantic-expanded-acceptance'
import {semanticRegistryFingerprints,verifySemanticCapabilities,checkSemanticCapabilities,REQUIRED_SEMANTIC_EVALUATION_POLICY,REQUIRED_SEMANTIC_INPUT_POLICY,REQUIRED_SEMANTIC_INTELLIGENCE_POLICY,requiredBrainSemanticFlags,localQwenFirstConfiguration} from '../../src/services/semantic-capabilities'
import {guidedSkillCoverage} from '../../src/services/guided-learning-insights'
import {guidedPilotEligible} from '../../src/services/guided-classroom-access'
const rows:LessonWideRubric[]=rawRows
const flags={TALKORA_GUIDED_QWEN_ENABLED:'true',TALKORA_UNIVERSAL_SEMANTIC_ENABLED:'true',TALKORA_SEMANTIC_EVALUATION_MODE:'shadow',TALKORA_QWEN_FIRST_VALIDATION_ENABLED:'true',TALKORA_COLOURS_LESSON_WIDE_ENABLED:'true',TALKORA_HELLO_LESSON_WIDE_ENABLED:'true',TALKORA_SEMANTIC_MULTILINGUAL_ENABLED:'true',TALKORA_CLASS2_SEMANTIC_STAFF_ENABLED:'true',TALKORA_SEMANTIC_NEGATIVE_PROBE_ENABLED:'true',TALKORA_SEMANTIC_RECALL_ENABLED:'true',TALKORA_SERVICE_KEY:'synthetic-bridge-key-00000000000000',TALKORA_QWEN_EXPECTED_MODEL:'qwen3:4b-instruct',TALKORA_GUIDED_PILOT_ENABLED:'NO',TALKORA_GUIDED_PILOT_STUDENT_IDS:'',TALKORA_GUIDED_PILOT_REVIEW_HASH:''}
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
 const payload={version:'semantic-answer-v2',model:'qwen3:4b-instruct',registries,enabledFlags:Object.fromEntries(requiredBrainSemanticFlags().map(flag=>[flag,true])),inferenceVerified:false,studentReleaseCertified:false}
 expect(verifySemanticCapabilities(payload,payload.model).passed).toBe(true)
 expect(verifySemanticCapabilities({...payload,registries:{...registries,colours:{count:35,sha256:'invalid'}}},payload.model)).toMatchObject({passed:false,reason:'registry_mismatch',registry:'colours'})
 expect(verifySemanticCapabilities(payload,'wrong').passed).toBe(false)
 const fetcher=jest.spyOn(global,'fetch').mockResolvedValueOnce(new Response('',{status:401})).mockResolvedValueOnce(new Response(JSON.stringify(payload),{status:200}))
 expect(await checkSemanticCapabilities()).toMatchObject({passed:false,status:401})
 expect(await checkSemanticCapabilities()).toMatchObject({passed:true})
 expect(fetcher).toHaveBeenCalledTimes(2)
})
it('requires the current evaluation policy before reporting combined acceptance',async()=>{
 const registries=semanticRegistryFingerprints()
 const payload={version:'semantic-answer-v2',model:'qwen3:4b-instruct',registries,enabledFlags:Object.fromEntries(requiredBrainSemanticFlags().map(flag=>[flag,true])),inferenceVerified:false,studentReleaseCertified:false}
 const policy=REQUIRED_SEMANTIC_EVALUATION_POLICY
 for(const candidate of [payload,{...payload,evaluationPolicy:'semantic-answer-policy-8.15.1'}])
  expect(verifySemanticCapabilities(candidate,payload.model,policy)).toMatchObject({passed:false,reason:'evaluation_policy_mismatch',expectedPolicy:policy})
 const current={...payload,evaluationPolicy:policy}
 expect(verifySemanticCapabilities(current,payload.model,policy)).toMatchObject({passed:true,evaluationPolicy:policy})
 const fetcher=jest.spyOn(global,'fetch').mockResolvedValueOnce(new Response(JSON.stringify(payload),{status:200})).mockResolvedValueOnce(new Response(JSON.stringify(current),{status:200}))
 expect(await checkSemanticCapabilities(policy)).toMatchObject({passed:false,reason:'evaluation_policy_mismatch'})
 expect(await checkSemanticCapabilities(policy)).toMatchObject({passed:true,evaluationPolicy:policy})
 expect(fetcher).toHaveBeenCalledTimes(2)
})
it('exercises all 334 synthetic checks with mocked model output, never as real acceptance',async()=>{
 const fetcher=jest.spyOn(global,'fetch').mockImplementation(async(url,opts)=>{
  const {phrase,...scope}=JSON.parse(String(opts?.body))
  expect(typeof phrase).toBe('string')
  expect(Object.keys(scope).sort()).toEqual(['lessonId','revision','stepId','version'])
  return new Response(JSON.stringify({...scope,verdict:String(url).endsWith('/semantic-negative-probe')?'retry':'match'}),{status:200})
 })
 const expanded=await runExpandedSemanticAcceptance()
 const hello=await runHelloLessonWideAcceptance()
 const colours=await runColoursLessonWideAcceptance()
 expect(expanded.passed&&hello.passed&&colours.passed).toBe(true)
 expect(expanded.baseline.liveModelChecks).toBe(83)
 expect(expanded.multilingualChecks).toHaveLength(12)
 expect(expanded.negativeChecks).toHaveLength(6)
 expect(hello.modelChecks+colours.modelChecks).toBe(152)
 expect(expanded.baseline.checks.length+expanded.multilingualChecks.length+expanded.negativeChecks.length+3*(hello.checks.length+colours.checks.length)).toBe(334)
 expect(fetcher).toHaveBeenCalledTimes(247)
 expect([expanded.studentReleaseCertified,hello.studentReleaseCertified,colours.studentReleaseCertified]).toEqual([false,false,false])
})
it('only selects Qwen authority for an authorized pilot actor and does not override its rejection',()=>{
 const actor={id:'synthetic-pilot',role:'STUDENT',schoolId:'synthetic-school'}
 const s=step('spoken-v2-g01-l02-s04-t03')
 const eligible=(who:typeof actor)=>qwenFirstApplies(COLOURS_LEVEL,coloursDraft.revision,s,guidedPilotEligible(who),true)
 expect(eligible(actor)).toBe(false)
 process.env.TALKORA_GUIDED_PILOT_ENABLED='YES'
 process.env.TALKORA_GUIDED_PILOT_STUDENT_IDS=actor.id
 expect(eligible(actor)).toBe(false)
 process.env.TALKORA_GUIDED_PILOT_REVIEW_HASH='a'.repeat(64)
 expect(eligible(actor)).toBe(true)
 expect(eligible({...actor,id:'other'})).toBe(false)
 expect(eligible({...actor,role:'TEACHER'})).toBe(false)
 expect(eligible({...actor,schoolId:''})).toBe(false)
 expect(resolveQwenFirstDecision(false,{source:'QWEN_SEMANTIC',verdict:'match'},'approve').accepted).toBe(true)
 for(const verdict of ['retry','partial','uncertain'] as const)
  expect(resolveQwenFirstDecision(true,{source:'QWEN_SEMANTIC',verdict},'approve').accepted).toBe(false)
 expect(resolveQwenFirstDecision(false,{source:'QWEN_SEMANTIC',verdict:'match'},'shadow').accepted).toBe(false)
 expect(resolveQwenFirstDecision(true,{source:'RULE',verdict:'match'},'approve').accepted).toBe(true)
 expect(resolveQwenFirstDecision(true,{source:'RULE',verdict:'uncertain'},'approve').accepted).toBe(false)
})

import {explicitSemanticRepeat,semanticQuestionRepeat,adaptiveSemanticRetry} from '../../src/services/semantic-adaptive-retry'
it('composes only bounded reviewed colour sentences, rejects private, contradictory and repeat-task phrases',async()=>{
 const baseline=step('spoken-v2-g01-l02-s04-t03')
 const recall=step('spoken-v2-g01-l02-s13-t03')
 const r=registeredValidationRubric(COLOURS_LEVEL,coloursDraft.revision,recall)!
 expect(boundedRubricCandidate(r,'that card is blue')).toEqual({phrase:'that card is blue',local:'uncertain'})
 expect(boundedRubricCandidate(r,'ब्लू?',true)).toEqual({phrase:'blue',local:'uncertain'})
 for(const input of ['that card is not blue','my name is blue','that card is blue and red','is this blue?','blue 123'])
  expect(boundedRubricCandidate(r,input,true)).toBeNull()
 const fetcher=jest.spyOn(global,'fetch').mockImplementation(async(_url,init)=>{
  const {phrase,...scope}=JSON.parse(String(init?.body))
  expect(phrase).toBe('this card is red')
  return new Response(JSON.stringify({...scope,verdict:'retry'}),{status:200})
 })
 const result=await evaluateUniversalAnswer(COLOURS_LEVEL,coloursDraft.revision,baseline,'this card is red',new AbortController().signal)
 expect(result).toEqual({source:'QWEN_SEMANTIC',verdict:'retry'})
 expect(semanticDecisionPath(result)).toBe('QWEN_VERDICT')
 fetcher.mockRejectedValueOnce(Error('offline'))
 const fallback=await evaluateUniversalAnswer(COLOURS_LEVEL,coloursDraft.revision,baseline,'this card is red',new AbortController().signal)
 expect(fallback).toEqual({source:'RULE',verdict:'uncertain'})
 expect(semanticDecisionPath(fallback)).toBe('NO_CREDIT_FALLBACK')
 expect(resolveQwenFirstDecision(true,fallback,'approve').accepted).toBe(false)
})
it('recall repetition uses the exact English question, never the answer, and no adaptive hints',()=>{
 const s=step('spoken-v2-g01-l02-s13-t03'),r=registeredValidationRubric(COLOURS_LEVEL,coloursDraft.revision,s)!
 expect(explicitSemanticRepeat('Please repeat the question?')).toBe(true)
 expect(explicitSemanticRepeat('प्रश्न पुन्हा सांगा')).toBe(true)
 expect(explicitSemanticRepeat('repeat blue')).toBe(false)
 expect(semanticQuestionRepeat('hi',s.text,'untrusted translation',true)).toEqual({message:'ज़रूर। सवाल फिर से सुनो।',englishReturn:s.text})
 expect(semanticQuestionRepeat('en',s.text,s.text,true).message).toContain(s.text)
 expect(adaptiveSemanticRetry(r,'retry','en',false,true)).toBeNull()
})
it('new live acceptance cases require Qwen positives and local-only negatives',async()=>{
 const mock=jest.spyOn(global,'fetch').mockImplementation(async(_url,init)=>{
  const {phrase,...scope}=JSON.parse(String(init?.body))
  expect(phrase).not.toContain('alice')
  return new Response(JSON.stringify({...scope,verdict:'match'}),{status:200})
 })
 const report=await runComposedClassroomAcceptance()
 expect(report).toMatchObject({passed:true,studentReleaseCertified:false})
 expect(report.checks).toHaveLength(24)
 expect(mock).toHaveBeenCalledTimes(15)
 mock.mockRejectedValue(Error('offline'))
 expect((await runComposedClassroomAcceptance()).passed).toBe(false)
})

it('detects disabled or missing remote scope switches even with matching registry/model',async()=>{
 const flag='TALKORA_SEMANTIC_RECALL_ENABLED'
 const payload={version:'semantic-answer-v2',model:'qwen3:4b-instruct',registries:semanticRegistryFingerprints(),evaluationPolicy:REQUIRED_SEMANTIC_EVALUATION_POLICY,inferenceVerified:false,studentReleaseCertified:false}
 const enabledFlags=Object.fromEntries(requiredBrainSemanticFlags().map(name=>[name,true]))
 jest.spyOn(global,'fetch').mockResolvedValueOnce(new Response(JSON.stringify(payload))).mockResolvedValueOnce(new Response(JSON.stringify({...payload,enabledFlags:{...enabledFlags,[flag]:false}}))).mockResolvedValueOnce(new Response(JSON.stringify({...payload,enabledFlags})))
 expect(await checkSemanticCapabilities(REQUIRED_SEMANTIC_EVALUATION_POLICY)).toMatchObject({passed:false,reason:'missing_runtime_flags'})
 expect(await checkSemanticCapabilities(REQUIRED_SEMANTIC_EVALUATION_POLICY)).toMatchObject({passed:false,reason:'brain_semantic_flags_disabled',missingFlags:[flag]})
 expect(await checkSemanticCapabilities(REQUIRED_SEMANTIC_EVALUATION_POLICY)).toMatchObject({passed:true})
 expect(localQwenFirstConfiguration({})).toMatchObject({passed:false,mode:'off',authoritativeConfigured:false})
 expect(localQwenFirstConfiguration({...flags,TALKORA_GUIDED_CONVERSATION_ENABLED:'true'})).toMatchObject({passed:true,mode:'shadow',authoritativeConfigured:false})
 expect(localQwenFirstConfiguration({...flags,TALKORA_GUIDED_CONVERSATION_ENABLED:'true',TALKORA_SEMANTIC_EVALUATION_MODE:'approve'})).toMatchObject({passed:true,mode:'approve',authoritativeConfigured:true})
})

it('rejects cross-service semantic input and intelligence policy drift for enabled Grade 4 scopes',()=>{
 const keys=['TALKORA_GRADE4_SEMANTIC_ENABLED','TALKORA_SEMANTIC_INTELLIGENCE_V2_ENABLED'] as const
 const previous=Object.fromEntries(keys.map(key=>[key,process.env[key]]))
 try{
  process.env.TALKORA_GRADE4_SEMANTIC_ENABLED='true'
  process.env.TALKORA_SEMANTIC_INTELLIGENCE_V2_ENABLED='true'
  const required=['TALKORA_GUIDED_QWEN_ENABLED','TALKORA_UNIVERSAL_SEMANTIC_ENABLED',
   'TALKORA_SEMANTIC_EVALUATION_ENABLED','TALKORA_GRADE4_SEMANTIC_ENABLED',
   'TALKORA_SEMANTIC_INTELLIGENCE_V2_ENABLED']
  const payload={
   version:'semantic-answer-v2',model:'qwen3:4b-instruct',
   evaluationPolicy:REQUIRED_SEMANTIC_EVALUATION_POLICY,
   semanticInputPolicy:REQUIRED_SEMANTIC_INPUT_POLICY,
   semanticIntelligencePolicy:REQUIRED_SEMANTIC_INTELLIGENCE_POLICY,
   registries:semanticRegistryFingerprints(),
   enabledFlags:Object.fromEntries(required.map(flag=>[flag,true])),
   inferenceVerified:false,studentReleaseCertified:false,
  }
  expect(verifySemanticCapabilities(payload,payload.model,REQUIRED_SEMANTIC_EVALUATION_POLICY,required).passed).toBe(true)
  expect(verifySemanticCapabilities({...payload,semanticInputPolicy:'stale'},payload.model,
   REQUIRED_SEMANTIC_EVALUATION_POLICY,required)).toMatchObject({passed:false,reason:'semantic_input_policy_mismatch'})
  expect(verifySemanticCapabilities({...payload,semanticIntelligencePolicy:'stale'},payload.model,
   REQUIRED_SEMANTIC_EVALUATION_POLICY,required)).toMatchObject({passed:false,reason:'semantic_intelligence_policy_mismatch'})
  const gradeOnly=required.filter(flag=>flag!=='TALKORA_SEMANTIC_INTELLIGENCE_V2_ENABLED')
  expect(verifySemanticCapabilities({...payload,semanticIntelligencePolicy:'stale'},payload.model,
   REQUIRED_SEMANTIC_EVALUATION_POLICY,gradeOnly).passed).toBe(true)
  expect(verifySemanticCapabilities({...payload,semanticInputPolicy:undefined},payload.model,
   REQUIRED_SEMANTIC_EVALUATION_POLICY,gradeOnly)).toMatchObject({passed:false,reason:'semantic_input_policy_mismatch'})
 }finally{
  for(const key of keys){if(previous[key]===undefined)delete process.env[key];else process.env[key]=previous[key]}
 }
})
