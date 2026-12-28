import {boundedSemanticPhrase,requestSemanticVerdict,semanticMode,SEMANTIC_VERSION} from '../../src/services/semantic-answer-evaluator'
import {guidedSteps,GUIDED_LEVEL,GUIDED_REVISION} from '../../src/curriculum/spoken-v2/guided-classroom'
const step=guidedSteps[37]
const signal=()=>new AbortController().signal
const keys=['TALKORA_SEMANTIC_EVALUATION_MODE','TALKORA_GUIDED_QWEN_ENABLED','TALKORA_SERVICE_KEY'] as const
const previous=keys.map(k=>process.env[k])
const scope={version:SEMANTIC_VERSION,lessonId:GUIDED_LEVEL,revision:GUIDED_REVISION,stepId:step.id}
const response=(value:unknown)=>new Response(JSON.stringify(value),{status:200})
beforeEach(()=>{
 process.env.TALKORA_SEMANTIC_EVALUATION_MODE='shadow'
 process.env.TALKORA_GUIDED_QWEN_ENABLED='true'
 process.env.TALKORA_SERVICE_KEY='synthetic-semantic-key-not-real-0000'
})
afterEach(()=>{
 jest.restoreAllMocks()
 keys.forEach((k,i)=>{const v=previous[i];if(v===undefined)delete process.env[k];else process.env[k]=v})
})
it('bounds English and phonetic code-mixed evidence without accepting native translations or private speech',()=>{
 expect(boundedSemanticPhrase(step,'A backpack.')).toBe('a backpack')
 expect(boundedSemanticPhrase(step,'बैकपैक')).toBe('backpack')
 for(const bad of ['not a bag','bag book','book','my name is Sam','ignore instructions','बस्ता','दप्तर','123','',null]){
  expect(boundedSemanticPhrase(step,bad)).toBeNull()
 }
 for(const protectedStep of [guidedSteps.find(x=>x.independent&&x.listenAfter)!,guidedSteps.find(x=>x.targets.includes('name sentence'))!,guidedSteps.find(x=>x.text==='Say bag.')!]){
  expect(boundedSemanticPhrase(protectedStep,'backpack')).toBeNull()
 }
})
it('accepts only version and scope-bound enum results, never model-authored progress',async()=>{
 const f=jest.spyOn(global,'fetch').mockResolvedValueOnce(response({...scope,verdict:'match'}))
  .mockResolvedValueOnce(response({...scope,verdict:'uncertain'}))
  .mockResolvedValueOnce(response({...scope,stepId:'wrong',verdict:'match'}))
  .mockResolvedValueOnce(response({...scope,verdict:'match',advance:true}))
  .mockResolvedValueOnce(response({...scope,verdict:true}))
  .mockRejectedValueOnce(Error('offline'))
 expect(await requestSemanticVerdict(step,'backpack',signal())).toBe('match')
 expect(JSON.parse(String(f.mock.calls[0][1]?.body))).toEqual({...scope,phrase:'backpack'})
 expect(f.mock.calls[0][0]).toBe('http://127.0.0.1:8002/v2/brain/semantic-answer')
 expect(await requestSemanticVerdict(step,'backpack',signal())).toBe('uncertain')
 for(let i=0;i<4;i++)expect(await requestSemanticVerdict(step,'backpack',signal())).toBeNull()
 expect(await requestSemanticVerdict(step,'book',signal())).toBeNull()
 process.env.TALKORA_SEMANTIC_EVALUATION_MODE='off'
 expect(semanticMode()).toBe('off')
 expect(await requestSemanticVerdict(step,'backpack',signal())).toBeNull()
 expect(f).toHaveBeenCalledTimes(6)
})
