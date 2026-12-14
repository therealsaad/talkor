import {guidedSteps,guidedPublicState,classifyGuidedAnswer,GUIDED_REVISION} from '../../src/curriculum/spoken-v2/guided-classroom'
import {guidedCoachActions} from '../../src/services/guided-classroom-coach'
describe('reviewed guided classroom',()=>{
 it('has 95 immutable ordered steps and does not expose grading targets',()=>{
  expect(guidedSteps).toHaveLength(95)
  expect(new Set(guidedSteps.map(s=>s.id)).size).toBe(95)
  expect(guidedPublicState(0).revision).toBe(GUIDED_REVISION)
  expect(guidedPublicState(0).step?.id).toBe(guidedSteps[0].id)
  expect(guidedPublicState(0).step?.listenAfter).toBe(false)
  expect(guidedPublicState(0).step).not.toHaveProperty('targets')
  expect(guidedPublicState(0).step).not.toHaveProperty('support')
  expect(guidedPublicState(0).practisedSessionIds).toEqual([])
  expect(guidedPublicState(6).practisedSessionIds).toEqual(['spoken-v2-g01-l01-s01'])
  expect(guidedPublicState(95).step).toBeNull()
  expect(guidedPublicState(95).practisedSessionIds).toHaveLength(16)
  expect(()=>guidedPublicState(96)).toThrow()
 })
 it('checks the current response, not unrelated curriculum words',()=>{
  const hello=guidedSteps.find(s=>s.id.endsWith('s01-t04'))!
  expect(classifyGuidedAnswer(hello,'Hello')).toBe('accepted')
  expect(classifyGuidedAnswer(hello,'Goodbye')).toBe('partial')
  expect(classifyGuidedAnswer(hello,'I do not understand hello')).toBe('help')
  expect(classifyGuidedAnswer(hello,'')).toBe('silence')
  const rhyme=guidedSteps.find(s=>s.targets.includes('bag and tag'))!
  expect(classifyGuidedAnswer(rhyme,'bag')).toBe('partial')
  expect(classifyGuidedAnswer(rhyme,'bag and tag')).toBe('accepted')
 })
 it('only offers authored modeling outside independent recall',()=>{
  const recall=guidedSteps.find(s=>s.independent&&s.listenAfter)!
  expect(guidedCoachActions(recall,'en',true)).toEqual(['REPEAT'])
  expect(guidedCoachActions(recall,'hi',true)).toEqual(['BRIDGE'])
  const practice=guidedSteps.find(s=>!s.independent&&s.listenAfter)!
  expect(guidedCoachActions(practice,'mr',true)).toEqual(['BRIDGE','BRIDGE_MODEL'])
  expect(guidedCoachActions(practice,'en',false)).not.toContain('MODEL')
 })
})

test('a target mention is not automatically an English answer',()=>{
 const hello=guidedSteps.find(s=>s.id.endsWith('s01-t04'))!
 const book=guidedSteps.find(s=>s.listenAfter&&s.targets.length===1&&s.targets[0]==='book')!
 const name=guidedSteps.find(s=>s.targets.includes('name sentence'))!
 expect(classifyGuidedAnswer(hello,'Hello Miss Julie')).toBe('accepted')
 expect(classifyGuidedAnswer(hello,'I heard the word hello yesterday')).toBe('partial')
 expect(classifyGuidedAnswer(book,'This is a book')).toBe('accepted')
 expect(classifyGuidedAnswer(book,'I want to go home with my book')).toBe('partial')
 expect(classifyGuidedAnswer(name,'I am Sam')).toBe('accepted')
 expect(classifyGuidedAnswer(name,'I am a boy')).toBe('partial')
 expect(classifyGuidedAnswer(name,'I am happy')).toBe('partial')
})
