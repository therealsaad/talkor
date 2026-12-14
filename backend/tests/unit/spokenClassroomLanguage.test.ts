import {guidedSteps,classifyGuidedAnswer} from '../../src/curriculum/spoken-v2/guided-classroom'
import {guidedSpokenSupport,spokenSupportLocale,automaticSpokenLocale,spokenLanguage,spokenPraise,spokenRetry,localizedCheckpointFeedback,legacySpokenSupport} from '../../src/curriculum/spoken-v2/spoken-language-support'
import {chooseTalkoraBilingualVoice} from '../../src/providers/voice/class1-voice-language'
import {helloPreviewPrompt} from '../../src/curriculum/spoken-v2/hello-preview'
describe('real multilingual classroom audio routing',()=>{
 it('covers all 95 steps with both home-language spoken explanations',()=>{
  expect(guidedSteps).toHaveLength(95)
  for(const step of guidedSteps){
   expect(guidedSpokenSupport(step,'mr')).toMatch(/[\u0900-\u097f]/)
   expect(guidedSpokenSupport(step,'hi')).toMatch(/[\u0900-\u097f]/)
  }
 })
 it('uses the chosen language for praise and silence without rejecting an English answer',()=>{
  const step=guidedSteps.find(s=>s.id.endsWith('s01-t04'))!
  expect(classifyGuidedAnswer(step,'Hello')).toBe('accepted')
  expect(spokenSupportLocale('Hello','en-IN','mr')).toBe('mr')
  expect(localizedCheckpointFeedback('mr',true,false,'','Hello')).toMatchObject({message:spokenPraise('mr'),language:'mr-IN',englishReturn:''})
  expect(spokenRetry('hi')).toContain('कोशिश')
 })
 it('automatically switches to detected Hindi, Marathi or recognizable code-mixed requests',()=>{
  expect(spokenSupportLocale('मला इंग्रजी येत नाही','mr-IN','hi')).toBe('mr')
  expect(spokenSupportLocale('mujhe english nahi aati','en-IN','mr')).toBe('hi')
  expect(spokenSupportLocale('mala english yet nahi',undefined,'en')).toBe('mr')
  expect(spokenSupportLocale(null,undefined,'mr')).toBe('mr')
 })
 it('selects actual Azure native voices and does not disclose an independent model',()=>{
  expect(chooseTalkoraBilingualVoice(spokenRetry('mr'),'en-IN-NeerjaNeural',true,spokenLanguage('mr')).voice).toBe('mr-IN-AarohiNeural')
  expect(chooseTalkoraBilingualVoice(spokenRetry('hi'),'en-IN-NeerjaNeural',true,spokenLanguage('hi')).voice).toBe('hi-IN-SwaraNeural')
  expect(localizedCheckpointFeedback('hi',false,true,'DO NOT REVEAL','PRIVATE')).toEqual({message:spokenRetry('hi'),language:'hi-IN',coachingLocale:'hi',englishReturn:'Try in English.'})
  expect(legacySpokenSupport(helloPreviewPrompt('spoken-v2-g01-l01-s04')!,'mr')).toContain('दप्तर')
 })
})

test('guided classroom switches English to Hindi to Marathi and back to English without settings',()=>{
 expect(automaticSpokenLocale('Hello','en-IN','mr')).toBe('en')
 expect(automaticSpokenLocale('mujhe english nahi aati','en-IN','en')).toBe('hi')
 expect(automaticSpokenLocale('मला इंग्रजी येत नाही','mr-IN','hi')).toBe('mr')
 expect(automaticSpokenLocale('Hello','hi-IN','mr')).toBe('en')
 expect(automaticSpokenLocale('Good morning','en-IN','hi')).toBe('en')
 expect(automaticSpokenLocale(null,undefined,'mr')).toBe('mr')
 expect(automaticSpokenLocale('नमस्कार',undefined,'mr')).toBe('mr')
})
