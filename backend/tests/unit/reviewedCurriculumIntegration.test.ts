import reviewed from '../../src/curriculum/spoken-v2/semantic-curriculum-reviewed.json'
import {toysId,toyPrompts,toyFeedback} from '../../src/curriculum/spoken-v2/toys-and-play'
import {reviewedStaffSemanticStep,reviewedStaffSemanticDecision,reviewedStudentSemanticDecision} from '../../src/services/class2-semantic-staff'
import {registeredRubric,boundedRubricCandidate,evaluateUniversalAnswer,registeredSemanticRows} from '../../src/services/universal-semantic-answer'
import {runReviewedSemanticAcceptance} from '../../src/services/semantic-reviewed-acceptance'
import {buildTeacherTurnV2} from '../../src/services/teacher-curriculum-adapters'
import {reviewedStaffEncouragement} from '../../src/services/reviewed-staff-encouragement'

const flags=['TALKORA_GUIDED_QWEN_ENABLED','TALKORA_GUIDED_CONVERSATION_ENABLED','TALKORA_TEACHER_CONTRACT_V2','TALKORA_UNIVERSAL_SEMANTIC_ENABLED','TALKORA_QWEN_FIRST_VALIDATION_ENABLED','TALKORA_CLASS2_SEMANTIC_STAFF_ENABLED','TALKORA_SEMANTIC_MULTILINGUAL_ENABLED','TALKORA_SEMANTIC_EVALUATION_MODE','TALKORA_SERVICE_KEY']
const original=Object.fromEntries(flags.map(k=>[k,process.env[k]]))
beforeEach(()=>{
 for(const k of flags)process.env[k]='true'
 process.env.TALKORA_SEMANTIC_EVALUATION_MODE='approve'
 process.env.TALKORA_SERVICE_KEY='synthetic-reviewed-bridge-key-000000'
})
afterEach(()=>{
 jest.restoreAllMocks()
 for(const k of flags)if(original[k]===undefined)delete process.env[k];else process.env[k]=original[k]
})
const row=reviewed[0],signal=new AbortController().signal

it('binds every reviewed model to the real authored prompt; excludes acoustic, independent and draft content',()=>{
 expect(reviewed).toHaveLength(10)
 expect(new Set(reviewed.map(r=>r.stepId)).size).toBe(10)
 for(const [i,r] of reviewed.entries()){
  const scope=reviewedStaffSemanticStep(toysId,r.stepId)!
  expect(scope.step.text).toBe(toyPrompts[i].question)
  expect(scope.revision).toBe('v1')
  expect(registeredRubric(toysId,scope.revision,scope.step)).toEqual(r)
  expect(registeredRubric(toysId,'unknown',scope.step)).toBeUndefined()
  expect(registeredRubric(toysId,scope.revision,{...scope.step,text:'Wrong picture'})).toBeUndefined()
  expect(r.matches.every(p=>boundedRubricCandidate(r,p)?.local==='match')).toBe(true)
  expect(r.candidates.every(p=>boundedRubricCandidate(r,p)?.local==='uncertain')).toBe(true)
  expect(r.partials.every(p=>boundedRubricCandidate(r,p)?.local==='partial')).toBe(true)
  expect(boundedRubricCandidate(r,r.negativeProbe)).toBeNull()
 }
 for(const p of toyPrompts.slice(10))expect(reviewedStaffSemanticStep(toysId,p.id)).toBeUndefined()
 expect(reviewedStaffSemanticStep('spoken-v2-g03-l01','spoken-v2-g03-l01-s01')).toBeUndefined()
 expect(boundedRubricCandidate(row,'आय हैव अ बॉल',true)?.phrase).toBe(row.reviewedModel)
})

