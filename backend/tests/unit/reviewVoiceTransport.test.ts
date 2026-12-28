jest.mock('../../src/services/greetings-review',()=>({checkReviewTurn:jest.fn()}))
jest.mock('../../src/services/my-home-practice',()=>({homePractice:{checkTurn:jest.fn()},toysPractice:{checkTurn:jest.fn()}}))
jest.mock('../../src/services/likes-practice',()=>({likesPractice:{checkTurn:jest.fn()}}))
jest.mock('../../src/services/teacher-turn-context',()=>({readTeacherContext:jest.fn()}))
import {reviewVoiceLevel,authorizeReviewVoice,reviewVoiceRuntimeEnabled,reviewRealtimeAllowed} from '../../src/services/review-voice-transport'
import {checkReviewTurn} from '../../src/services/greetings-review'
import {homePractice,toysPractice} from '../../src/services/my-home-practice'
import {likesPractice} from '../../src/services/likes-practice'
import {readTeacherContext} from '../../src/services/teacher-turn-context'

const actor={id:'synthetic-student',role:'STUDENT',schoolId:'synthetic-school'}
const token='Bearer synthetic-auth', ticket='synthetic-prompt'
describe('review voice authorization',()=>{
 beforeEach(()=>{jest.clearAllMocks();(readTeacherContext as jest.Mock).mockReturnValue({topic:'synthetic',kind:'practice',attempts:0})})
 it.each([
 ['spoken-v2-g02-l01-s01-t1','spoken-v2-g02-l01',checkReviewTurn],
 ['spoken-v2-g02-l02-s01','spoken-v2-g02-l02',homePractice.checkTurn],
 ['spoken-v2-g02-l03-s01','spoken-v2-g02-l03',toysPractice.checkTurn],
 ['spoken-v2-g04-l01-s01','spoken-v2-g04-l01',likesPractice.checkTurn],
 ] as const)('binds %s to its own current cursor and exact prompt',async(step,level,check)=>{
  expect(reviewVoiceLevel(step)).toBe(level)
  expect(await authorizeReviewVoice(actor,step,token,'mr',ticket)).toEqual({activity:'review:'+level,step,authorization:token,promptTicket:ticket})
  expect(check).toHaveBeenCalledWith(actor,step)
  expect(readTeacherContext).toHaveBeenCalledWith({activity:level,step,authorization:token,promptTicket:'mr'},ticket,[step])
 })
 it('rejects arbitrary levels, nonstudents and forged/expired prompts',async()=>{
  const step='spoken-v2-g02-l01-s01'
  expect(reviewVoiceLevel('spoken-v2-g00-l01-s01')).toBeNull()
  expect(reviewVoiceLevel('spoken-v2-g10-l10-s01')).toBeNull()
  await expect(authorizeReviewVoice({...actor,role:'TEACHER'},step,token,'en',ticket)).rejects.toThrow()
  ;(readTeacherContext as jest.Mock).mockReturnValue(null)
  await expect(authorizeReviewVoice(actor,step,token,'en',ticket)).rejects.toThrow()
  expect(checkReviewTurn).not.toHaveBeenCalled()
 })
 it('rejects stale cursor',async()=>{
  (checkReviewTurn as jest.Mock).mockRejectedValueOnce(Error('stale'))
  await expect(authorizeReviewVoice(actor,'spoken-v2-g02-l01-s01',token,'hi',ticket)).rejects.toThrow('stale')
 })

 it('allows published review realtime in production only with global STT approval and session affinity',()=>{
  const base={
   TALKORA_REVIEW_VOICE_RUNTIME_ENABLED:'true',
   TALKORA_REALTIME_STT_ENABLED:'true',
   TALKORA_REVIEW_REALTIME_STT_ENABLED:'true',
   SPEECH_PROVIDER:'sarvam',
   SARVAM_STT_MODEL:'saaras:v4',
   SARVAM_API_KEY:'synthetic-provider-key',
  }
  expect(reviewRealtimeAllowed(false,base)).toBe(true)
  expect(reviewRealtimeAllowed(true,base)).toBe(false)
  const approved={
   ...base,
   TALKORA_PRODUCTION_VOICE_GUARD:'true',
   TALKORA_VOICE_CAPACITY_ENABLED:'true',
   TALKORA_REALTIME_STT_PRODUCTION_APPROVED:'YES',
   TALKORA_EXPECTED_BACKEND_REPLICAS:'1',
  }
  expect(reviewRealtimeAllowed(true,approved)).toBe(true)
  expect(reviewRealtimeAllowed(true,{...approved,TALKORA_EXPECTED_BACKEND_REPLICAS:'2'})).toBe(false)
  expect(reviewRealtimeAllowed(true,{...approved,TALKORA_REALTIME_STT_PRODUCTION_APPROVED:'NO'})).toBe(false)
  expect(reviewRealtimeAllowed(true,{...approved,TALKORA_REVIEW_REALTIME_STT_ENABLED:'false'})).toBe(false)
  expect(reviewRealtimeAllowed(true,{...approved,TALKORA_REALTIME_STT_ENABLED:'false'})).toBe(false)
 })

 it('is explicitly off by default',()=>{
  const previous=process.env.TALKORA_REVIEW_VOICE_RUNTIME_ENABLED
  try{delete process.env.TALKORA_REVIEW_VOICE_RUNTIME_ENABLED;expect(reviewVoiceRuntimeEnabled()).toBe(false)}
  finally{if(previous===undefined)delete process.env.TALKORA_REVIEW_VOICE_RUNTIME_ENABLED;else process.env.TALKORA_REVIEW_VOICE_RUNTIME_ENABLED=previous}
 })
})
