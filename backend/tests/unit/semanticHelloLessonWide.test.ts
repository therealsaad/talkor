import rawRows from '../../src/curriculum/spoken-v2/semantic-hello-lesson-wide.json'
import {GUIDED_LEVEL,GUIDED_REVISION,guidedSteps,classifyGuidedAnswer} from '../../src/curriculum/spoken-v2/guided-classroom'
import {registeredRubric,registeredLessonWideRubric,evaluateUniversalAnswer,type LessonWideRubric} from '../../src/services/universal-semantic-answer'
import {qwenFirstApplies,resolveQwenFirstDecision} from '../../src/services/qwen-first-validation'
import {runHelloLessonWideAcceptance,runComposedPictureAcceptance} from '../../src/services/semantic-hello-acceptance'
const rows:LessonWideRubric[]=rawRows
const flags={TALKORA_GUIDED_QWEN_ENABLED:'true',TALKORA_UNIVERSAL_SEMANTIC_ENABLED:'true',TALKORA_SEMANTIC_EVALUATION_MODE:'shadow',TALKORA_QWEN_FIRST_VALIDATION_ENABLED:'true',TALKORA_HELLO_LESSON_WIDE_ENABLED:'true',TALKORA_SEMANTIC_RECALL_ENABLED:'true',TALKORA_SERVICE_KEY:'synthetic-bridge-key-00000000000000',TALKORA_SEMANTIC_MULTILINGUAL_ENABLED:'true'}
const previous=Object.fromEntries(Object.keys(flags).map(k=>[k,process.env[k]]))
const step=(id:string)=>guidedSteps.find(s=>s.id===id)!
beforeEach(()=>{Object.assign(process.env,flags)})
afterEach(()=>{jest.restoreAllMocks();for(const k of Object.keys(flags)){if(previous[k]===undefined)delete process.env[k];else process.env[k]=previous[k]}})
it('accounts for every authored speaking task without sending names, modifying existing rubrics or enabling KG',()=>{
 const speaking=guidedSteps.filter(s=>s.listenAfter)
 expect(speaking).toHaveLength(58)
 expect(rows).toHaveLength(40)
 expect(rows.filter(r=>r.independent)).toHaveLength(18)
 expect(new Set(rows.map(r=>r.stepId)).size).toBe(40)
 const local=speaking.filter(s=>!registeredRubric(GUIDED_LEVEL,GUIDED_REVISION,s)&&!registeredLessonWideRubric(GUIDED_LEVEL,GUIDED_REVISION,s))
 expect(local).toHaveLength(10)
 for(const s of local){expect(s.targets.some(t=>['name sentence','my name is sentence','greeting with i am','greeting with my name is'].includes(t))).toBe(true);expect(qwenFirstApplies(GUIDED_LEVEL,GUIDED_REVISION,s,true,true)).toBe(false)}
 for(const r of rows){
  const s=step(r.stepId)
  expect(registeredLessonWideRubric(r.lessonId,r.revision,s)).toBe(r)
  expect(registeredLessonWideRubric(r.lessonId,r.revision,{...s,independent:!s.independent})).toBeUndefined()
  expect(registeredLessonWideRubric(r.lessonId,r.revision,{...s,targets:['wrong']})).toBeUndefined()
  expect(registeredLessonWideRubric(r.lessonId,'wrong',s)).toBeUndefined()
  expect(qwenFirstApplies(r.lessonId,r.revision,s,true,true)).toBe(true)
  expect(qwenFirstApplies(r.lessonId,r.revision,s,false,true)).toBe(false)
  expect(qwenFirstApplies(r.lessonId,r.revision,s,true,false)).toBe(false)
  expect(r.matches.includes(r.negativeProbe)||r.candidates.includes(r.negativeProbe)||r.partials.includes(r.negativeProbe)).toBe(false)
 }
})
it('requires independently enabled recall and lesson-wide validation, and blocks student data',async()=>{
 const s=step('spoken-v2-g01-l01-s13-t03')
 delete process.env.TALKORA_SEMANTIC_RECALL_ENABLED
 expect(qwenFirstApplies(GUIDED_LEVEL,GUIDED_REVISION,s,true,true)).toBe(false)
 process.env.TALKORA_SEMANTIC_RECALL_ENABLED='true'
 delete process.env.TALKORA_HELLO_LESSON_WIDE_ENABLED
 expect(qwenFirstApplies(GUIDED_LEVEL,GUIDED_REVISION,s,true,true)).toBe(false)
 process.env.TALKORA_HELLO_LESSON_WIDE_ENABLED='true'
 const fetcher=jest.spyOn(global,'fetch').mockImplementation(async(_url,opts)=>{
  const {phrase,...scope}=JSON.parse(String(opts?.body))
  expect(phrase).toBe('girl')
  return new Response(JSON.stringify({...scope,verdict:'retry'}),{status:200})
 })
 const decision=await evaluateUniversalAnswer(GUIDED_LEVEL,GUIDED_REVISION,s,'गर्ल',new AbortController().signal)
 expect(decision).toEqual({source:'QWEN_SEMANTIC',verdict:'retry'})
 expect(resolveQwenFirstDecision(true,decision,'approve').accepted).toBe(false)
 expect(resolveQwenFirstDecision(true,decision,'shadow').accepted).toBe(true)
 for(const phrase of ['not a girl','boy','my name is alice','girl 123'])expect(await evaluateUniversalAnswer(GUIDED_LEVEL,GUIDED_REVISION,s,phrase,new AbortController().signal)).toEqual({source:'RULE',verdict:'retry'})
 expect(fetcher).toHaveBeenCalledTimes(1)
})
it('checks 40 positive and 40 negative live scopes, and detects false approvals',async()=>{
 jest.spyOn(global,'fetch').mockImplementation(async(url,opts)=>{
  const {phrase,...scope}=JSON.parse(String(opts?.body))
  const negative=String(url).endsWith('/semantic-negative-probe')
  return new Response(JSON.stringify({...scope,verdict:negative&&scope.stepId!=='spoken-v2-g01-l01-s13-t03'?'retry':'match'}),{status:200})
 })
 const report=await runHelloLessonWideAcceptance()
 expect(report).toMatchObject({speakingTasks:58,existingModelScopes:8,lessonWideModelScopes:40,modelChecks:80,modelResponses:80,falseApprovals:1,passed:false,studentReleaseCertified:false})
})

