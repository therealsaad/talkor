import { guidedResponseAccepted } from '../../src/curriculum/spoken-v2/guided-response'
import { helloPreviewPrompt,helloPreviewFeedback,helloPreviewPrompts,helloAdaptiveFeedback,helloSpeechLocale } from '../../src/curriculum/spoken-v2/hello-preview'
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

describe('published Hello automatic multilingual speech',()=>{
 const id='spoken-v2-g01-l01-s01'
 it.each([['hi-IN','namaste','hi','अंग्रेज़ी'],['mr-IN','नमस्कार','mr','इंग्रजीत']] as const)('bridges %s to English regardless of script', (detected,transcript,locale,cue)=>{
  const result=helloAdaptiveFeedback(id,transcript,detected)
  expect(result.language).toBe(detected)
  expect(result.coachingLocale).toBe(locale)
  expect(result.message).toContain(cue)
  expect(result.englishReturn).toContain('Hello! Goodbye!')
  expect(result.retry).toBe(true)
 })
 it('reverts to English on the next English turn and never guesses ambiguous language',()=>{
  expect(helloAdaptiveFeedback(id,'hello','en-IN')).toMatchObject({language:'en-IN',retry:false,englishReturn:''})
  expect(helloAdaptiveFeedback(id,'नमस्कार',undefined)).toMatchObject({language:'en-IN',retry:true})
 })
 it('does not disclose an independent answer or echo a private name',()=>{
  const result=helloAdaptiveFeedback('spoken-v2-g01-l01-s12','PRIVATE','hi-IN')
  expect(result.englishReturn).toBe('Try in English.')
  expect(result.message).not.toContain('PRIVATE')
  expect(helloAdaptiveFeedback(id,null,'mr-IN').heard).toBe(false)
 })
})

describe('published speech fallback when recognition metadata is incomplete',()=>{
 const id='spoken-v2-g01-l01-s01'
 it.each([
  ['मुझे इंग्लिश नहीं आती।',undefined,'hi-IN'],
  ['मला इंग्रजी येत नाही.',undefined,'mr-IN'],
  ['mujhe english nahi aati','en-IN','hi-IN'],
  ['mala english yet nahi','en-IN','mr-IN'],
  ['hello','en-IN','en-IN'],
  ['नमस्कार',undefined,'en-IN'],
  ['My name is Mala','en-IN','en-IN']
 ] as const)('routes %s to %s metadata with %s reply',(utterance,detected,language)=>{
  const result=helloAdaptiveFeedback(id,utterance,detected)
  expect(result.language).toBe(language)
  expect(result.englishReturn.length>0).toBe(language!=='en-IN')
 })
 it('does not treat a shared script or mixed conflicting words as a language certainty',()=>{
  expect(helloSpeechLocale('मुझे काय',undefined)).toBe('en')
  expect(helloSpeechLocale('नमस्कार','mr-IN')).toBe('mr')
 })
})

describe('guided spoken checkpoints',()=>{
 const accepts=(n:number,text:string|null)=>guidedResponseAccepted(helloPreviewPrompt('spoken-v2-g01-l01-s'+String(n).padStart(2,'0'))!,text)
 it('requires actual requested vocabulary, not any topic word',()=>{
  expect(accepts(3,'boy')).toBe(false)
  expect(accepts(3,'teacher')).toBe(true)
  expect(accepts(4,'book')).toBe(false)
  expect(accepts(4,'book and bag')).toBe(true)
  expect(accepts(1,'Hello')).toBe(false)
  expect(accepts(1,'Hello goodbye')).toBe(true)
  expect(accepts(5,'goodbye')).toBe(false)
 })
 it('requires a short name sentence without storing its content',()=>{
  expect(accepts(2,'name')).toBe(false)
  expect(accepts(2,'My name is')).toBe(false)
  expect(accepts(2,'My name is Sam')).toBe(true)
  expect(accepts(8,'Hi I am Sam')).toBe(true)
  expect(accepts(8,'I am Sam')).toBe(false)
 })
 it('does not treat silence or partial independent recall as completion',()=>{
  expect(accepts(13,null)).toBe(false)
  expect(accepts(13,'teacher')).toBe(false)
  expect(accepts(13,'boy girl teacher friend school book bag')).toBe(true)
  expect(accepts(16,'hello goodbye my name is Sam book')).toBe(false)
  expect(accepts(16,'hello goodbye my name is Sam book bag')).toBe(true)
 })
})
