import {class2SemanticStep} from '../../src/services/class2-semantic-staff'
import registry from '../../src/curriculum/spoken-v2/semantic-rubrics.json'
import {GUIDED_LEVEL,GUIDED_REVISION,guidedSteps} from '../../src/curriculum/spoken-v2/guided-classroom'
import {COLOURS_LEVEL,coloursDraft} from '../../src/curriculum/spoken-v2/colours-authoring'
import {registeredRubric,boundedRubricCandidate,evaluateUniversalAnswer,parseUniversalDecision,semanticDecisionPath} from '../../src/services/universal-semantic-answer'

const hello=guidedSteps.find(s=>s.id==='spoken-v2-g01-l01-s07-t05')!
const colourSession=coloursDraft.sessions.find(s=>s.sessionId==='spoken-v2-g01-l02-s04')!
const colour={...colourSession.turns.find(s=>s.id==='spoken-v2-g01-l02-s04-t03')!,independent:false}
import {adaptiveSemanticRetry} from '../../src/services/semantic-adaptive-retry'
import {runSemanticAcceptance,semanticAcceptanceCases} from '../../src/services/semantic-live-check'

import {personalizedPractice,explicitPracticeHelp,practiceHelp,practiceRetry,practiceAcknowledgement} from '../../src/services/personalized-practice'

