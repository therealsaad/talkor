import {guidedSteps,guidedPublicState} from '../../src/curriculum/spoken-v2/guided-classroom'
import {guidedPilotEligible,guidedAckDisposition,guidedTicket,verifyGuidedTicket,requireGuidedStep,verifyGuidedAudio,type GuidedAccess} from '../../src/services/guided-classroom-access'
import {createHash} from 'node:crypto'

const actor={id:'111111111111111111111111',schoolId:'222222222222222222222222',role:'STUDENT'}
const access=(cursor:number,id='test-school:test-student:revision'):GuidedAccess=>({
 id,cursor,actor,state:guidedPublicState(cursor),step:guidedSteps[cursor],digests:new Map(),
})
describe('guided receipts are restricted to the current authorized step',()=>{
 it('rejects future, previous and missing step IDs throughout the complete curriculum',()=>{
  for(let i=0;i<guidedSteps.length;i++){
   const current=access(i)
   expect(requireGuidedStep(current,guidedSteps[i].id)).toBe(guidedSteps[i])
   expect(()=>requireGuidedStep(current,guidedSteps[(i+1)%guidedSteps.length].id)).toThrow()
   const kind=current.step.listenAfter?'accepted':'taught'
   const receipt=guidedTicket(current,kind)
   expect(()=>verifyGuidedTicket(current,receipt,[kind])).not.toThrow()
   expect(()=>verifyGuidedTicket(access(i+1),receipt,[kind])).toThrow()
   expect(()=>verifyGuidedTicket(access(i,'other-student'),receipt,[kind])).toThrow()
   expect(()=>verifyGuidedTicket(current,receipt,['prompt'])).toThrow()
  }
  expect(()=>requireGuidedStep(access(guidedSteps.length),guidedSteps[0].id)).toThrow()
 })
 it('a speaking prompt receipt cannot be used to award progress',()=>{
  const current=access(guidedSteps.findIndex(step=>step.listenAfter))
  const prompt=guidedTicket(current,'prompt')
  expect(()=>verifyGuidedTicket(current,prompt,['accepted'])).toThrow()
 })
 it('checks the actual bytes against the reviewed digest',()=>{
  const current=access(0)
  const bytes=Buffer.from('reviewed example')
  current.digests.set(current.step.line.s3Key,createHash('sha256').update(bytes).digest('hex'))
  expect(()=>verifyGuidedAudio(current,current.step,bytes.toString('base64'))).not.toThrow()
  expect(()=>verifyGuidedAudio(current,current.step,Buffer.from('different').toString('base64'))).toThrow()
 })
 it('requires explicit pilot allowlist and valid review hash',()=>{
  const old=[process.env.TALKORA_GUIDED_PILOT_ENABLED,process.env.TALKORA_GUIDED_PILOT_STUDENT_IDS,process.env.TALKORA_GUIDED_PILOT_REVIEW_HASH]
  try{
   process.env.TALKORA_GUIDED_PILOT_ENABLED='YES'
   process.env.TALKORA_GUIDED_PILOT_STUDENT_IDS=actor.id
   process.env.TALKORA_GUIDED_PILOT_REVIEW_HASH='a'.repeat(64)
   expect(guidedPilotEligible(actor)).toBe(true)
   expect(guidedPilotEligible({...actor,id:'333333333333333333333333'})).toBe(false)
   expect(guidedPilotEligible({...actor,role:'TEACHER'})).toBe(false)
   delete process.env.TALKORA_GUIDED_PILOT_REVIEW_HASH
   expect(guidedPilotEligible(actor)).toBe(false)
  }finally{
   for(const [i,key] of ['TALKORA_GUIDED_PILOT_ENABLED','TALKORA_GUIDED_PILOT_STUDENT_IDS','TALKORA_GUIDED_PILOT_REVIEW_HASH'].entries()){
    if(old[i]===undefined)delete process.env[key];else process.env[key]=old[i]
   }
  }
 })
})

describe('interrupted acknowledgement recovery',()=>{
 it('recognizes the immediately previous accepted or taught receipt without advancing again',()=>{
  for(let i=0;i<guidedSteps.length;i++){
   const original=access(i),kind=original.step.listenAfter?'accepted':'taught'
   const receipt=guidedTicket(original,kind)
   expect(guidedAckDisposition(original,original.step.id,receipt)).toBe('advance')
   expect(guidedAckDisposition(access(i+1),original.step.id,receipt)).toBe('already-advanced')
   expect(()=>guidedAckDisposition(access(i+1,'other-student'),original.step.id,receipt)).toThrow()
   expect(()=>guidedAckDisposition(access(i+1),original.step.id,guidedTicket(original,'prompt'))).toThrow()
   if(i+2<=guidedSteps.length)expect(()=>guidedAckDisposition(access(i+2),original.step.id,receipt)).toThrow()
  }
 })
 it('rejects a future signed receipt and a tampered receipt',()=>{
  const next=access(1),receipt=guidedTicket(next,next.step.listenAfter?'accepted':'taught')
  expect(()=>guidedAckDisposition(access(0),next.step.id,receipt)).toThrow()
  expect(()=>guidedAckDisposition(access(2),next.step.id,receipt+'x')).toThrow()
 })
})
