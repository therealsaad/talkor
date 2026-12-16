import {GuidedTurnAdmission} from '../../src/services/guided-turn-admission'
describe('guided voice admission',()=>{
 it('bounds each school, prevents duplicate student turns and releases idempotently',()=>{
  const gate=new GuidedTurnAdmission(3,2)
  const one=gate.acquire({schoolId:'a',id:'one'})!
  const two=gate.acquire({schoolId:'a',id:'two'})!
  expect(gate.acquire({schoolId:'a',id:'one'})).toBeNull()
  expect(gate.acquire({schoolId:'a',id:'three'})).toBeNull()
  const three=gate.acquire({schoolId:'b',id:'one'})!
  expect(gate.acquire({schoolId:'b',id:'two'})).toBeNull()
  expect(gate.snapshot()).toEqual({active:3,schools:2,maxActive:3,maxPerSchool:2})
  one();one()
  const four=gate.acquire({schoolId:'a',id:'three'})!
  expect(four).not.toBeNull()
  two();three();four()
  expect(gate.snapshot().active).toBe(0)
  expect(gate.snapshot().schools).toBe(0)
 })
 it('rejects incomplete ownership and does not queue audio',()=>{
  const gate=new GuidedTurnAdmission(1,1)
  expect(gate.acquire({id:'student'})).toBeNull()
  const release=gate.acquire({id:'student',schoolId:'school'})!
  for(let i=0;i<100;i++)expect(gate.acquire({id:String(i),schoolId:'other'})).toBeNull()
  release()
  expect(gate.snapshot().active).toBe(0)
 })
})
