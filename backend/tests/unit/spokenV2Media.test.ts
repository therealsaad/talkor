import { helloNarration,HELLO_PRIYA_VOICE,buildHelloNarration,activeHelloNarration } from '../../src/curriculum/spoken-v2/hello-narration'
import { helloPreviewPrompts } from '../../src/curriculum/spoken-v2/hello-preview'
import { spokenPreviewCoach } from '../../src/services/spoken-v2-preview-coach'
describe('Spoken V2 fixed and live separation',()=>{
 it('has 16 content-addressed Priya English-only paths with no independent answers',()=>{
  expect(helloNarration).toHaveLength(16)
  expect(new Set(helloNarration.map(x=>x.s3Key)).size).toBe(16)
  for(const line of helloNarration){
   expect(line.voice).toBe(HELLO_PRIYA_VOICE)
   expect(line.tempo).toBe(0.85)
   expect(line.s3Key).toMatch(/^spoken-v2\/class-01\/level-01\/narration\/v2\//)
   const prompt=helloPreviewPrompts.find(x=>x.id===line.id)!
   if(prompt.independent)expect(line.text).toBe(prompt.question)
  }
 })
 it('retains immutable v1 rollback and never aliases v1 and v2 keys',()=>{
  const v1=buildHelloNarration('v1')
  expect(v1.map(x=>x.text)).toEqual(helloNarration.map(x=>x.text))
  expect(v1.every((line,i)=>line.tempo===1&&line.s3Key!==helloNarration[i].s3Key)).toBe(true)
  expect(activeHelloNarration('v2')).toEqual(helloNarration)
  expect(()=>activeHelloNarration('invalid')).toThrow()
 })
 it('never sends independent or unknown sessions to Qwen',async()=>{
  const signal=new AbortController().signal
  expect(await spokenPreviewCoach('spoken-v2-g01-l01-s16','en',true,signal)).toBeNull()
  expect(await spokenPreviewCoach('g01-l01','en',true,signal)).toBeNull()
 })
})
