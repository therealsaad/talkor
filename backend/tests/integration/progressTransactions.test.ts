import {connectReplicaSetTestDatabase,disconnectTestDatabase} from './dbTestUtils'
import {School} from '../../src/models/School'
import {Student} from '../../src/models/Student'
import {CurriculumClass} from '../../src/models/CurriculumClass'
import {Level} from '../../src/models/Level'
import {Lesson} from '../../src/models/Lesson'
import {Activity} from '../../src/models/Activity'
import {Progress} from '../../src/models/Progress'
import {ActivityAttempt} from '../../src/models/ActivityAttempt'
import {LearningEvent} from '../../src/models/LearningEvent'
import {hashPassword} from '../../src/utils/password'
import {ProgressService} from '../../src/services/progress.service'
import {requireMongoTransactionSupport} from '../../src/config/mongo-transaction-support'
import type {ICurriculumClass} from '../../src/models/CurriculumClass'
import type {ILevel} from '../../src/models/Level'
import type {ILesson} from '../../src/models/Lesson'
import type {IActivity} from '../../src/models/Activity'

jest.setTimeout(90_000)

type CurriculumFixture={
 klass:ICurriculumClass
 level:ILevel
 lesson:ILesson
 first:IActivity
 second:IActivity
}
let curriculum:CurriculumFixture

beforeAll(async()=>{
 await connectReplicaSetTestDatabase()
 const klass=await CurriculumClass.create({
  grade:4,name:'Transaction Class',order:4,status:'active',
 })
 const level=await Level.create({
  classId:klass._id,number:1,order:1,title:'Atomic Level',place:'School',
  availability:'PUBLISHED',status:'active',
 })
 const lesson=await Lesson.create({
  levelId:level._id,title:'Atomic Lesson',order:1,status:'active',
 })
 const [first,second]=await Promise.all([
  Activity.create({
   lessonId:lesson._id,type:'MCQ',stage:'FINAL_CHALLENGE',title:'Atomic Activity A',
   prompt:'Choose YES',order:1,answer:'YES',xp:10,required:true,core:true,status:'active',
  }),
  Activity.create({
   lessonId:lesson._id,type:'MCQ',stage:'FINAL_CHALLENGE',title:'Atomic Activity B',
   prompt:'Choose YES',order:2,answer:'YES',xp:10,required:true,core:true,status:'active',
  }),
 ])
 curriculum={klass,level,lesson,first,second}
})
afterAll(async()=>disconnectTestDatabase())

async function seed(){
 const school=await School.create({
  name:'Transaction School',code:`TX${Date.now().toString().slice(-8)}`,
  passwordHash:await hashPassword('school-password'),status:'active',
 })
 const student=await Student.create({
  schoolId:school._id,fullName:'Concurrent Student',rollNumber:'TX-01',
  grade:4,passwordHash:await hashPassword('student-password'),
  avatarType:'BOY',status:'active',
 })
 const {klass,level,lesson,first,second}=curriculum
 await ProgressService.ensureProgress(student._id.toString(),klass._id.toString())
 const submit=(activityId:string,idempotencyKey:string)=>ProgressService.submitAttempt({
  studentId:student._id.toString(),activityId,answer:'YES',
  startedAt:new Date(Date.now()-1000),hintsUsed:0,idempotencyKey,
 })
 return {student,klass,level,lesson,first,second,submit}
}

describe('transactional progress under concurrent replicas',()=>{
 it('confirms the test Mongo topology supports transactions',async()=>{
  await expect(requireMongoTransactionSupport()).resolves.toBeUndefined()
 })

 it('preserves two different activity completions and XP when writes race on one Progress document',async()=>{
  const {student,klass,level,lesson,first,second,submit}=await seed()
  const results=await Promise.all([
   submit(first._id.toString(),'parallel-a'),
   submit(second._id.toString(),'parallel-b'),
  ])
  expect(results.every(x=>x.alreadyProcessed===false)).toBe(true)

  const progress=await Progress.findOne({studentId:student._id,classId:klass._id}).lean()
  const levelRow=progress?.levels.find(x=>x.levelId.equals(level._id))
  const lessonRow=levelRow?.lessons.find(x=>x.lessonId.equals(lesson._id))
  expect(lessonRow?.completedActivityIds.map(String).sort()).toEqual(
   [first._id.toString(),second._id.toString()].sort())
  expect(lessonRow?.completed).toBe(true)
  expect(levelRow?.status).toBe('completed')
  expect(progress?.xp).toBe(20)
  expect(await ActivityAttempt.countDocuments({studentId:student._id})).toBe(2)
  expect(await LearningEvent.countDocuments({studentId:student._id,type:'activity_completed'})).toBe(2)
  expect(await LearningEvent.countDocuments({studentId:student._id,type:'lesson_completed'})).toBe(1)
  expect(await LearningEvent.countDocuments({studentId:student._id,type:'level_completed'})).toBe(1)
 })

 it('retries a concurrent attempt-number collision without losing an attempt or awarding duplicate XP',async()=>{
  const {student,klass,first,submit}=await seed()
  const results=await Promise.all([
   submit(first._id.toString(),'same-activity-a'),
   submit(first._id.toString(),'same-activity-b'),
  ])
  expect(results.every(x=>x.alreadyProcessed===false)).toBe(true)

  const attempts=await ActivityAttempt.find({studentId:student._id,activityId:first._id})
   .sort({attemptNumber:1}).lean()
  expect(attempts.map(x=>x.attemptNumber)).toEqual([1,2])
  const progress=await Progress.findOne({studentId:student._id,classId:klass._id}).lean()
  expect(progress?.xp).toBe(10)
  const lesson=progress?.levels[0]?.lessons[0]
  expect(lesson?.completedActivityIds.map(String)).toEqual([first._id.toString()])
  expect(lesson?.totalTimeMs).toBeGreaterThanOrEqual(600)
 })

 it('returns one committed result for concurrent replay of the same idempotency key',async()=>{
  const {student,klass,first,submit}=await seed()
  const results=await Promise.all([
   submit(first._id.toString(),'one-idempotency-key'),
   submit(first._id.toString(),'one-idempotency-key'),
  ])
  expect(results.filter(x=>x.alreadyProcessed===false)).toHaveLength(1)
  expect(results.filter(x=>x.alreadyProcessed===true)).toHaveLength(1)
  expect(await ActivityAttempt.countDocuments({studentId:student._id,idempotencyKey:'one-idempotency-key'})).toBe(1)
  const progress=await Progress.findOne({studentId:student._id,classId:klass._id}).lean()
  expect(progress?.xp).toBe(10)
  expect(await LearningEvent.countDocuments({studentId:student._id,type:'activity_completed'})).toBe(1)
 })
})
