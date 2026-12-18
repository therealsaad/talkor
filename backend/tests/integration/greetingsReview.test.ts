import { greetingsReviewFlag } from '../../src/services/auth.service'
import { connectTestDatabase, disconnectTestDatabase } from './dbTestUtils'
import { env } from '../../src/config/env'
import { Student } from '../../src/models/Student'
import { Progress } from '../../src/models/Progress'
import { School } from '../../src/models/School'
import { CurriculumClass } from '../../src/models/CurriculumClass'
import { reviewState, reviewReceipt, acknowledgeReview, checkReviewTurn, turns } from '../../src/services/greetings-review'

beforeAll(connectTestDatabase)
afterAll(disconnectTestDatabase)

it('keeps the unpublished review isolated, video-first, sequential and unscored',async()=>{
  const school=await School.create({code:'QA2',name:'Review',passwordHash:'fixture'})
  const student=await Student.create({schoolId:school.id,fullName:'Learner',grade:2,rollNumber:'1',passwordHash:'fixture'})
  await CurriculumClass.create({name:'Class 2',grade:2,order:2})
  const actor={role:'STUDENT',id:student.id,schoolId:school.id}
  const previous=process.env
  const uri=env.mongodbUri
  try{
    // The connection is already open to the disposable test server.
    process.env={...previous,C2_REVIEW_STUDENT_ID:student.id,C2_REVIEW_SCHOOL_ID:school.id}
    Object.assign(env,{mongodbUri:'mongodb://127.0.0.1:27018/talkora_c2_visual_review'})
    await expect(reviewState(actor)).rejects.toThrow()
    expect(greetingsReviewFlag(student.id,school.id,2)).toEqual({})
    process.env.NODE_ENV='development'
    expect(greetingsReviewFlag(student.id,school.id,2)).toEqual({greetingsReview:true})
    expect(greetingsReviewFlag(student.id,school.id,1)).toEqual({})
    expect(greetingsReviewFlag(student.id,'other',2)).toEqual({})
    await expect(reviewState({...actor,role:'TEACHER'})).rejects.toThrow()
    await expect(reviewState({...actor,schoolId:'other'})).rejects.toThrow()
    expect((await reviewState(actor,'start')).watched).toBe(false)
    await expect(reviewState(actor,'finish')).rejects.toThrow()
    await expect(checkReviewTurn(actor,turns[0].id)).rejects.toThrow()
    const interruptedAt=new Date(Date.now()-91_000)
    await Progress.updateOne({studentId:actor.id},{$set:{'greetingsReview.started':interruptedAt}})
    expect((await reviewState(actor,'start')).watched).toBe(false)
    const restarted=await Progress.findOne({studentId:actor.id}).select('greetingsReview.started').lean()
    expect(restarted!.greetingsReview!.started!.getTime()).toBeGreaterThan(interruptedAt.getTime())
    await expect(reviewState(actor,'finish')).rejects.toThrow()
    await Progress.updateOne({studentId:actor.id},{$set:{'greetingsReview.started':new Date(Date.now()-91000)}})
    expect((await reviewState(actor,'finish')).watched).toBe(true)
    await expect(checkReviewTurn(actor,turns[1].id)).rejects.toThrow()
    for(const [cursor,{id}] of turns.entries()){
      await checkReviewTurn(actor,id)
      const ticket=reviewReceipt(id,'login')
      await expect(acknowledgeReview(actor,'different',id,ticket)).rejects.toThrow()
      const ack=()=>acknowledgeReview(actor,'login',id,ticket)
      expect((await ack()).cursor).toBe(cursor+1)
      expect((await ack()).cursor).toBe(cursor+1)
      expect((await reviewState(actor,'start')).cursor).toBe(cursor+1)
    }
    expect((await reviewState(actor)).turn).toBeNull()
    expect(await Progress.findOne({studentId:actor.id}).lean()).toMatchObject({xp:0,stars:0,levels:[]})
  }finally{
    process.env=previous
    Object.assign(env,{mongodbUri:uri})
  }
})
