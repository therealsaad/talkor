import {coloursSteps,coloursPublicState,coloursProgressKey,coloursAckDisposition,coloursStudentAccess} from '../../src/services/colours-guided-progress'
import {guidedTicket} from '../../src/services/guided-classroom-access'
describe('shared guided cursor for Colours',()=>{
 it('isolates lesson, school, student and approved media revision',()=>{
  const key=coloursProgressKey('school','student','class','lesson','a'.repeat(64))
  expect(key).not.toBe(coloursProgressKey('school','other','class','lesson','a'.repeat(64)))
  expect(key).not.toBe(coloursProgressKey('school','student','class','lesson','b'.repeat(64)))
  expect(coloursPublicState(0).practisedSessionIds).toEqual([])
  expect(coloursPublicState(coloursSteps.length).practisedSessionIds).toHaveLength(16)
  expect(coloursPublicState(coloursSteps.length).step).toBeNull()
 })
 it('uses shared signed receipts and prevents skipping, replay or cross-student writes',()=>{
  const i=coloursSteps.findIndex(s=>s.listenAfter),step=coloursSteps[i]
  const current={id:'school:student:class:lesson:colours',cursor:i,step}
  const accepted=guidedTicket(current,'accepted')
  expect(coloursAckDisposition(current,step.id,accepted)).toBe('advance')
  expect(()=>coloursAckDisposition(current,step.id,guidedTicket(current,'prompt'))).toThrow()
  expect(()=>coloursAckDisposition({...current,id:'other'},step.id,accepted)).toThrow()
  expect(coloursAckDisposition({...current,cursor:i+1,step:coloursSteps[i+1]},step.id,accepted)).toBe('already-advanced')
  expect(()=>coloursAckDisposition({...current,cursor:i+2,step:coloursSteps[i+2]},step.id,accepted)).toThrow()
 })
 it('fails closed without an explicit rollout flag',async()=>{
  const old=process.env.TALKORA_COLOURS_STUDENT_ENABLED
  try{delete process.env.TALKORA_COLOURS_STUDENT_ENABLED;await expect(coloursStudentAccess({role:'STUDENT',id:'1'.repeat(24),schoolId:'2'.repeat(24)})).rejects.toThrow('not approved')}
  finally{if(old!==undefined)process.env.TALKORA_COLOURS_STUDENT_ENABLED=old}
 })
})
