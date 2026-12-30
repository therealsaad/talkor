import { Types } from 'mongoose'
import { approvedClassFourActivity, likesPractice } from '../../src/services/likes-practice'
import { likesPrompts } from '../../src/curriculum/spoken-v2/likes'
import { Progress } from '../../src/models/Progress'
import { Student } from '../../src/models/Student'
import { School } from '../../src/models/School'
import { Level } from '../../src/models/Level'
import { CurriculumClass } from '../../src/models/CurriculumClass'
import { Lesson } from '../../src/models/Lesson'
import { ProgressService } from '../../src/services/progress.service'

// Synthetic release fixture, no database or application configuration changes.
jest.mock('../../src/curriculum/spoken-v2/likes-intro.json',()=>({accepted:true,durationSeconds:60}))
jest.mock('../../src/services/progress.service',()=>({ProgressService:{getForStudent:jest.fn(),completeSpeakingLevel:jest.fn()}}))

afterEach(()=>{jest.restoreAllMocks();jest.clearAllMocks()})
test('resume requires the same school, release, watched film and current accepted turn',async()=>{
  const actor={id:String(new Types.ObjectId()),schoolId:String(new Types.ObjectId()),role:'STUDENT'}
  const lessonId=new Types.ObjectId()
  const state={lessonId,watched:true,attempt:'fixture',cursor:8}
  const query=(value:unknown)=>({select:()=>({lean:async()=>value})}) as never
  jest.spyOn(Student,'exists').mockResolvedValue({_id:new Types.ObjectId()})
  jest.spyOn(School,'exists').mockResolvedValue({_id:new Types.ObjectId()})
  jest.spyOn(CurriculumClass,'findOne').mockReturnValue(query({_id:new Types.ObjectId()}))
  jest.spyOn(Level,'findOne').mockReturnValue(query({title:'Likes and Dislikes',_id:new Types.ObjectId()}))
  jest.spyOn(Lesson,'find').mockReturnValue({select:()=>({limit:()=>({lean:async()=>[{_id:lessonId,xpReward:70}]})})} as never)
  jest.spyOn(Progress,'exists').mockResolvedValue({_id:new Types.ObjectId()})
  jest.spyOn(Progress,'findOne').mockReturnValue(query({likesPractice:state}))
  const update=jest.spyOn(Progress,'updateOne').mockResolvedValue({modifiedCount:1} as never)
  const id=likesPrompts[8].id
  await expect(likesPractice.readState(actor)).resolves.toMatchObject({watched:true,cursor:8,sessionId:id})
  expect(Lesson.find).toHaveBeenCalledWith(expect.objectContaining({
    status:'active', 'settings.reviewStatus':'approved', 'settings.studentPlayable':true,
    'settings.experienceId':'spoken-v2-g04-l01', 'settings.spokenV2Release':'spoken-v2-g04-l01-r1',
  }))
  expect(Student.exists).toHaveBeenCalledWith({_id:actor.id,schoolId:actor.schoolId,grade:4,status:'active'})
  await expect(likesPractice.checkTurn(actor,likesPrompts[9].id)).rejects.toThrow()
  await expect(likesPractice.acknowledge(actor,'',id,'invalid')).rejects.toThrow()
  expect(update).not.toHaveBeenCalled()
  const ticket=await likesPractice.receipt(actor,id)
  await likesPractice.acknowledge(actor,'',id,ticket)
  expect(update).toHaveBeenCalledWith(expect.objectContaining({'likesPractice.cursor':8,'likesPractice.lessonId':lessonId}),
    {$inc:{'likesPractice.cursor':1},$set:{'likesPractice.failedAttemptIds':[]}})
  state.cursor++
  await expect(likesPractice.acknowledge(actor,'',id,ticket)).rejects.toThrow()
  state.watched=false
  await expect(likesPractice.checkTurn(actor,likesPrompts[9].id)).rejects.toThrow()
  expect(update).toHaveBeenCalledTimes(1)
  await expect(likesPractice.readState(actor,'finish')).rejects.toMatchObject({code:'FORBIDDEN'})
  const before=Date.now()
  update.mockResolvedValueOnce({modifiedCount:0} as never)
  await expect(likesPractice.readState(actor,'finish',state.attempt)).rejects.toThrow('Introduction incomplete')
  const finishFilter=update.mock.calls[1][0] as {'likesPractice.started':{$lte:Date}}
  expect(update).toHaveBeenLastCalledWith(expect.objectContaining({
    'likesPractice.lessonId':lessonId,'likesPractice.attempt':state.attempt,'likesPractice.watched':false,
  }),{$set:{'likesPractice.watched':true}})
  const cutoff=finishFilter['likesPractice.started'].$lte.getTime()
  expect(cutoff).toBeGreaterThanOrEqual(before-60000)
  expect(cutoff).toBeLessThanOrEqual(Date.now()-60000)
})

