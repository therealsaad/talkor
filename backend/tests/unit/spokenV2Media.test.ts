import { helloNarration,HELLO_PRIYA_VOICE } from '../../src/curriculum/spoken-v2/hello-narration'
import { helloPreviewPrompts } from '../../src/curriculum/spoken-v2/hello-preview'
import { spokenPreviewCoach } from '../../src/services/spoken-v2-preview-coach'
describe('Spoken V2 fixed and live separation',()=>{
 it('has 16 content-addressed Priya English-only paths with no independent answers',()=>{
  expect(helloNarration).toHaveLength(16)
  expect(new Set(helloNarration.map(x=>x.s3Key)).size).toBe(16)
  for(const line of helloNarration){
   expect(line.voice).toBe(HELLO_PRIYA_VOICE)
   expect(line.s3Key).toMatch(/^spoken-v2\/class-01\/level-01\/narration\/v1\//)
   const prompt=helloPreviewPrompts.find(x=>x.id===line.id)!
   if(prompt.independent)expect(line.text).toBe(prompt.question)
  }
 })
 it('never sends independent or unknown sessions to Qwen',async()=>{
  const signal=new AbortController().signal
  expect(await spokenPreviewCoach('spoken-v2-g01-l01-s16','en',true,signal)).toBeNull()
  expect(await spokenPreviewCoach('g01-l01','en',true,signal)).toBeNull()
 })
})
