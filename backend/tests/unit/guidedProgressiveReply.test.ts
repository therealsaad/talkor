import {createProgressiveReplyStore} from '../../src/services/guided-progressive-reply'
const scope={activity:'school:learner:lesson',step:'step',authorization:'Bearer test',promptTicket:'prompt'}
const reply={text:'A bag carries books.',language:'en-IN'}
describe('guided progressive reply handoff',()=>{
 it('uses one-use opaque capabilities for the exact student, prompt and step',()=>{
  const store=createProgressiveReplyStore()
  try{
   const ticket=store.issue(scope,reply)!
   expect(ticket).toMatch(/^[a-f0-9]{48}$/)
   expect(store.take({...scope,authorization:'Bearer other'},ticket)).toBeNull()
   expect(store.take({...scope,activity:'other'},ticket)).toBeNull()
   expect(store.take({...scope,step:'other'},ticket)).toBeNull()
   expect(store.take({...scope,promptTicket:'other'},ticket)).toBeNull()
   expect(store.take(scope,ticket)).toMatchObject(reply)
   expect(store.take(scope,ticket)).toBeNull()
  }finally{store.clear()}
 })
 it('expires and limits pending streams without retaining arbitrary payloads',()=>{
  let now=0
  const store=createProgressiveReplyStore(()=>now)
  try{
   const ticket=store.issue(scope,reply)!
   now=15000
   expect(store.take(scope,ticket)).toBeNull()
   expect(store.issue(scope,{...reply,text:'a'.repeat(1001)})).toBeNull()
   expect(store.issue(scope,{...reply,language:'ar-SA'})).toBeNull()
   for(let i=0;i<8;i++)expect(store.issue({...scope,activity:'student-'+i},reply)).not.toBeNull()
   expect(store.issue({...scope,activity:'overflow'},reply)).toBeNull()
  }finally{store.clear()}
 })
})