test('final accepted turn completes the canonical level and awards server-owned XP',async()=>{
  const actor={id:String(new Types.ObjectId()),schoolId:String(new Types.ObjectId()),role:'STUDENT'}
  const lessonId=new Types.ObjectId()
  const levelId=new Types.ObjectId()
  const classId=new Types.ObjectId()
  const state={lessonId,watched:true,attempt:'fixture',cursor:11}
  const query=(value:unknown)=>({select:()=>({lean:async()=>value})}) as never
  jest.spyOn(Student,'exists').mockResolvedValue({_id:new Types.ObjectId()})
  jest.spyOn(School,'exists').mockResolvedValue({_id:new Types.ObjectId()})
  jest.spyOn(CurriculumClass,'findOne').mockReturnValue(query({_id:classId}))
  jest.spyOn(Level,'findOne').mockReturnValue(query({title:'Likes and Dislikes',_id:levelId}))
  jest.spyOn(Lesson,'find').mockReturnValue({select:()=>({limit:()=>({lean:async()=>[{_id:lessonId,xpReward:70}]})})} as never)
  jest.spyOn(Progress,'exists').mockResolvedValue({_id:new Types.ObjectId()})
  jest.spyOn(Progress,'findOne').mockReturnValue(query({likesPractice:state}))
  const update=jest.spyOn(Progress,'updateOne').mockResolvedValue({modifiedCount:1} as never)
  update.mockImplementationOnce((async()=> {
    state.cursor++
    return {modifiedCount:1} as never
  }) as never)
  const complete=jest.mocked(ProgressService.completeSpeakingLevel).mockResolvedValue({} as never)
  const id=likesPrompts[11].id
  const ticket=await likesPractice.receipt(actor,id)
  await expect(likesPractice.acknowledge(actor,'',id,ticket)).resolves.toMatchObject({cursor:12,sessionId:null})
  expect(update).toHaveBeenCalledWith(expect.objectContaining({'likesPractice.cursor':11}),
    {$inc:{'likesPractice.cursor':1},$set:{'likesPractice.failedAttemptIds':[]}})
  expect(complete).toHaveBeenCalledWith(actor.id,classId.toString(),levelId.toString(),70)

  const completed={levels:[{levelId,status:'completed'}],likesPractice:state}
  jest.mocked(Progress.findOne).mockReturnValue(query(completed))
  const review=await likesPractice.readState(actor,'start')
  expect(review).toMatchObject({complete:true,watched:true,cursor:0,sessionId:likesPrompts[0].id})
  expect(review.attempt).not.toBe(state.attempt)
  expect(update).toHaveBeenLastCalledWith(expect.objectContaining({'likesPractice.cursor':12}),
    {$set:{likesReview:expect.objectContaining({cursor:0,attempt:review.attempt})}})
  const replay={...state,attempt:review.attempt,cursor:11}
  jest.mocked(Progress.findOne).mockReturnValue(query({...completed,likesReview:replay}))
  await expect(likesPractice.readState(actor,'start')).resolves.toMatchObject({cursor:11,complete:true})
  await expect(likesPractice.acknowledge(actor,'',id,ticket)).rejects.toThrow()
  const replayTicket=await likesPractice.receipt(actor,id)
  update.mockImplementationOnce((async()=>{replay.cursor++;return {modifiedCount:1}}) as never)
  await likesPractice.acknowledge(actor,'',id,replayTicket)
  expect(update).toHaveBeenLastCalledWith(expect.objectContaining({'likesReview.cursor':11}),
    {$inc:{'likesReview.cursor':1},$set:{'likesReview.failedAttemptIds':[]}})
  expect(complete).toHaveBeenCalledTimes(1)
  expect(state.cursor).toBe(12)
})

