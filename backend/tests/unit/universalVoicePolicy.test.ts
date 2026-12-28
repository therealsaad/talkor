import { registeredVoiceLevels, universalVoiceTransport, matchesVoiceTransport } from '../../src/services/universal-voice-policy'
import type { CurriculumAccessService } from '../../src/services/curriculum-access.service'

type Access = Awaited<ReturnType<typeof CurriculumAccessService.assertActivity>>
function fixture(grade: number, number: number) {
  const level = 'g'+String(grade).padStart(2,'0')+'-l'+String(number).padStart(2,'0')
  const access = {
    studentGrade:grade,classGrade:grade,isKGPilot:false,isClass1Demo:false,isClass2DraftAcceptance:false,
    level:{number,status:'active',availability:'PUBLISHED'},lesson:{status:'active'},
    activity:{status:'active',activityKey:'reviewed-support',curriculumVersion:'reviewed-v1',aiEnabled:true,
      type:'CONVERSATION',stage:'WARM_UP',teacherPrompt:'What does this word mean?',
      metadata:{conversationMode:'OPEN',sharedTeachingContext:{version:1,grade,lessonKey:level,activityKey:'reviewed-support',
        revision:'reviewed-v1',reviewStatus:'approved',supportOnly:true,sourceStatus:'original',sourceIdentity:null,
        objectives:['Understand the word.'],introduction:null,listeningInput:null,question:'What does this word mean?',
        hints:{en:'Think of the meaning.',hi:null,mr:null}}}}
  }
  const config = {TALKORA_UNIVERSAL_VOICE_ENABLED:'true',TALKORA_SHARED_BRAIN_ENABLED:'true',
    TALKORA_REALTIME_STT_ENABLED:'true',SPEECH_PROVIDER:'sarvam',SARVAM_STT_MODEL:'saaras:v4',
    TALKORA_UNIVERSAL_VOICE_LEVELS:level,TALKORA_SHARED_BRAIN_LEVELS:level}
  return {access,level,config}
}

test('all 110 canonical levels are registered once; protected pilot routes retain their existing engines',()=>{
  expect(registeredVoiceLevels.size).toBe(110)
  for(let grade=0;grade<=10;grade++) for(let level=1;level<=10;level++){
    const f=fixture(grade,level)
    expect(registeredVoiceLevels.has(f.level)).toBe(true)
    const policy=universalVoiceTransport(f.access as unknown as Access,f.config)
    if(['g00-l01','g01-l01','g02-l01'].includes(f.level)) expect(policy).toBeUndefined()
    else expect(policy).toEqual({version:1,level:f.level,revision:'reviewed-v1',realtime:true})
  }
})
test('no wildcard, missing flags, cross-grade identity, draft, stale content or final assessment admits transport',()=>{
  const {access,config}=fixture(4,2)
  const check=(a:unknown=access,c:NodeJS.ProcessEnv=config)=>universalVoiceTransport(a as Access,c)
  for(const patch of [
    {TALKORA_UNIVERSAL_VOICE_ENABLED:'false'}, {TALKORA_SHARED_BRAIN_ENABLED:'false'},
    {TALKORA_REALTIME_STT_ENABLED:'false'}, {TALKORA_UNIVERSAL_VOICE_LEVELS:'*'},
    {TALKORA_SHARED_BRAIN_LEVELS:'g04-l03'}, {SPEECH_PROVIDER:'mock'}, {SARVAM_STT_MODEL:'other'}
  ]) expect(check(access,{...config,...patch})).toBeUndefined()
  for(const patch of [
    {classGrade:3},{isClass2DraftAcceptance:true},{isKGPilot:true},{isClass1Demo:true},
    {level:{...access.level,availability:'UPCOMING'}},{lesson:{status:'draft'}},
    {activity:{...access.activity,status:'draft'}},{activity:{...access.activity,stage:'FINAL_TALK'}},
    {activity:{...access.activity,type:'MCQ'}},{activity:{...access.activity,curriculumVersion:'v2'}},
    {activity:{...access.activity,teacherPrompt:'different'}},
    {activity:{...access.activity,metadata:{...access.activity.metadata,sharedTeachingContext:{...access.activity.metadata.sharedTeachingContext,reviewStatus:'draft'}}}}
  ]) expect(check({...access,...patch})).toBeUndefined()
  const current=check()!
  expect(matchesVoiceTransport(current,current)).toBe(true)
  expect(matchesVoiceTransport({...current,revision:'old'},current)).toBe(false)
  expect(matchesVoiceTransport({...current,level:'g05-l02'},current)).toBe(false)
  expect(matchesVoiceTransport(current,undefined)).toBe(false)
  expect(matchesVoiceTransport(null,current)).toBe(false)
})
