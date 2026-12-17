import { coloursBrainEncouragement } from '../../src/services/colours-brain-encouragement'
import { coloursDraft,COLOURS_LEVEL } from '../../src/curriculum/spoken-v2/colours-authoring'
const flags=['TALKORA_COLOURS_QWEN_ENABLED','TALKORA_TEACHER_CONTRACT_V2','TALKORA_SERVICE_KEY'] as const
const previous=flags.map(k=>process.env[k])
const step=coloursDraft.sessions.find(s=>s.independent||s.recall)!.turns.find(t=>t.listenAfter)!
beforeEach(()=>{
 process.env.TALKORA_COLOURS_QWEN_ENABLED='true'
 process.env.TALKORA_TEACHER_CONTRACT_V2='true'
 process.env.TALKORA_SERVICE_KEY='synthetic-test-key-not-a-real-secret'
})
afterEach(()=>{
 jest.restoreAllMocks()
 flags.forEach((k,i)=>{const v=previous[i];if(v===undefined)delete process.env[k];else process.env[k]=v})
})
const signal=()=>new AbortController().signal
const reply=(text:string)=>new Response(JSON.stringify({version:'teacher-turn-v2',reply:text}),{status:200})
it.each([['en','Well done!','Keep trying!'],['hi','शाबाश!','कोशिश करते रहो।'],['mr','शाब्बास!','प्रयत्न करत राहा.']] as const)('validates restricted %s encouragement with no identifying data or assessment target',async(locale,yes,no)=>{
 const fetchMock=jest.spyOn(global,'fetch').mockResolvedValueOnce(reply(yes)).mockResolvedValueOnce(reply(no))
 expect(await coloursBrainEncouragement(step.id,true,locale,signal())).toBe(yes)
 expect(await coloursBrainEncouragement(step.id,false,locale,signal())).toBe(no)
 for(const [i,[url,init]] of fetchMock.mock.calls.entries()){
  expect(url).toBe('http://127.0.0.1:8002/v2/brain/teacher-turn')
  expect(JSON.parse(String(init?.body))).toEqual({version:'teacher-turn-v2',lessonId:COLOURS_LEVEL,revision:coloursDraft.revision,stepId:step.id,locale,intent:'encouragement',utterance:i===0?'The learner completed the speaking task.':'The learner made a speaking attempt.'})
 }
})
it('rejects answers, false praise, incompatible responses and unavailable brain; never uses legacy',async()=>{
 const f=jest.spyOn(global,'fetch').mockResolvedValueOnce(reply('It is red.')).mockResolvedValueOnce(reply('Well done!')).mockResolvedValueOnce(new Response(JSON.stringify({reply:'Keep trying!'}),{status:200})).mockRejectedValueOnce(Error('offline'))
 for(let i=0;i<4;i++)expect(await coloursBrainEncouragement(step.id,false,'en',signal())).toBeNull()
 process.env.TALKORA_TEACHER_CONTRACT_V2='false'
 expect(await coloursBrainEncouragement(step.id,true,'en',signal())).toBeNull()
 expect(f).toHaveBeenCalledTimes(4)
})
