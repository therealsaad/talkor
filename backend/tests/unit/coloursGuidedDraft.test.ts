import {colourDraftSteps,classifyColourDraftAnswer,coloursDraftAdapter,COLOURS_LEVEL,COLOURS_REVISION} from '../../src/curriculum/spoken-v2/colours-guided-draft'
import {teacherCurricula} from '../../src/services/teacher-curriculum-adapters'
describe('Colours guided draft',()=>{
 it('covers sixteen sessions and ten colour targets, without enabling student access',()=>{
  expect(new Set(colourDraftSteps.map(s=>s.sessionId)).size).toBe(16)
  expect(colourDraftSteps).toHaveLength(125)
  expect(coloursDraftAdapter.get(COLOURS_LEVEL)).toMatchObject({revision:COLOURS_REVISION})
  expect(coloursDraftAdapter.get(COLOURS_LEVEL)?.steps).toHaveLength(63)
  expect(teacherCurricula.get(COLOURS_LEVEL)).toBeUndefined()
  expect(new Set(colourDraftSteps.flatMap(s=>s.targets).filter(w=>w!=='shoe')).size).toBe(10)
  for(const step of colourDraftSteps)if(step.independent)expect(step.kind).toBe('recall')
 })
 it('requires a full sentence when the objective requires it',()=>{
  const s=colourDraftSteps.find(s=>s.pattern==='it-is')!
  const w=s.targets[0]
  expect(classifyColourDraftAnswer(s,w)).toBe('partial')
  expect(classifyColourDraftAnswer(s,'It is '+w+'.')).toBe('accepted')
  expect(classifyColourDraftAnswer(s,'I see '+w)).toBe('partial')
  expect(classifyColourDraftAnswer(s,'It is not '+w)).toBe('help')
  expect(classifyColourDraftAnswer(s,'What is '+w+'?')).toBe('help')
  expect(classifyColourDraftAnswer(s,null)).toBe('silence')
  const see=colourDraftSteps.find(s=>s.pattern==='i-see')!
  expect(classifyColourDraftAnswer(see,'I see '+see.targets[0])).toBe('accepted')
  expect(classifyColourDraftAnswer(see,'It is '+see.targets[0])).toBe('partial')
 })
 it('uses exact visible targets and does not count unrelated mentions or native translations as English evidence',()=>{
  const s=colourDraftSteps.find(s=>s.pattern==='name'&&s.cue==='red')!
  expect(classifyColourDraftAnswer(s,'red')).toBe('accepted')
  expect(classifyColourDraftAnswer(s,'blue')).toBe('partial')
  expect(classifyColourDraftAnswer(s,'लाल')).toBe('partial')
  expect(classifyColourDraftAnswer(s,'My bag is red')).toBe('partial')
  expect(classifyColourDraftAnswer(s,'red blue')).toBe('partial')
  const rhyme=colourDraftSteps.find(s=>s.pattern==='rhyme')!
  expect(classifyColourDraftAnswer(rhyme,'blue and shoe')).toBe('accepted')
  expect(classifyColourDraftAnswer(rhyme,'blue')).toBe('partial')
 })
})