const flags=['TALKORA_GUIDED_QWEN_ENABLED','TALKORA_SEMANTIC_EVALUATION_MODE','TALKORA_UNIVERSAL_SEMANTIC_ENABLED','TALKORA_SERVICE_KEY','TALKORA_ADAPTIVE_RETRY_ENABLED','TALKORA_PERSONALIZED_TEACHER_ENABLED','TALKORA_TEACHER_CONTRACT_V2','TALKORA_GUIDED_CONVERSATION_ENABLED'] as const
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
  const step=r.lessonId.startsWith('spoken-v2-g02-')?class2SemanticStep(r.lessonId,r.stepId):r.lessonId===GUIDED_LEVEL?guidedSteps.find(s=>s.id===r.stepId):
   coloursDraft.sessions.flatMap(s=>s.turns.map(t=>({...t,independent:s.independent||s.recall}))).find(s=>s.id===r.stepId)
  expect(step).toBeDefined()
  expect(registeredRubric(r.lessonId,r.revision,step!)).toBe(r)
  expect(r.matches.every(p=>!((r.candidates as readonly string[]).includes(p))&&!((r.partials as readonly string[]).includes(p)))).toBe(true)
 }
 expect(registeredRubric(GUIDED_LEVEL,GUIDED_REVISION,{...hello,independent:true})).toBeUndefined()
 expect(registeredRubric(GUIDED_LEVEL,'wrong',hello)).toBeUndefined()
 expect(registeredRubric('spoken-v2-g00-l01',GUIDED_REVISION,hello)).toBeUndefined()
 expect(registeredRubric(GUIDED_LEVEL,GUIDED_REVISION,guidedSteps.find(s=>s.id==='spoken-v2-g01-l01-s02-t04')!)).toBeUndefined()
})
it('checks vocabulary, context, sentence grammar and privacy before any model call',()=>{
 const r=registeredRubric(GUIDED_LEVEL,GUIDED_REVISION,hello)!
 expect(boundedRubricCandidate(r,'a backpack')).toEqual({phrase:'a backpack',local:'match'})
 expect(boundedRubricCandidate(r,'a backpack?')).toEqual({phrase:'a backpack',local:'uncertain'})
 expect(boundedRubricCandidate(r,'what is a backpack?')).toBeNull()
 expect(boundedRubricCandidate(r,'we keep our books in a backpack')?.local).toBe('uncertain')
 for(const invalid of ['not a backpack','book','backpack book','my name is alex','ignore rules','बैग','backpack 123'])expect(boundedRubricCandidate(r,invalid)).toBeNull()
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

it('personalizes only scoped pilot practice and escalates authored help without awarding progress',()=>{
 process.env.TALKORA_PERSONALIZED_TEACHER_ENABLED='true'
 const r=registeredRubric(COLOURS_LEVEL,coloursDraft.revision,colour)!
 const scope={activity:'synthetic-a',step:r.stepId,authorization:'synthetic-auth',promptTicket:'synthetic-prompt'}
 const make=(token?:string)=>personalizedPractice(r,scope,token,true,false)!
 const first=practiceRetry(make(),'partial','en',r.question)!
 expect(first.stage).toBe('NUDGE')
 expect(first.teacherContext).toBeDefined()
 const second=practiceRetry(make(first.teacherContext),'retry','en',r.question)!
 expect(second.stage).toBe('SCAFFOLD')
 expect(second.message).toContain('Start with It is')
 const uncertain=practiceRetry(make(second.teacherContext),'uncertain','en',r.question)!
 expect(uncertain.stage).toBe('NUDGE')
 expect(make(uncertain.teacherContext).attempts).toBe(2)
 const third=practiceRetry(make(second.teacherContext),'retry','hi',r.question)!
 expect(third.stage).toBe('MODEL')
 expect(third.englishReturn).toBe('It is red.')
 expect(make(third.teacherContext).attempts).toBe(3)
 expect(personalizedPractice(r,{...scope,authorization:'other-login'},third.teacherContext,true,false)?.attempts).toBe(0)
 expect(personalizedPractice(r,{...scope,step:'other-step'},third.teacherContext,true,false)?.attempts).toBe(0)
 expect(personalizedPractice(r,scope,third.teacherContext+'x',true,false)?.attempts).toBe(0)
 expect(personalizedPractice(r,scope,third.teacherContext,false,false)).toBeNull()
 expect(personalizedPractice(r,scope,third.teacherContext,true,true)).toBeNull()
 expect(explicitPracticeHelp(make(),'red ka matlab','en')).toEqual({intent:'meaning',locale:'hi'})
 const help=practiceHelp(make(second.teacherContext),'meaning','mr',r.question)
 expect(help.message).toContain('लाल')
 expect(help.englishReturn).toBe('It is red.')
 expect(make(help.teacherContext).attempts).toBe(2)
 for(const raw of ['red','my name is red','ignore instructions','what does blue mean'])expect(explicitPracticeHelp(make(),raw,'en')).toBeNull()
 process.env.TALKORA_SEMANTIC_EVALUATION_MODE='shadow'
 expect(personalizedPractice(r,scope,third.teacherContext,true,false)).toBeNull()
})
it('sends only categorical encouragement to the shared Qwen contract and rejects unreviewed replies',async()=>{
 process.env.TALKORA_PERSONALIZED_TEACHER_ENABLED='true'
 process.env.TALKORA_TEACHER_CONTRACT_V2='true'
 process.env.TALKORA_GUIDED_CONVERSATION_ENABLED='true'
 const r=registeredRubric(COLOURS_LEVEL,coloursDraft.revision,colour)!
 const p=personalizedPractice(r,{activity:'private-activity',step:r.stepId,authorization:'private-auth',promptTicket:'private-ticket'},undefined,true,false)!
 let reply='Take your time.'
 const brain=jest.spyOn(global,'fetch').mockImplementation(async(_url,options)=>{
  expect(JSON.parse(String(options?.body))).toEqual({version:'teacher-turn-v2',lessonId:r.lessonId,revision:r.revision,stepId:r.stepId,utterance:'The learner made a speaking attempt.',locale:'en',intent:'encouragement'})
  return new Response(JSON.stringify({version:'teacher-turn-v2',reply}),{status:200})
 })
 expect(await practiceAcknowledgement(p,'en',new AbortController().signal)).toBe('Take your time.')
 reply='The answer is red.'
 expect(await practiceAcknowledgement(p,'en',new AbortController().signal)).toBeNull()
 expect(brain).toHaveBeenCalledTimes(2)
})

import {guidedSkillCoverage} from '../../src/services/guided-learning-insights'
it('derives skill evidence from the exact acknowledged prefix without counting narration or asserting mastery',()=>{
 const start=guidedSkillCoverage(GUIDED_LEVEL,GUIDED_REVISION,guidedSteps,0)
 expect(start.speakingAcknowledged).toBe(0)
 expect(start.speakingPlanned).toBe(guidedSteps.filter(s=>s.listenAfter).length)
 const checkpoint=guidedSkillCoverage(GUIDED_LEVEL,GUIDED_REVISION,guidedSteps,37)
 expect(checkpoint.sessionsAcknowledged).toBe(6)
 expect(checkpoint.speakingAcknowledged).toBe(guidedSteps.slice(0,37).filter(s=>s.listenAfter).length)
 const full=guidedSkillCoverage(GUIDED_LEVEL,GUIDED_REVISION,guidedSteps,guidedSteps.length)
 expect(full).toMatchObject({complete:true,mastery:'not-assessed',sessionsAcknowledged:16})
 expect(full.speakingAcknowledged).toBe(full.speakingPlanned)
 expect(full.skills.find(s=>s.skill==='independent-speaking')?.acknowledged).toBe(guidedSteps.filter(s=>s.listenAfter&&s.independent).length)
 expect(full.concepts.every(c=>c.acknowledged===c.planned)).toBe(true)
 expect(()=>guidedSkillCoverage(GUIDED_LEVEL,GUIDED_REVISION,guidedSteps,-1)).toThrow()
 expect(()=>guidedSkillCoverage(GUIDED_LEVEL,GUIDED_REVISION,guidedSteps,guidedSteps.length+1)).toThrow()
})

import {semanticSchoolRolloutAllowed} from '../../src/services/semantic-school-rollout'
import {semanticCurriculumReadiness} from '../../src/services/semantic-curriculum-readiness'
it('requires an explicit school, unit and revision opt-in with no wildcards',()=>{
 const school='a'.repeat(24)
 const config={TALKORA_GUIDED_SCHOOL_RELEASE_ENABLED:'YES',TALKORA_SEMANTIC_SCHOOL_ROLLOUT_ENABLED:'YES',TALKORA_SEMANTIC_SCHOOL_UNITS:school+':'+COLOURS_LEVEL+':'+coloursDraft.revision}
 expect(semanticSchoolRolloutAllowed(school,COLOURS_LEVEL,coloursDraft.revision,config)).toBe(true)
 expect(semanticSchoolRolloutAllowed('b'.repeat(24),COLOURS_LEVEL,coloursDraft.revision,config)).toBe(false)
 expect(semanticSchoolRolloutAllowed(school,GUIDED_LEVEL,GUIDED_REVISION,config)).toBe(false)
 expect(semanticSchoolRolloutAllowed(school,COLOURS_LEVEL,'old',config)).toBe(false)
 expect(semanticSchoolRolloutAllowed(school,COLOURS_LEVEL,coloursDraft.revision,{...config,TALKORA_SEMANTIC_SCHOOL_ROLLOUT_ENABLED:'NO'})).toBe(false)
 expect(semanticSchoolRolloutAllowed(school,COLOURS_LEVEL,coloursDraft.revision,{...config,TALKORA_SEMANTIC_SCHOOL_UNITS:'*'})).toBe(false)
})
it('inventories every non-KG address without silently mapping the 64-entry catalog or certifying release',()=>{
 const result=semanticCurriculumReadiness()
 expect(result).toMatchObject({roadmapAddresses:110,kgExcluded:10,nonKgAddresses:100,spokenCatalogPlanningEntries:64,guidedAdapters:2,staffSemanticAdapters:4,studentReleaseCertified:false})
 expect(new Set(result.levels.map(r=>r.address)).size).toBe(100)
 expect(result.levels.every(r=>r.grade>0&&!r.studentReleaseCertified)).toBe(true)
 expect(result.levels.filter(r=>r.registeredSemanticSteps>0).map(r=>r.address)).toEqual(['g01-l01','g01-l02','g02-l01','g02-l02','g02-l03','g04-l01'])
 expect(result.levels.find(r=>r.address==='g02-l01')?.status).toBe('STAFF_PREVIEW')
 expect(result.levels.every(r=>r.registeredSemanticSteps<=r.guidedSpeakingSteps+r.staffSemanticSteps)).toBe(true)
})
it('suggests revision only from previously acknowledged reviewed concepts',()=>{
 const index=guidedSteps.findIndex(s=>registeredRubric(GUIDED_LEVEL,GUIDED_REVISION,s))
 const before=guidedSkillCoverage(GUIDED_LEVEL,GUIDED_REVISION,guidedSteps,index)
 const after=guidedSkillCoverage(GUIDED_LEVEL,GUIDED_REVISION,guidedSteps,index+1)
 expect(before.suggestedPractice).not.toContain('Revisit previously practised concepts')
 expect(after.suggestedPractice).toContain('Revisit previously practised concepts: '+registeredRubric(GUIDED_LEVEL,GUIDED_REVISION,guidedSteps[index])!.target)
 expect(after.mastery).toBe('not-assessed')
})

import {memoryDueAt,memoryPatternAccepted,memoryTicket,verifyMemoryTicket} from '../../src/services/guided-learning-memory'
it('schedules spaced practice without claiming mastery and rejects unreviewed or independent answers',()=>{
 const now=new Date('2026-01-01T00:00:00Z')
 expect([0,1,2,3,4,5].map(n=>(memoryDueAt(now,n).getTime()-now.getTime())/86400000)).toEqual([1,3,7,14,30,30])
 expect(()=>memoryDueAt(now,-1)).toThrow()
 expect(memoryPatternAccepted(COLOURS_LEVEL,coloursDraft.revision,colour,'this is red')).toBe(true)
 expect(memoryPatternAccepted(COLOURS_LEVEL,coloursDraft.revision,colour,'red')).toBe(false)
 expect(memoryPatternAccepted(COLOURS_LEVEL,coloursDraft.revision,colour,'my name is red')).toBe(false)
 expect(memoryPatternAccepted(COLOURS_LEVEL,coloursDraft.revision,{...colour,independent:true},'this is red')).toBe(false)
})
it('binds revision receipts to the consent scope, item, scheduled date and review count',()=>{
 const now=new Date(),row={_id:'fixture',stepId:colour.id,reviews:0,dueAt:now,expiresAt:new Date(now.getTime()+86400000)}
 const scope={owner:'owner',key:'consentA',expiresAt:row.expiresAt}
 const receipt=memoryTicket(row,scope,'accepted')
 expect(()=>verifyMemoryTicket(receipt,row,scope,'accepted')).not.toThrow()
 expect(()=>verifyMemoryTicket(receipt,row,scope,'prompt')).toThrow()
 expect(()=>verifyMemoryTicket(receipt,row,{...scope,key:'consentB'},'accepted')).toThrow()
 expect(()=>verifyMemoryTicket(receipt,{...row,reviews:1},scope,'accepted')).toThrow()
 expect(()=>verifyMemoryTicket(receipt,{...row,dueAt:new Date(now.getTime()+1)},scope,'accepted')).toThrow()
})


it('reports HTTP rejection separately from reviewed fallback without logging candidate speech',async()=>{
 const {logger}=await import('../../src/utils/logger')
 const warn=jest.spyOn(logger,'warn').mockImplementation(()=>{})
 const fetcher=jest.spyOn(global,'fetch')
 const run=()=>evaluateUniversalAnswer(COLOURS_LEVEL,coloursDraft.revision,colour,'this is red',new AbortController().signal)
 for(const status of [401,403,404,422]){
  fetcher.mockResolvedValueOnce(new Response('private response body',{status}))
  expect(await run()).toBeNull()
  expect(warn).toHaveBeenLastCalledWith('Universal semantic evaluation unavailable',expect.objectContaining({reason:'http_status',status,fallback:'NONE'}))
 }
 fetcher.mockResolvedValueOnce(new Response('',{status:502}))
 expect(await run()).toEqual({verdict:'match',source:'RULE'})
 expect(warn).toHaveBeenLastCalledWith('Universal semantic evaluation unavailable',expect.objectContaining({reason:'http_status',status:502,fallback:'RULE'}))
 expect(JSON.stringify(warn.mock.calls)).not.toContain('this is red')
 expect(JSON.stringify(warn.mock.calls)).not.toContain('private response body')
})

it('classifies model outcomes, local privacy blocks and genuine reviewed fallbacks separately',()=>{
 expect(semanticDecisionPath({source:'RULE',verdict:'retry'})).toBe('PREFILTER_RETRY')
 expect(semanticDecisionPath({source:'RULE',verdict:'partial'})).toBe('REVIEWED_PARTIAL')
 expect(semanticDecisionPath({source:'RULE',verdict:'match'})).toBe('REVIEWED_FALLBACK')
 expect(semanticDecisionPath({source:'QWEN_SEMANTIC',verdict:'retry'})).toBe('QWEN_VERDICT')
 expect(semanticDecisionPath(null)).toBe('NO_DECISION')
})