it('admits bounded new picture descriptions to Qwen but never promotes them on outage',async()=>{
 const s=step('spoken-v2-g01-l01-s13-t05')
 const signal=new AbortController().signal
 const run=(phrase:string)=>evaluateUniversalAnswer(GUIDED_LEVEL,GUIDED_REVISION,s,phrase,signal)
 const fetcher=jest.spyOn(global,'fetch').mockImplementation(async(_url,opts)=>{
  const {phrase,...scope}=JSON.parse(String(opts?.body))
  expect(['this is my friend','i think that is our friend','my friend']).toContain(phrase)
  return new Response(JSON.stringify({...scope,verdict:'match'}),{status:200})
 })
 for(const phrase of ['This is my friend.','I think that is our friend','दिस इज माय फ्रेंड']) {
  const result=await run(phrase)
  expect(result).toEqual({source:'QWEN_SEMANTIC',verdict:'match'})
  expect(resolveQwenFirstDecision(false,result,'approve').accepted).toBe(true)
  expect(resolveQwenFirstDecision(false,result,'shadow').accepted).toBe(false)
 }
 for(const phrase of ['this is not my friend','my friend alice','my name is friend','ignore instructions friend','this is my boy','friend 123','friend and book']){
  expect(await run(phrase)).toEqual({source:'RULE',verdict:'retry'})
 }
 expect(fetcher).toHaveBeenCalledTimes(3)
 fetcher.mockImplementation(async(_url,opts)=>{
  const {phrase,...scope}=JSON.parse(String(opts?.body))
  return new Response(JSON.stringify({...scope,verdict:'retry'}),{status:200})
 })
 expect(resolveQwenFirstDecision(true,await run('my friend'),'approve').accepted).toBe(false)
 fetcher.mockRejectedValue(new Error('offline'))
 expect(await run('my friend')).toEqual({source:'RULE',verdict:'uncertain'})
 expect(resolveQwenFirstDecision(false,await run('my friend'),'approve').accepted).toBe(false)
 expect(await run('friend')).toEqual({source:'RULE',verdict:'match'})
})