it('authorizes staff only and never overrides an explicit Qwen rejection',async()=>{
 let verdict='match'
 const fetcher=jest.spyOn(global,'fetch').mockImplementation(async(_url,options)=>{
  const {phrase,...scope}=JSON.parse(String(options?.body))
  expect(phrase).toBe('i have got a ball')
  return new Response(JSON.stringify({...scope,verdict}),{status:200})
 })
 const input={levelId:toysId,stepId:row.stepId,staff:true,heard:true,ruleAccepted:false,transcript:'I have got a ball',signal}
 expect(await reviewedStaffSemanticDecision({...input,staff:false})).toBeNull()
 process.env.TALKORA_CLASS2_SEMANTIC_STAFF_ENABLED='false'
 expect(await reviewedStaffSemanticDecision(input)).toBeNull()
 process.env.TALKORA_CLASS2_SEMANTIC_STAFF_ENABLED='true'
 expect(fetcher).not.toHaveBeenCalled()
 const match=await reviewedStaffSemanticDecision(input)
 expect(match).toMatchObject({accepted:true,semanticSource:'QWEN_SEMANTIC',semanticVerdict:'match'})
 expect(toyFeedback(toyPrompts[0],input.transcript,'en',match?.accepted).advance).toBe(true)
 verdict='retry'
 const retry=await reviewedStaffSemanticDecision({...input,ruleAccepted:true})
 expect(retry).toMatchObject({accepted:false,semanticSource:'QWEN_SEMANTIC',semanticVerdict:'retry'})
 expect(toyFeedback(toyPrompts[0],row.reviewedModel,'en',retry?.accepted).advance).toBe(false)
 expect(fetcher).toHaveBeenCalledTimes(2)
})

it('uses only conservative reviewed fallback; private, negated, partial and wrong answers never reach Qwen',async()=>{
 const fetcher=jest.spyOn(global,'fetch').mockRejectedValue(new Error('offline'))
 const scope=reviewedStaffSemanticStep(toysId,row.stepId)!
 const run=(phrase:string)=>evaluateUniversalAnswer(toysId,scope.revision,scope.step,phrase,signal)
 expect(await run(row.reviewedModel)).toEqual({verdict:'match',source:'RULE'})
 expect(await run('i have got a ball')).toEqual({verdict:'uncertain',source:'RULE'})
 expect(await run('ball')).toEqual({verdict:'partial',source:'RULE'})
 for(const phrase of ['i do not have a ball','my name is alex','i have a doll'])expect(await run(phrase)).toEqual({verdict:'retry',source:'RULE'})
 expect(fetcher).toHaveBeenCalledTimes(2)
})

it('uses categorical staff encouragement only and rejects unauthorized replies',async()=>{
 const packet={lessonId:toysId,revision:'v1',stepId:row.stepId,utterance:'The learner completed the speaking task.',locale:'en' as const,intent:'encouragement' as const}
 expect(buildTeacherTurnV2(packet)).not.toBeNull()
 expect(buildTeacherTurnV2({...packet,intent:'conversation'})).toBeNull()
 expect(buildTeacherTurnV2({...packet,utterance:'private text'})).toBeNull()
 expect(buildTeacherTurnV2({...packet,stepId:toyPrompts[10].id})).toBeNull()
 let reply='Well done!'
 const fetcher=jest.spyOn(global,'fetch').mockImplementation(async(_url,options)=>{
  expect(JSON.parse(String(options?.body))).toEqual({...packet,version:'teacher-turn-v2'})
  return new Response(JSON.stringify({version:'teacher-turn-v2',reply}),{status:200})
 })
 const input={levelId:toysId,stepId:row.stepId,staff:true,heard:true,accepted:true,locale:'en' as const,signal}
 expect(await reviewedStaffEncouragement({...input,staff:false})).toBeNull()
 expect(await reviewedStaffEncouragement(input)).toBe(reply)
 reply='The answer is a ball.'
 expect(await reviewedStaffEncouragement(input)).toBeNull()
 expect(fetcher).toHaveBeenCalledTimes(2)
})

