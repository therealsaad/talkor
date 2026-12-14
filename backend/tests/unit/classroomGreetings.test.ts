import {classroomGreeting,matchesGreetingReply} from '../../src/curriculum/spoken-v2/classroom-greetings'
import {guidedSocialReply} from '../../src/services/guided-classroom-conversation'
import {guidedSteps,classifyGuidedAnswer} from '../../src/curriculum/spoken-v2/guided-classroom'
describe('Class 1 reciprocal greetings',()=>{
 it('recognizes polite greetings across languages without matching unrelated questions',()=>{
  expect(classroomGreeting('Assalamualaikum Miss Julie!','en')).toMatchObject({kind:'salaam',locale:'en',fallback:'Wa Alaikum Assalam!'})
  expect(classroomGreeting('अस्सलामु अलैकुम मैम','hi')).toMatchObject({kind:'salaam',locale:'hi'})
  expect(classroomGreeting('Good morning, teacher!','hi')).toMatchObject({kind:'morning',locale:'en'})
  expect(classroomGreeting('नमस्कार','mr')).toMatchObject({kind:'namaste',locale:'mr'})
  expect(classroomGreeting('aap kaise ho','en')).toMatchObject({kind:'how-are-you',locale:'hi'})
  expect(classroomGreeting('What is a bag?','en')).toBeNull()
  expect(classroomGreeting('Say hello to me','en')).toBeNull()
 })
 it('requires an actual reciprocal greeting, not random praise',()=>{
  const g=classroomGreeting('Assalamualaikum','en')!
  expect(matchesGreetingReply(g,'Wa Alaikum Assalam! Welcome to class.')).toBe(true)
  expect(matchesGreetingReply(g,'Good morning!')).toBe(false)
  const step=guidedSteps.find(s=>s.id.endsWith('s04-t06'))!
  expect(classifyGuidedAnswer(step,'Assalamualaikum')).not.toBe('accepted')
 })
 it('calls the local Qwen bridge with only a canonical greeting even during name exercises',async()=>{
  const keys=['TALKORA_GUIDED_QWEN_ENABLED','TALKORA_GUIDED_CONVERSATION_ENABLED','TALKORA_SERVICE_KEY'] as const
  const old=keys.map(k=>process.env[k]),fetchBefore=globalThis.fetch
  const mock=jest.fn(async (_url:unknown,_options?:RequestInit)=>new Response(JSON.stringify({reply:'Wa Alaikum Assalam! Nice to see you.'}),{status:200}))
  try{
   process.env.TALKORA_GUIDED_QWEN_ENABLED='true'
   process.env.TALKORA_GUIDED_CONVERSATION_ENABLED='true'
   process.env.TALKORA_SERVICE_KEY='a'.repeat(64)
   globalThis.fetch=mock as unknown as typeof fetch
   const step=guidedSteps.find(s=>s.listenAfter&&s.independent)!
   const g=classroomGreeting('Assalamualaikum Miss Julie!','en')!
   const signal=new AbortController().signal
   expect(await guidedSocialReply(step,g,signal)).toMatchObject({source:'QWEN_CONVERSATION',reply:'Wa Alaikum Assalam! Nice to see you.'})
   const packet=JSON.parse(String(mock.mock.calls[0][1]?.body))
   expect(packet.utterance).toBe('Assalamualaikum')
   expect(packet.prompt).not.toContain(step.text)
   mock.mockImplementationOnce(async()=>new Response(JSON.stringify({reply:'Good morning!'}),{status:200}))
   expect(await guidedSocialReply(step,g,signal)).toEqual({source:'AUTHORED_GREETING',reply:g.fallback})
   mock.mockImplementationOnce(async()=>new Response('',{status:503}))
   expect(await guidedSocialReply(step,g,signal)).toEqual({source:'AUTHORED_GREETING',reply:g.fallback})
  }finally{
   globalThis.fetch=fetchBefore
   keys.forEach((key,i)=>{if(old[i]===undefined)delete process.env[key];else process.env[key]=old[i]})
  }
 })
})