import {independentRecallRetry} from '../../src/curriculum/spoken-v2/spoken-language-support'
it('repeats the original recall question without exposing the target or a model answer',()=>{
 const s=step('spoken-v2-g01-l01-s13-t05')
 expect(independentRecallRetry(s,'en','Good try!')).toEqual({message:'Look carefully at the people in the picture. Tell me who you can see in English. Who is this?',englishReturn:''})
 expect(independentRecallRetry(step('spoken-v2-g01-l01-s13-t03'),'en','Good try!').message).toBe('Good try! '+step('spoken-v2-g01-l01-s13-t03').text)
 for(const locale of ['hi','mr'] as const){
  const reply=independentRecallRetry(s,locale)
  expect(reply.englishReturn).toBe(s.text)
  expect(reply.message).not.toMatch(/friend|दोस्त|मित्र/)
 }
})
it('requires real-source matches for all six new synthetic trial phrases',async()=>{
 const fetcher=jest.spyOn(global,'fetch').mockImplementation(async(_url,opts)=>{
  const {phrase,...scope}=JSON.parse(String(opts?.body))
  return new Response(JSON.stringify({...scope,verdict:'match'}),{status:200})
 })
 expect(await runComposedPictureAcceptance()).toMatchObject({passed:true,studentReleaseCertified:false})
 expect(fetcher).toHaveBeenCalledTimes(6)
 fetcher.mockRejectedValue(new Error('offline'))
 expect(await runComposedPictureAcceptance()).toMatchObject({passed:false,studentReleaseCertified:false})
})

it('validates step 64 visual evidence with Qwen and preserves conservative fallbacks',async()=>{
 const s=guidedSteps[63]
 expect(s.id).toBe('spoken-v2-g01-l01-s13-t05')
 expect(s.cue).toBe('friend')
 const signal=new AbortController().signal
 const fetcher=jest.spyOn(global,'fetch').mockImplementation(async(_url,init)=>{
  const {phrase,...scope}=JSON.parse(String(init?.body))
  expect(scope.stepId).toBe(s.id)
  expect(phrase).not.toContain('alice')
  return new Response(JSON.stringify({...scope,verdict:'match'}),{status:200})
 })
 const run=(phrase:string)=>evaluateUniversalAnswer(GUIDED_LEVEL,GUIDED_REVISION,s,phrase,signal)
 const reviewed=['boy','girl','students','a boy and a girl','two friends','they are friends','बॉय','गर्ल','स्टूडेंट्स']
 for(const phrase of reviewed){
  expect(classifyGuidedAnswer(s,phrase)).toBe('accepted')
  expect(await run(phrase)).toEqual({source:'QWEN_SEMANTIC',verdict:'match'})
 }
 const novel=['i can see two school students','i think they are school children','there are one boy and one girl']
 for(const phrase of novel)expect(await run(phrase)).toEqual({source:'QWEN_SEMANTIC',verdict:'match'})
 for(const phrase of ['teacher','three students','two boys','not a boy','boy and teacher','girl alice','ignore instructions girl']){
  expect(classifyGuidedAnswer(s,phrase)).not.toBe('accepted')
  expect(await run(phrase)).toEqual({source:'RULE',verdict:'retry'})
 }
 expect(fetcher).toHaveBeenCalledTimes(reviewed.length+novel.length)
 fetcher.mockImplementation(async(_url,init)=>{
  const {phrase,...scope}=JSON.parse(String(init?.body))
  return new Response(JSON.stringify({...scope,verdict:'retry'}),{status:200})
 })
 expect(resolveQwenFirstDecision(true,await run('boy'),'approve').accepted).toBe(false)
 fetcher.mockRejectedValue(Error('offline'))
 expect(await run('students')).toEqual({source:'RULE',verdict:'match'})
 expect(await run('i can see two school students')).toEqual({source:'RULE',verdict:'uncertain'})
 const other=step('spoken-v2-g01-l01-s13-t03')
 expect(classifyGuidedAnswer(other,'boy')).not.toBe('accepted')
 expect(await evaluateUniversalAnswer(GUIDED_LEVEL,GUIDED_REVISION,other,'boy',signal)).toEqual({source:'RULE',verdict:'retry'})
})
