import {runClassroomProbes} from '../../src/services/phase9-classroom-probe'
import {fastSemanticFeedback} from '../../src/services/guided-fast-semantic-feedback'
import {buildTeacherTurnV2} from '../../src/services/teacher-curriculum-adapters'
import {COLOURS_LEVEL,coloursDraft} from '../../src/curriculum/spoken-v2/colours-authoring'

const original=process.env
afterEach(()=>{process.env=original})
test('bounded probe schedules each fixture once, preserves order and reports failures',async()=>{
 let active=0,peak=0
 const cases=Array.from({length:6},(_,i)=>({id:String(i),run:async()=>{
  active++;peak=Math.max(peak,active)
  await new Promise(resolve=>setTimeout(resolve,4))
  active--
  if(i===3)throw Error('unavailable')
  return i!==4
 }}))
 const report=await runClassroomProbes(cases,2)
 expect(peak).toBe(2);expect(report.checks.map(c=>c.id)).toEqual(['0','1','2','3','4','5'])
 expect(report.checks.map(c=>c.passed)).toEqual([true,true,true,false,false,true])
 expect(report).toMatchObject({passed:false,studentReleaseCertified:false,actualMicCertified:false})
 await expect(runClassroomProbes(cases,9)).rejects.toThrow()
})
test('fast feedback cannot promote a shadow, fallback or nonprimary decision',()=>{
 process.env={...original,TALKORA_GUIDED_QWEN_ENABLED:'true',TALKORA_GUIDED_FAST_SEMANTIC_FEEDBACK:'true',TALKORA_SEMANTIC_EVALUATION_MODE:'shadow'}
 expect(fastSemanticFeedback(true,{source:'QWEN_SEMANTIC',verdict:'match'})).toBe(false)
 process.env.TALKORA_SEMANTIC_EVALUATION_MODE='approve'
 expect(fastSemanticFeedback(true,{source:'QWEN_SEMANTIC',verdict:'match'})).toBe(true)
 expect(fastSemanticFeedback(false,{source:'QWEN_SEMANTIC',verdict:'match'})).toBe(false)
 expect(fastSemanticFeedback(true,{source:'RULE',verdict:'match'})).toBe(false)
})
test('Colours optional social packet accepts canonical courtesies only',()=>{
 process.env={...original,TALKORA_COLOURS_SOCIAL_ENABLED:'false'}
 const step=coloursDraft.sessions.flatMap(s=>s.turns).find(t=>t.listenAfter)!
 const packet={lessonId:COLOURS_LEVEL,revision:coloursDraft.revision,stepId:step.id,utterance:'Hello',locale:'en' as const,intent:'social' as const}
 expect(buildTeacherTurnV2(packet)).toBeNull()
 process.env.TALKORA_COLOURS_SOCIAL_ENABLED='true'
 expect(buildTeacherTurnV2(packet)).toMatchObject({intent:'social',utterance:'Hello'})
 expect(buildTeacherTurnV2({...packet,utterance:'My name is Alice'})).toBeNull()
 expect(buildTeacherTurnV2({...packet,intent:'conversation'})).toBeNull()
 expect(buildTeacherTurnV2({...packet,intent:'accepted'})).toBeNull()
})
