import {buildTeacherTurnV2,createTeacherCurriculumRegistry,teacherCurricula,unwrapTeacherReply} from '../../src/services/teacher-curriculum-adapters'
import {requestTeacherBrain} from '../../src/services/teacher-brain-client'
import {GUIDED_LEVEL,GUIDED_REVISION,guidedSteps} from '../../src/curriculum/spoken-v2/guided-classroom'
const step=guidedSteps.find(s=>s.id.endsWith('s04-t06'))!
const packet={lessonId:GUIDED_LEVEL,revision:GUIDED_REVISION,stepId:step.id,utterance:'What is a bag?',locale:'en' as const,intent:'conversation' as const}
describe('versioned teacher curriculum adapter',()=>{
 it('registers only reviewed speaking steps and fails closed on unregistered content',()=>{
  expect(teacherCurricula.get(GUIDED_LEVEL)?.steps.length).toBe(58)
  expect(buildTeacherTurnV2(packet)).toEqual({...packet,version:'teacher-turn-v2'})
  expect(buildTeacherTurnV2({...packet,lessonId:'spoken-v2-g01-l02'})).toBeNull()
  expect(buildTeacherTurnV2({...packet,revision:'other'})).toBeNull()
  expect(buildTeacherTurnV2({...packet,stepId:guidedSteps[0].id})).toBeNull()
  const future={lessonId:'spoken-v2-g01-l02',revision:'reviewed-v1',steps:[{id:'spoken-v2-g01-l02-s01-t01',independent:false}]}
  expect(createTeacherCurriculumRegistry([future]).get(future.lessonId)).toEqual(future)
  expect(()=>createTeacherCurriculumRegistry([future,future])).toThrow()
  expect(()=>createTeacherCurriculumRegistry([{...future,steps:[{id:step.id,independent:false}]}])).toThrow()
 })
 it('protects independent assessments and validates the response envelope',()=>{
  const independent=guidedSteps.find(s=>s.listenAfter&&s.independent)!
  expect(buildTeacherTurnV2({...packet,stepId:independent.id})).toBeNull()
  expect(buildTeacherTurnV2({...packet,stepId:independent.id,intent:'social',utterance:'Assalamualaikum'})).not.toBeNull()
  expect(buildTeacherTurnV2({...packet,intent:'social',utterance:'Unknown greeting'})).toBeNull()
  expect(buildTeacherTurnV2({...packet,intent:'encouragement',utterance:'private text'})).toBeNull()
  expect(unwrapTeacherReply({version:'teacher-turn-v2',reply:'Hello!'})).toEqual({reply:'Hello!'})
  for(const bad of [{reply:'Hello!'},{version:'other',reply:'Hello!'},{version:'teacher-turn-v2',reply:'Hello!',advance:true}])expect(unwrapTeacherReply(bad)).toBeNull()
 })
 it('uses the configured version without retrying through legacy after rejection',async()=>{
  const keys=['TALKORA_TEACHER_CONTRACT_V2','TALKORA_SERVICE_KEY'] as const
  const old=keys.map(k=>process.env[k]),original=globalThis.fetch
  const mock=jest.fn(async (_url:unknown,_options?:RequestInit)=>new Response(JSON.stringify({version:'teacher-turn-v2',reply:'A bag holds things.'}),{status:200}))
  const {revision,stepId,utterance,locale}=packet
  const request={revision,stepId,utterance,locale,prompt:'Legacy canonical prompt',mode:'conversation' as const}
  try{
   process.env.TALKORA_SERVICE_KEY='a'.repeat(64)
   process.env.TALKORA_TEACHER_CONTRACT_V2='true'
   globalThis.fetch=mock as unknown as typeof fetch
   const signal=new AbortController().signal
   expect(await requestTeacherBrain(request,signal)).toEqual({reply:'A bag holds things.'})
   expect(mock.mock.calls[0][0]).toBe('http://127.0.0.1:8002/v2/brain/teacher-turn')
   expect(JSON.parse(String(mock.mock.calls[0][1]?.body))).toEqual({...packet,version:'teacher-turn-v2'})
   mock.mockImplementationOnce(async()=>new Response('',{status:422}))
   expect(await requestTeacherBrain(request,signal)).toBeNull()
   expect(mock).toHaveBeenCalledTimes(2)
   delete process.env.TALKORA_TEACHER_CONTRACT_V2
   mock.mockImplementationOnce(async()=>new Response(JSON.stringify({reply:'A bag holds things.'}),{status:200}))
   expect(await requestTeacherBrain(request,signal)).toEqual({reply:'A bag holds things.'})
   expect(mock.mock.calls[2][0]).toBe('http://127.0.0.1:8002/v1/brain/guided-conversation')
  }finally{globalThis.fetch=original;keys.forEach((k,i)=>{if(old[i]===undefined)delete process.env[k];else process.env[k]=old[i]})}
 })
})

it('routes the Colours lesson through the same v2 contract but never through the Level 1 legacy endpoint',async()=>{
 const lessonId='spoken-v2-g01-l02'
 const adapter=teacherCurricula.get(lessonId)!
 expect(adapter.revision).toBe('v1-colours-guided-draft')
 expect(adapter.steps.length).toBeGreaterThan(50)
 const stepId=adapter.steps[0].id
 const input={lessonId,revision:adapter.revision,stepId,utterance:'The learner made a speaking attempt.',locale:'en' as const,intent:'encouragement' as const}
 expect(buildTeacherTurnV2(input)).toEqual({...input,version:'teacher-turn-v2'})
 expect(buildTeacherTurnV2({...input,utterance:'private text'})).toBeNull()
 const independent=adapter.steps.find(s=>s.independent)!
 expect(buildTeacherTurnV2({...input,stepId:independent.id,intent:'conversation'})).toBeNull()
 const old=process.env.TALKORA_TEACHER_CONTRACT_V2,key=process.env.TALKORA_SERVICE_KEY,fetcher=globalThis.fetch
 const mock=jest.fn(async (_url:unknown,_options?:RequestInit)=>new Response(JSON.stringify({version:'teacher-turn-v2',reply:'Good try!'}),{status:200}))
 try{
  process.env.TALKORA_SERVICE_KEY='a'.repeat(64);globalThis.fetch=mock as unknown as typeof fetch
  delete process.env.TALKORA_TEACHER_CONTRACT_V2
  const req={lessonId,revision:adapter.revision,stepId,utterance:input.utterance,locale:input.locale,prompt:'Encouragement only',mode:'encouragement' as const}
  expect(await requestTeacherBrain(req,new AbortController().signal)).toBeNull()
  expect(mock).not.toHaveBeenCalled()
  process.env.TALKORA_TEACHER_CONTRACT_V2='true'
  expect(await requestTeacherBrain(req,new AbortController().signal)).toEqual({reply:'Good try!'})
  expect(JSON.parse(String(mock.mock.calls[0][1]?.body))).toEqual({...input,version:'teacher-turn-v2'})
 }finally{globalThis.fetch=fetcher;if(old===undefined)delete process.env.TALKORA_TEACHER_CONTRACT_V2;else process.env.TALKORA_TEACHER_CONTRACT_V2=old;if(key===undefined)delete process.env.TALKORA_SERVICE_KEY;else process.env.TALKORA_SERVICE_KEY=key}
})
