import {createRecognitionReceipts} from '../../src/services/guided-recognition-receipts'
const scope={activity:'synthetic-school:student:lesson',step:'synthetic-step',authorization:'Bearer synthetic-login',promptTicket:'signed-prompt'}
const recognition={transcript:'What is a bag?',languageCode:'en-IN' as const}
describe('guided streaming recognition evidence',()=>{
 it('issues opaque one-use evidence scoped to a single authenticated prompt',()=>{
  const store=createRecognitionReceipts()
  try{
   const key=store.issue(scope,recognition)!
   expect(key).toMatch(/^[a-f0-9]{48}$/)
   expect(store.consume({...scope,activity:'other-school'},key)).toBeNull()
   expect(store.consume({...scope,authorization:'Bearer different-login'},key)).toBeNull()
   expect(store.consume({...scope,step:'other-step'},key)).toBeNull()
   expect(store.consume({...scope,promptTicket:'different-prompt'},key)).toBeNull()
   expect(store.consume(scope,key)).toEqual(recognition)
   expect(store.consume(scope,key)).toBeNull()
  }finally{store.clear()}
 })
 it('expires after 15 seconds and never accepts arbitrary browser transcripts',()=>{
  let now=0
  const store=createRecognitionReceipts(()=>now)
  try{
   const key=store.issue(scope,recognition)!
   expect(store.consume(scope,recognition.transcript)).toBeNull()
   now=15000
   expect(store.consume(scope,key)).toBeNull()
   expect(store.issue(scope,{transcript:' '})).toBeNull()
   expect(store.issue(scope,{transcript:'a'.repeat(501)})).toBeNull()
  }finally{store.clear()}
 })
 it('invalidates older evidence for the same prompt and enforces a global bound',()=>{
  const store=createRecognitionReceipts()
  try{
   const previous=store.issue(scope,recognition)!
   const next=store.issue(scope,recognition)!
   expect(store.consume(scope,previous)).toBeNull()
   expect(store.consume(scope,next)).toEqual(recognition)
   for(let i=0;i<256;i++)expect(store.issue({...scope,activity:'synthetic-'+i},recognition)).not.toBeNull()
   expect(store.issue({...scope,activity:'overflow'},recognition)).toBeNull()
  }finally{store.clear()}
 })
})
