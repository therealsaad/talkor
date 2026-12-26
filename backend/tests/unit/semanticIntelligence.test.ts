import expressions from '../../src/curriculum/spoken-v2/semantic-intelligence-expressions.json'
import likes from '../../src/curriculum/spoken-v2/semantic-likes-lesson-wide.json'
import {capIncompleteVerdict,scopedIntelligenceCandidate} from '../../src/services/semantic-intelligence'
import {semanticHelpIntent,semanticTaskHelp} from '../../src/services/semantic-adaptive-retry'
describe('reviewed semantic intelligence policy',()=>{
 const before=process.env.TALKORA_SEMANTIC_INTELLIGENCE_V2_ENABLED
 afterEach(()=>{if(before===undefined)delete process.env.TALKORA_SEMANTIC_INTELLIGENCE_V2_ENABLED;else process.env.TALKORA_SEMANTIC_INTELLIGENCE_V2_ENABLED=before})
 test.each(expressions)('finite scope $stepId',row=>{
  expect(scopedIntelligenceCandidate(expressions,row,row.positive,true)).toBe(true)
  expect(scopedIntelligenceCandidate(expressions,row,row.negative,true)).toBe(false)
  expect(scopedIntelligenceCandidate(expressions,row,row.positive,false)).toBe(false)
  expect(scopedIntelligenceCandidate(expressions,{...row,revision:'wrong'},row.positive,true)).toBe(false)
  expect(scopedIntelligenceCandidate(expressions,row,row.positive+' alex',true)).toBe(false)
 })
 test('Grade 4 registered every authored prompt; no incomplete answer earns credit',()=>{
  expect(likes).toHaveLength(12)
  expect(capIncompleteVerdict('match',true)).toBe('partial')
  expect(capIncompleteVerdict('match',false)).toBe('match')
  expect(capIncompleteVerdict('retry',true)).toBe('retry')
 })
 test('help is ungraded and independent questions never reveal the model',()=>{
  process.env.TALKORA_SEMANTIC_INTELLIGENCE_V2_ENABLED='true'
  expect(semanticHelpIntent('समजावून सांगा')).toBe('EXPLAIN_TASK')
  expect(semanticHelpIntent('please explain')).toBe('EXPLAIN_TASK')
  expect(semanticHelpIntent('red?')).toBeNull()
  const reply=semanticTaskHelp('EXPLAIN_TASK','mr','Give your opinion.','तुझे मत सांग.',true,'opinion-with-because')
  expect(reply.englishReturn).toBe('Give your opinion.')
  expect(reply.message).not.toContain('because')
  expect(semanticTaskHelp('EXPLAIN_TASK','en','Explain why.','Explain why.',false,'opinion-with-because').message).toContain('because')
 })
})
