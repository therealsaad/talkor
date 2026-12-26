import { Level } from '../../src/models/Level'
import { ProgressService } from '../../src/services/progress.service'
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
      const ticket=await reviewReceipt(actor,id,'login')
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

it('requires the exact local acceptance fixture and an active published first level', async () => {
  const school = await School.create({code:'QA3',name:'Acceptance',passwordHash:'fixture'})
  const student = await Student.create({schoolId:school.id,fullName:'Fresh learner',grade:2,rollNumber:'2',passwordHash:'fixture'})
  const grade = await CurriculumClass.findOneAndUpdate({grade:2}, {$setOnInsert:{name:'Class 2',order:2}}, {upsert:true,new:true})
  const actor = {role:'STUDENT',id:student.id,schoolId:school.id}
  const previous = process.env
  const uri = env.mongodbUri
  try {
    process.env = {...previous,NODE_ENV:'development',C2_REVIEW_STUDENT_ID:student.id,C2_REVIEW_SCHOOL_ID:school.id}
    Object.assign(env,{mongodbUri:'mongodb://127.0.0.1:27018/talkora_c2_home_acceptance'})
    await expect(reviewState(actor,'start')).rejects.toMatchObject({statusCode:403})
    const level = await Level.create({classId:grade.id,number:1,title:'Greetings and Manners',place:'Class',order:1,status:'active',availability:'PUBLISHED'})
    const second = await Level.create({classId:grade.id,number:2,title:'My Home',place:'Home',order:2,status:'active',availability:'PUBLISHED',requiredLevelId:level.id})
    expect(greetingsReviewFlag(student.id,school.id,2)).toEqual({greetingsReview:true})
    await expect(reviewState(actor,'start')).resolves.toMatchObject({watched:false,cursor:0})
    await expect(reviewState({...actor,id:school.id})).rejects.toMatchObject({statusCode:403})
    await Level.updateOne({_id:level.id},{$set:{availability:'UPCOMING'}})
    await expect(reviewState(actor)).rejects.toMatchObject({statusCode:403})
    await Level.updateOne({_id:level.id},{$set:{availability:'PUBLISHED'}})
    await expect(reviewState(actor,'start')).resolves.toMatchObject({watched:false,cursor:0})
    await Progress.updateOne({studentId:actor.id},{$set:{'greetingsReview.started':new Date(Date.now()-91000)}})
    await reviewState(actor,'finish')
    for(const [cursor,{id}] of turns.entries()){
      await checkReviewTurn(actor,id)
      const ticket=await reviewReceipt(actor,id,'login')
      if(cursor===turns.length-1){
        const failure=jest.spyOn(ProgressService,'_unlockNextLevel').mockRejectedValueOnce(new Error('Interrupted after cursor write'))
        try{await expect(acknowledgeReview(actor,'login',id,ticket)).rejects.toThrow('Interrupted after cursor write')}
        finally{failure.mockRestore()}
        await expect(reviewState(actor)).resolves.toMatchObject({cursor:turns.length,turn:null})
        await expect(acknowledgeReview(actor,'login',id,ticket)).resolves.toMatchObject({cursor:turns.length})
      }else{
        await acknowledgeReview(actor,'login',id,ticket)
        await expect(reviewState(actor)).resolves.toMatchObject({cursor:cursor+1})
      }
    }
    const completed=await Progress.findOne({studentId:actor.id}).lean()
    expect(completed?.levels.find(item=>item.levelId.equals(level.id))).toMatchObject({status:'completed'})
    expect(completed?.levels.find(item=>item.levelId.equals(second.id))).toMatchObject({status:'unlocked'})
    process.env.NODE_ENV='production'
    expect(greetingsReviewFlag(student.id,school.id,2)).toEqual({})
  } finally {
    process.env = previous
    Object.assign(env,{mongodbUri:uri})
  }
})
