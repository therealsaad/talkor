import { Types } from 'mongoose'
import { createHash } from 'node:crypto'
import { createSpokenTeachingRegistry, spokenTeachingRegistry, teachingNarrationLine, buildTeachingCoachRequest } from '../../src/curriculum/spoken-v2/teaching-registry'
import { helloPreviewPrompts, helloAdaptiveFeedback } from '../../src/curriculum/spoken-v2/hello-preview'
import { buildHelloNarration } from '../../src/curriculum/spoken-v2/hello-narration'
import { adaptiveTeachingFeedback, type TeachingPrompt } from '../../src/curriculum/spoken-v2/teaching-feedback'
import { publishedHelloForStudent, recordHelloPractice } from '../../src/services/spoken-v2-release'
import { hasPublishedTeachingAccess, resolveTeachingAccess, recordTeachingPractice } from '../../src/services/spoken-v2-teaching-access'

jest.mock('../../src/services/spoken-v2-release',()=>({publishedHelloForStudent:jest.fn(),recordHelloPractice:jest.fn()}))
const authorize=jest.mocked(publishedHelloForStudent)
const record=jest.mocked(recordHelloPractice)
const helloId='spoken-v2-g01-l01-s01'
const coloursId='spoken-v2-g01-l02'
const hello=spokenTeachingRegistry.getSession(helloId)!
const helloSpec={levelId:hello.unit.levelId,releaseId:hello.unit.releaseId,publishedRevision:'v2',publishedTempo:0.85,prompts:helloPreviewPrompts}
const colourPrompts:TeachingPrompt[]=Array.from({length:16},(_,i)=>({
 id:coloursId+'-s'+String(i+1).padStart(2,'0'),question:'Name a colour.',words:['red','blue'],
 model:i===15?null:'It is red.',independent:i===15,locale:{hi:'एक रंग का नाम बोलो।',mr:'एका रंगाचे नाव सांगा.'}
}))
const colourSpec={levelId:coloursId,releaseId:coloursId+'-r1',publishedRevision:'v1',publishedTempo:0.85,prompts:colourPrompts}
const release={classId:new Types.ObjectId(),levelId:new Types.ObjectId(),lessonId:new Types.ObjectId()}
const actor={id:new Types.ObjectId().toString(),schoolId:new Types.ObjectId().toString(),role:'STUDENT'}

