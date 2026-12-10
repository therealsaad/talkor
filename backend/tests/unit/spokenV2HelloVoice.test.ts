import { helloPreviewPrompt,helloPreviewFeedback,helloPreviewPrompts } from '../../src/curriculum/spoken-v2/hello-preview'
describe('Hello and Me staff voice rehearsal',()=>{
 it('uses only the 16 versioned prompts, no legacy identity',()=>{
  expect(helloPreviewPrompts).toHaveLength(16)
  expect(helloPreviewPrompt('g01-l01')).toBeUndefined()
  expect(helloPreviewPrompt('spoken-v2-g01-l01-s16')?.model).toBeNull()
 })
 it('keeps responses bounded, nonpersonal and never treats silence as mastery',()=>{
  const id='spoken-v2-g01-l01-s01'
  expect(helloPreviewFeedback(id,null,'en').retry).toBe(true)
  expect(helloPreviewFeedback(id,'नमस्कार','mr').language).toBe('mr-IN')
  expect(helloPreviewFeedback(id,'Hello my name is PRIVATE','en').message).not.toContain('PRIVATE')
  expect(helloPreviewFeedback(id,'hello','en')).not.toHaveProperty('score')
 })
})