test('three distinct evaluated misses allow a persisted non-mastery skip and reset for the next word',async()=>{
  const actor={id:String(new Types.ObjectId()),schoolId:String(new Types.ObjectId()),role:'STUDENT'}
  const lessonId=new Types.ObjectId()
  const state={lessonId,watched:true,attempt:'fixture',cursor:0,failedAttemptIds:[] as string[],skippedSessionIds:[] as string[]}
  const query=(value:unknown)=>({select:()=>({lean:async()=>value})}) as never
  jest.spyOn(Student,'exists').mockResolvedValue({_id:new Types.ObjectId()})
  jest.spyOn(School,'exists').mockResolvedValue({_id:new Types.ObjectId()})
  jest.spyOn(CurriculumClass,'findOne').mockReturnValue(query({_id:new Types.ObjectId()}))
  jest.spyOn(Level,'findOne').mockReturnValue(query({title:'Likes and Dislikes',_id:new Types.ObjectId()}))
  jest.spyOn(Lesson,'find').mockReturnValue({select:()=>({limit:()=>({lean:async()=>[{_id:lessonId,xpReward:70}]})})} as never)
  jest.spyOn(Progress,'exists').mockResolvedValue({_id:new Types.ObjectId()})
  jest.spyOn(Progress,'findOne').mockReturnValue(query({likesPractice:state}))
  const update=jest.spyOn(Progress,'updateOne').mockImplementation((async(_filter:unknown,operation:unknown)=>{
    const change=operation as unknown as {
      $addToSet?:Record<string,unknown>
      $inc?:Record<string,number>
      $set?:Record<string,unknown>
    }
    const attempt=change.$addToSet?.['likesPractice.failedAttemptIds']
    if(typeof attempt==='string'&&!state.failedAttemptIds.includes(attempt)&&state.failedAttemptIds.length<3) {
      state.failedAttemptIds.push(attempt)
      return {modifiedCount:1} as never
    }
    const skipped=change.$addToSet?.['likesPractice.skippedSessionIds']
    if(typeof skipped==='string'&&!state.skippedSessionIds.includes(skipped)&&state.failedAttemptIds.length>=3) {
      state.skippedSessionIds.push(skipped)
      state.cursor+=1
      state.failedAttemptIds=[]
      return {modifiedCount:1} as never
    }
    if(change.$set?.['likesPractice.failedAttemptIds'])state.failedAttemptIds=[]
    return {modifiedCount:0} as never
  }) as never)
  const attemptIds=[
    '00000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000002',
    '00000000-0000-4000-8000-000000000003',
  ]
  for(const attemptId of attemptIds)await likesPractice.recordUnsuccessfulAttempt(actor,likesPrompts[0].id,attemptId)
  await likesPractice.recordUnsuccessfulAttempt(actor,likesPrompts[0].id,attemptIds[0])
  expect((await likesPractice.readState(actor)).skipAvailable).toBe(true)

  const skipped=await likesPractice.skipUnmasteredPrompt(actor,likesPrompts[0].id)
  expect(skipped).toMatchObject({
    cursor:1,failedAttempts:0,skipAvailable:false,sessionId:likesPrompts[1].id,
    skippedSessionIds:[likesPrompts[0].id],
  })
  expect(jest.mocked(ProgressService.completeSpeakingLevel)).not.toHaveBeenCalled()
  expect(update).toHaveBeenCalledTimes(5)
})

test('independent speaking assessment cannot be skipped after repeated unsuccessful answers',async()=>{
  const actor={id:String(new Types.ObjectId()),schoolId:String(new Types.ObjectId()),role:'STUDENT'}
  const lessonId=new Types.ObjectId()
  const state={lessonId,watched:true,attempt:'fixture',cursor:8,
    failedAttemptIds:['one','two','three'],skippedSessionIds:[] as string[]}
  const query=(value:unknown)=>({select:()=>({lean:async()=>value})}) as never
  jest.spyOn(Student,'exists').mockResolvedValue({_id:new Types.ObjectId()})
  jest.spyOn(School,'exists').mockResolvedValue({_id:new Types.ObjectId()})
  jest.spyOn(CurriculumClass,'findOne').mockReturnValue(query({_id:new Types.ObjectId()}))
  jest.spyOn(Level,'findOne').mockReturnValue(query({title:'Likes and Dislikes',_id:new Types.ObjectId()}))
  jest.spyOn(Lesson,'find').mockReturnValue({select:()=>({limit:()=>({lean:async()=>[{_id:lessonId,xpReward:70}]})})} as never)
  jest.spyOn(Progress,'exists').mockResolvedValue({_id:new Types.ObjectId()})
  jest.spyOn(Progress,'findOne').mockReturnValue(query({likesPractice:state}))
  const update=jest.spyOn(Progress,'updateOne').mockResolvedValue({modifiedCount:0} as never)

  expect((await likesPractice.readState(actor)).skipAvailable).toBe(false)
  await expect(likesPractice.skipUnmasteredPrompt(actor,likesPrompts[8].id)).rejects.toMatchObject({
    code:'FORBIDDEN',
  })
  expect(update).not.toHaveBeenCalled()
})

test('only approved playable activity lessons are eligible after the spoken release',()=>{
  const approved={reviewStatus:'approved',studentPlayable:true}
  expect(approvedClassFourActivity(approved)).toBe(true)
  expect(approvedClassFourActivity(undefined)).toBe(false)
  expect(approvedClassFourActivity({...approved,studentPlayable:false})).toBe(false)
  expect(approvedClassFourActivity({...approved,reviewStatus:'pending'})).toBe(false)
  expect(approvedClassFourActivity({...approved,spokenV2Release:'unsupported'})).toBe(false)
})