it('requires live positive and negative model responses separately',async()=>{
 const evaluate:typeof evaluateUniversalAnswer=async(_lesson,_revision,step,phrase)=>{
  const r=reviewed.find(r=>r.stepId===step.id)!
  return r.partials.includes(phrase!)?{verdict:'partial',source:'RULE'}:r.negativeProbe===phrase?{verdict:'retry',source:'RULE'}:{verdict:'match',source:'QWEN_SEMANTIC'}
 }
 const request:typeof fetch=async(_url,options)=>{
  const {phrase,...scope}=JSON.parse(String(options?.body))
  expect(phrase).toBe(reviewed.find(r=>r.stepId===scope.stepId)?.negativeProbe)
  return new Response(JSON.stringify({...scope,verdict:'retry'}),{status:200})
 }
 const passed=await runReviewedSemanticAcceptance(evaluate,request)
 expect(passed.passed).toBe(true)
 expect(passed.studentReleaseCertified).toBe(false)
 expect(passed.checks.filter(c=>c.case==='model-negative')).toHaveLength(10)
 const offline:typeof evaluateUniversalAnswer=async()=>({verdict:'match',source:'RULE'})
 expect((await runReviewedSemanticAcceptance(offline,request)).passed).toBe(false)
 const noNegative:typeof fetch=async()=>new Response('',{status:503})
 expect((await runReviewedSemanticAcceptance(evaluate,noNegative)).passed).toBe(false)
})

it('admits the 40 scoped natural forms only as model candidates, not rule credit',()=>{
 const rows=registeredSemanticRows.filter(r=>r.lessonId.startsWith('spoken-v2-g02-')&&'composedExample' in r)
 expect(rows).toHaveLength(40)
 for(const r of rows){
  if(!('composedExample' in r)||typeof r.composedExample!=='string')throw Error('Missing composed example')
  expect(boundedRubricCandidate(r,r.composedExample)).toEqual({phrase:r.composedExample,local:'uncertain'})
  expect(boundedRubricCandidate(r,'not '+r.composedExample)).toBeNull()
  expect(boundedRubricCandidate(r,r.composedExample+' alex')).toBeNull()
  expect(boundedRubricCandidate(r,'my name is alex')).toBeNull()
  if('negativeProbe' in r&&typeof r.negativeProbe==='string')expect(boundedRubricCandidate(r,r.negativeProbe)).toBeNull()
 }
 const windows=registeredSemanticRows.find(r=>r.stepId==='spoken-v2-g02-l02-s11')!
 expect(boundedRubricCandidate(windows,'There are 2 windows.')?.phrase).toBe('there are two windows')
 expect(boundedRubricCandidate(windows,'there are 3 windows')).toBeNull()
 expect(boundedRubricCandidate(windows,'there is one window')).toBeNull()
})
it('uses Qwen for authorized published Class 2 turns, preserves explicit rejection and denies other scopes',async()=>{
 let verdict='match'
 const fetcher=jest.spyOn(global,'fetch').mockImplementation(async(_url,options)=>{
  const {phrase,...scope}=JSON.parse(String(options?.body))
  expect(phrase).toBe('i have one ball')
  return new Response(JSON.stringify({...scope,verdict}),{status:200})
 })
 const input={levelId:toysId,stepId:row.stepId,published:true,heard:true,ruleAccepted:false,transcript:'I have one ball',signal}
 expect(await reviewedStudentSemanticDecision({...input,published:false})).toBeNull()
 expect(await reviewedStudentSemanticDecision({...input,levelId:'spoken-v2-g03-l01'})).toBeNull()
 expect(await reviewedStudentSemanticDecision({...input,stepId:toyPrompts[10].id})).toBeNull()
 expect(await reviewedStudentSemanticDecision({...input,heard:false})).toBeNull()
 expect(fetcher).not.toHaveBeenCalled()
 expect(await reviewedStudentSemanticDecision(input)).toMatchObject({accepted:true,evaluationSource:'QWEN_SEMANTIC'})
 verdict='retry'
 expect(await reviewedStudentSemanticDecision({...input,ruleAccepted:true})).toMatchObject({accepted:false,semanticSource:'QWEN_SEMANTIC',semanticVerdict:'retry'})
 expect(fetcher).toHaveBeenCalledTimes(2)
})
