import {draftPracticeRows,draftPracticeUnit,draftPracticeRubric,draftSemanticStep,EXISTING_QWEN_ADDRESSES} from '../../src/curriculum/spoken-v2/universal-draft-practice'
import {boundedRubricCandidate,evaluateUniversalAnswer,registeredValidationRubric} from '../../src/services/universal-semantic-answer'
import {draftRehearsalFeedback} from '../../src/services/universal-draft-rehearsal'
import {semanticCurriculumReadiness} from '../../src/services/semantic-curriculum-readiness'
import {runDraftSemanticAcceptance} from '../../src/services/semantic-draft-acceptance'
const flags=['TALKORA_CURRICULUM_SEMANTIC_STAFF_ENABLED','TALKORA_UNIVERSAL_SEMANTIC_ENABLED','TALKORA_SEMANTIC_EVALUATION_MODE','TALKORA_GUIDED_QWEN_ENABLED','TALKORA_SERVICE_KEY']
const previous=Object.fromEntries(flags.map(k=>[k,process.env[k]]))
beforeEach(()=>{
 for(const k of flags)process.env[k]='true'
 process.env.TALKORA_SEMANTIC_EVALUATION_MODE='shadow'
 process.env.TALKORA_SERVICE_KEY='synthetic-universal-draft-key-000000'
})
afterEach(()=>{
 jest.restoreAllMocks()
 for(const k of flags)if(previous[k]===undefined)delete process.env[k];else process.env[k]=previous[k]
})
const row=draftPracticeRows[0],step=draftSemanticStep(row),signal=new AbortController().signal
it('covers every non-KG address without modifying or claiming approval for existing lessons',()=>{
 expect(semanticCurriculumReadiness()).toMatchObject({nonKgAddresses:100,draftPracticeAdapters:95,draftPracticeSteps:212,universalPracticeCoverage:100,studentReleaseCertified:false})
 expect(new Set(draftPracticeRows.map(r=>r.stepId)).size).toBe(212)
 for(const address of EXISTING_QWEN_ADDRESSES)expect(draftPracticeUnit(address)).toEqual([])
 expect(draftPracticeUnit('g00-l01')).toEqual([])
 for(const r of draftPracticeRows){
  const s=draftSemanticStep(r)
  expect(draftPracticeRubric(r.lessonId,r.revision,s)).toBe(r)
  expect(registeredValidationRubric(r.lessonId,r.revision,s)).toBeUndefined()
  expect(boundedRubricCandidate(r,r.matches[0])?.local).toBe('match')
  expect(boundedRubricCandidate(r,r.candidates[0])?.local).toBe('uncertain')
  expect(boundedRubricCandidate(r,r.negativeProbe)).toBeNull()
  for(const partial of r.partials)expect(boundedRubricCandidate(r,partial)?.local).toBe('partial')
 }
})
it('requires explicit staff opt-in and exact scope, and sends only bounded phrases',async()=>{
 const fetcher=jest.spyOn(global,'fetch').mockImplementation(async(_url,options)=>{
  const {phrase,...scope}=JSON.parse(String(options?.body))
  expect(phrase).toBe(row.candidates[0])
  return new Response(JSON.stringify({...scope,verdict:'match'}),{status:200})
 })
 expect(await evaluateUniversalAnswer(row.lessonId,row.revision,step,row.candidates[0],signal)).toBeNull()
 process.env.TALKORA_CURRICULUM_SEMANTIC_STAFF_ENABLED='false'
 expect(await evaluateUniversalAnswer(row.lessonId,row.revision,step,row.candidates[0],signal,undefined,true)).toBeNull()
 process.env.TALKORA_CURRICULUM_SEMANTIC_STAFF_ENABLED='true'
 expect(draftPracticeRubric(row.lessonId,row.revision,{...step,independent:true})).toBeUndefined()
 expect(draftPracticeRubric(row.lessonId,'wrong',step)).toBeUndefined()
 expect(draftPracticeRubric(row.lessonId,row.revision,{...step,text:'Another question'})).toBeUndefined()
 expect(await evaluateUniversalAnswer(row.lessonId,row.revision,step,'my name is private',signal,undefined,true)).toEqual({verdict:'retry',source:'RULE'})
 expect(fetcher).not.toHaveBeenCalled()
 expect(await evaluateUniversalAnswer(row.lessonId,row.revision,step,row.candidates[0],signal,undefined,true)).toEqual({verdict:'match',source:'QWEN_SEMANTIC'})
})
it('advances only after Qwen match, and models the answer after contextual retry',()=>{
 for(const locale of ['en','hi','mr'] as const){
  expect(draftRehearsalFeedback(row,locale,true,{verdict:'match',source:'QWEN_SEMANTIC'},1)).toMatchObject({advance:true,retry:false,studentReleaseCertified:false})
  expect(draftRehearsalFeedback(row,locale,true,{verdict:'match',source:'RULE'},1).advance).toBe(false)
  expect(draftRehearsalFeedback(row,locale,true,null,1).advance).toBe(false)
  expect(draftRehearsalFeedback(row,locale,false,{verdict:'match',source:'QWEN_SEMANTIC'},1).advance).toBe(false)
  expect(draftRehearsalFeedback(row,locale,true,{verdict:'retry',source:'QWEN_SEMANTIC'},1).englishReturn).toBe(row.question)
  expect(draftRehearsalFeedback(row,locale,true,{verdict:'retry',source:'QWEN_SEMANTIC'},2).englishReturn).toBe(row.draftModel)
 }
})
it('requires separate actual negative inference for every level and does not count fallback',async()=>{
 const evaluate:typeof evaluateUniversalAnswer=async(_lesson,_revision,s,p)=>{
  const r=draftPracticeRows.find(x=>x.stepId===s.id)!
  return r.partials.includes(p!)?{verdict:'partial',source:'RULE'}:r.negativeProbe===p?{verdict:'retry',source:'RULE'}:{verdict:'match',source:'QWEN_SEMANTIC'}
 }
 const request:typeof fetch=async(_url,options)=>{
  const {phrase,...scope}=JSON.parse(String(options?.body))
  expect(phrase).toBe(draftPracticeRows.find(r=>r.stepId===scope.stepId)?.negativeProbe)
  return new Response(JSON.stringify({...scope,verdict:'retry'}),{status:200})
 }
 const report=await runDraftSemanticAcceptance(evaluate,request)
 expect(report).toMatchObject({passed:true,liveModelPassed:636,studentReleaseCertified:false})
 expect(report.levels).toHaveLength(95)
 const unavailable:typeof evaluateUniversalAnswer=async()=>({verdict:'match',source:'RULE'})
 expect((await runDraftSemanticAcceptance(unavailable,request)).passed).toBe(false)
})
