import {adaptiveLearningEnabled,adaptiveMemoryRubric,selectAdaptiveRevision,reviewStage,evaluateAdaptiveRevision,adaptiveRevisionFeedback} from '../../src/services/adaptive-learning'
import {GUIDED_LEVEL,GUIDED_REVISION,guidedSteps} from '../../src/curriculum/spoken-v2/guided-classroom'
import {COLOURS_LEVEL,coloursDraft} from '../../src/curriculum/spoken-v2/colours-authoring'
import {coloursSteps} from '../../src/services/colours-guided-progress'
const original=process.env
beforeEach(()=>{process.env={...original,TALKORA_GUIDED_MEMORY_ENABLED:'YES',TALKORA_ADAPTIVE_LEARNING_ENABLED:'YES'}})
afterEach(()=>{process.env=original;jest.restoreAllMocks()})
test('scope is opt-in, non-independent and tied to the exact reviewed question',()=>{
 const step=guidedSteps.find(s=>s.id.endsWith('s03-t03'))!
 expect(adaptiveMemoryRubric(GUIDED_LEVEL,GUIDED_REVISION,step)?.target).toBe('boy')
 expect(adaptiveMemoryRubric(GUIDED_LEVEL,GUIDED_REVISION,{...step,text:'Unreviewed prompt'})).toBeUndefined()
 expect(adaptiveMemoryRubric(GUIDED_LEVEL,GUIDED_REVISION,{...step,independent:true})).toBeUndefined()
 expect(adaptiveMemoryRubric(GUIDED_LEVEL,GUIDED_REVISION,{...step,targets:['name']})).toBeUndefined()
 expect(adaptiveMemoryRubric('spoken-v2-g02-l01',GUIDED_REVISION,step)).toBeUndefined()
 process.env.TALKORA_ADAPTIVE_LEARNING_ENABLED='NO'
 expect(adaptiveMemoryRubric(GUIDED_LEVEL,GUIDED_REVISION,step)).toBeUndefined()
 expect(adaptiveLearningEnabled()).toBe(false)
 const baseline=guidedSteps.find(s=>s.id.endsWith('s04-t04'))!
 expect(adaptiveMemoryRubric(GUIDED_LEVEL,GUIDED_REVISION,baseline)?.target).toBe('book')
})
test('adaptive plan diversifies overdue concepts, never selects future or expired evidence',()=>{
 const now=new Date('2026-01-15T00:00:00Z'),day=86400000
 const row=(stepId:string,topic:string,reviews:number,due:number,expiry=10)=>({stepId,topic,skill:'vocabulary',reviews,dueAt:new Date(+now+due*day),expiresAt:new Date(+now+expiry*day)})
 const plan=selectAdaptiveRevision([row('a','red',3,-4),row('b','red',0,-3),row('c','blue',1,-2),row('d','green',0,-1),row('e','book',4,1),row('x','bag',0,-5,-1),row('bad','bag',9,-3)],now,3)
 expect(plan.selected.map(x=>x.stepId)).toEqual(['a','c','d'])
 expect(plan.dueCount).toBe(4);expect(plan.recordedItems).toBe(5)
 expect(plan.counts).toEqual({firstReview:2,repeatPractice:1,spacedPractice:2})
 expect(plan.nextDueAt).toEqual(new Date(+now+day))
 expect(plan.mastery).toBe('not-assessed')
 expect(reviewStage(0)).toBe('first-review');expect(reviewStage(3)).toBe('spaced-practice')
 expect(selectAdaptiveRevision([row('later','red',0,2,1)],now).recommendation).toBe('continue-lesson')
})
test('exact semantic authority, explicit model rejection, strict candidate boundary and shadow',async()=>{
 const step=coloursSteps.find(s=>s.id.endsWith('s04-t03'))!
 const actor={id:'a'.repeat(24),schoolId:'b'.repeat(24),role:'STUDENT'}
 Object.assign(process.env,{TALKORA_GUIDED_QWEN_ENABLED:'true',TALKORA_UNIVERSAL_SEMANTIC_ENABLED:'true',TALKORA_QWEN_FIRST_VALIDATION_ENABLED:'true',TALKORA_GUIDED_SCHOOL_RELEASE_ENABLED:'YES',TALKORA_SEMANTIC_SCHOOL_ROLLOUT_ENABLED:'YES',TALKORA_SEMANTIC_SCHOOL_UNITS:actor.schoolId+':'+COLOURS_LEVEL+':'+coloursDraft.revision,TALKORA_SEMANTIC_EVALUATION_MODE:'approve',TALKORA_SERVICE_KEY:'synthetic-local-key-for-adaptive-test-000'})
 let verdict='retry'
 const brain=jest.spyOn(global,'fetch').mockImplementation(async(_url,options)=>{
  const body=JSON.parse(String(options?.body))
  expect(body).toEqual({version:'semantic-answer-v2',lessonId:COLOURS_LEVEL,revision:coloursDraft.revision,stepId:step.id,phrase:'it is red'})
  return new Response(JSON.stringify({version:body.version,lessonId:body.lessonId,revision:body.revision,stepId:body.stepId,verdict}),{status:200})
 })
 const check=(text:string)=>evaluateAdaptiveRevision(COLOURS_LEVEL,coloursDraft.revision,step,text,actor,new AbortController().signal)
 expect(await check('it is red')).toMatchObject({accepted:false,verdict:'retry',source:'QWEN_SEMANTIC'})
 expect(brain).toHaveBeenCalledTimes(1)
 expect(await check('it is red and blue')).toMatchObject({accepted:false,source:'RULE'})
 expect(await check('please repeat the question')).toMatchObject({accepted:false,source:'NONE'})
 expect(brain).toHaveBeenCalledTimes(1)
 verdict='match';expect(await check('it is red')).toMatchObject({accepted:true,source:'QWEN_SEMANTIC'})
 process.env.TALKORA_SEMANTIC_EVALUATION_MODE='shadow';verdict='retry'
 expect(await check('it is red')).toMatchObject({accepted:true,source:'RULE',verdict:'match'})
 expect(adaptiveRevisionFeedback({accepted:false,verdict:'partial',source:'RULE'},'mr',false)?.strategy).toBe('partial')
 expect(adaptiveRevisionFeedback({accepted:false,verdict:'retry',source:'NONE'},'hi',true)?.strategy).toBe('repeat')
})