describe('server-owned spoken teaching registry',()=>{
 it('registers Greetings, My Home, Toys and Market for staff and keeps Colours unavailable',()=>{
  expect(spokenTeachingRegistry.units.map(x=>x.levelId)).toEqual([hello.unit.levelId,'spoken-v2-g02-l01','spoken-v2-g02-l02','spoken-v2-g04-l01','spoken-v2-g02-l03','spoken-v2-g04-l02','spoken-v2-g06-l02','spoken-v2-g06-l01'])
  expect(spokenTeachingRegistry.getSession('spoken-v2-g02-l02-s01')?.prompt.model).toBe('This is my house.')
  expect(spokenTeachingRegistry.getSession(coloursId+'-s01')).toBeUndefined()
  for(const id of ['spoken-v2-g01-l01-s00','spoken-v2-g01-l01-s17','spoken-v2-g02-l02-s00','spoken-v2-g02-l02-s17','g01-l01','__proto__'])expect(spokenTeachingRegistry.getSession(id)).toBeUndefined()
 })
 it('keeps the Class 6 rehearsal staff-only',async()=>{
  const session=spokenTeachingRegistry.getSession('spoken-v2-g06-l01-s12')!
  await expect(resolveTeachingAccess(session,actor)).rejects.toThrow('not published')
  await expect(resolveTeachingAccess(session,{...actor,role:'SCHOOL_ADMIN'})).resolves.toMatchObject({audience:'staff'})
  await expect(resolveTeachingAccess(session,{...actor,role:'TEACHER',schoolId:undefined})).rejects.toThrow()
 })
 it('can build independent test registries for two units without changing the runtime allowlist',()=>{
  const registry=createSpokenTeachingRegistry([helloSpec,colourSpec])
  const second=registry.getSession(coloursId+'-s01')!
  expect(buildTeachingCoachRequest(second,'hi',true,'published')).toEqual({
   grade:1,levelId:coloursId,studentMessage:'Published speaking practice',
   spokenPreviewContext:{sessionId:second.prompt.id,locale:'hi',signal:'needs_support',audience:'published',release:colourSpec.releaseId}
  })
  expect(teachingNarrationLine(second,'published')?.s3Key).toMatch(/^spoken-v2\/class-01\/level-02\/narration\/v1\//)
  expect(adaptiveTeachingFeedback(second.prompt,'मुझे नहीं आता','hi-IN').englishReturn).toContain('It is red.')
  expect(buildTeachingCoachRequest(registry.getSession(coloursId+'-s16')!,'hi',true,'published')).toBeNull()
  expect(teachingNarrationLine(registry.getSession(coloursId+'-s16')!,'published')?.text).toBe('Name a colour.')
  expect(spokenTeachingRegistry.getSession(second.prompt.id)).toBeUndefined()
 })
 it('rejects missing, duplicate, cross-unit and out-of-curriculum prompts and invalid release IDs',()=>{
  expect(()=>createSpokenTeachingRegistry([helloSpec,helloSpec])).toThrow()
  expect(()=>createSpokenTeachingRegistry([{...colourSpec,prompts:colourPrompts.slice(1)}])).toThrow()
  expect(()=>createSpokenTeachingRegistry([{...colourSpec,prompts:[helloPreviewPrompts[0],...colourPrompts.slice(1)]}])).toThrow()
  expect(()=>createSpokenTeachingRegistry([{...colourSpec,prompts:[{...colourPrompts[0],words:['teacher']},...colourPrompts.slice(1)]}])).toThrow()
  expect(()=>createSpokenTeachingRegistry([{...colourSpec,prompts:[...colourPrompts.slice(0,15),{...colourPrompts[15],model:'It is red.'}]}])).toThrow()
  expect(()=>createSpokenTeachingRegistry([{...colourSpec,releaseId:helloSpec.releaseId}])).toThrow()
 })
 it('retains byte-for-byte Hello narration text, hashes, S3 keys and feedback',()=>{
  for(const revision of ['v1','v2'] as const){
   for(const [i,prompt] of helloPreviewPrompts.entries()){
    const text=prompt.model&&!prompt.independent?prompt.model+' '+prompt.question:prompt.question
    const hash=createHash('sha256').update(text).digest('hex')
    expect(buildHelloNarration(revision)[i]).toMatchObject({text,textHash:hash,s3Key:'spoken-v2/class-01/level-01/narration/'+revision+'/talkora-priya-v7-female-teacher/'+prompt.id+'-'+hash+'.wav'})
    const s=spokenTeachingRegistry.getSession(prompt.id)!
    expect(adaptiveTeachingFeedback(s.prompt,'mujhe nahi aati','hi-IN')).toEqual(helloAdaptiveFeedback(prompt.id,'mujhe nahi aati','hi-IN'))
    if(revision==='v2')expect(teachingNarrationLine(s,'published')).toEqual(buildHelloNarration(revision)[i])
   }
  }
 })
})
describe('student release authorization before and after a turn',()=>{
 beforeEach(()=>{jest.resetAllMocks()})
 it('rejects unauthorized students and does not call record',async()=>{
  authorize.mockResolvedValue(null)
  await expect(resolveTeachingAccess(hello,actor)).rejects.toThrow('not published')
  expect(authorize).toHaveBeenCalledWith(actor.id,actor.schoolId)
  expect(await hasPublishedTeachingAccess(actor)).toBe(false)
  expect(record).not.toHaveBeenCalled()
  await expect(resolveTeachingAccess(hello,undefined)).rejects.toThrow()
 })
 it('staff preview never writes practice',async()=>{
  const access=await resolveTeachingAccess(hello,{...actor,role:'TEACHER'})
  expect(await recordTeachingPractice(access)).toBeUndefined()
  expect(authorize).not.toHaveBeenCalled()
  expect(record).not.toHaveBeenCalled()
 })
 it('rechecks the same release before writing, refusing revocation or replacement',async()=>{
  authorize.mockResolvedValueOnce(release).mockResolvedValueOnce(null)
  const access=await resolveTeachingAccess(hello,actor)
  await expect(recordTeachingPractice(access)).rejects.toThrow('no longer published')
  authorize.mockResolvedValue({...release,lessonId:new Types.ObjectId()})
  await expect(recordTeachingPractice(access)).rejects.toThrow('no longer published')
  expect(record).not.toHaveBeenCalled()
  authorize.mockResolvedValue(release)
  const practice={lessonId:String(release.lessonId),experienceId:'spoken-v2-g01-l01',practisedSessionIds:[helloId],nextSessionId:'spoken-v2-g01-l01-s02'} as const
  record.mockResolvedValue({...practice,practisedSessionIds:[...practice.practisedSessionIds]})
  expect(await recordTeachingPractice(access)).toMatchObject({practisedSessionIds:[helloId]})
  expect(record).toHaveBeenCalledWith(actor.id,release,helloId)
 })
 it('does not authorize a synthetic second unit even when the existing Hello release exists',async()=>{
  authorize.mockResolvedValue(release)
  const second=createSpokenTeachingRegistry([colourSpec]).getSession(coloursId+'-s01')!
  await expect(resolveTeachingAccess(second,actor)).rejects.toThrow('not published')
  expect(authorize).not.toHaveBeenCalled()
  expect(record).not.toHaveBeenCalled()
 })
})
