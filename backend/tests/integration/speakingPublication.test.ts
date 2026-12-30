import { CurriculumClass } from '../../src/models/CurriculumClass'
import { ProgressService } from '../../src/services/progress.service'
﻿import request from 'supertest'
import { createApp } from '../../src/app'
import { School } from '../../src/models/School'
import { Student } from '../../src/models/Student'
import { Progress } from '../../src/models/Progress'
import { Lesson } from '../../src/models/Lesson'
import { Level } from '../../src/models/Level'
import { pinLookup } from '../../src/utils/student-pin'
import { hashPassword } from '../../src/utils/password'
import { VoiceWarmupService } from '../../src/services/voice-warmup.service'
import { likesPractice, retellingPractice } from '../../src/services/likes-practice'
import { publishSpeakingLevel } from '../../src/scripts/publish-speaking-level'
import story from '../../src/curriculum/spoken-v2/retelling-intro.json'
import likes from '../../src/curriculum/spoken-v2/likes-intro.json'
import { connectReplicaSetTestDatabase, clearTestDatabase, disconnectTestDatabase } from './dbTestUtils'

beforeAll(connectReplicaSetTestDatabase,90000)
afterEach(async()=>{jest.restoreAllMocks(); await clearTestDatabase()})
afterAll(disconnectTestDatabase,60000)

async function approvals(grade:4|6) {
  const {snapshot,pending}=await publishSpeakingLevel(grade,false,{})
  expect(pending).toHaveLength(5)
  return Object.fromEntries(pending.map(g=>['TALKORA_CLASS'+grade+'_'+g+'_APPROVED',snapshot]))
}

it('cannot activate a missing film even with all five fixture approvals',async()=>{
  jest.replaceProperty(story,'accepted',false)
  await expect(publishSpeakingLevel(6,true,await approvals(6))).rejects.toThrow('blocked')
  expect(await Level.countDocuments()).toBe(0)
})

it.each([[4,false],[6,false],[4,true],[6,true]] as const)('publishes grade %i after review and resumes the PIN student (legacy %s)',async (grade,legacy)=>{
  // Substitute an available MP4 only in this disposable replica-set fixture.
  if(grade===6) {
    jest.replaceProperty(story,'accepted',true)
    jest.replaceProperty(story,'durationSeconds',likes.durationSeconds)
    jest.replaceProperty(story,'source',likes.source)
  }
  jest.spyOn(VoiceWarmupService,'schedule').mockImplementation(()=>undefined)
  const app=createApp()
  const school=await School.create({name:'Fixture school',code:'TESTC'+grade,passwordHash:'fixture'})
  const pin='58291'
  const student=await Student.create({schoolId:school.id,fullName:'Test learner',grade,rollNumber:'1',
    passwordHash:await hashPassword(pin),pinLookup:pinLookup(pin)})
  const actor={role:'STUDENT',id:student.id,schoolId:school.id}
  const practice=grade===4?likesPractice:retellingPractice
  const field=grade===4?'likesPractice':'retellingPractice'
  const route=grade===4?'/student/likes-and-dislikes':'/student/story-retelling'
  const login=async()=> 'Bearer '+(await request(app).post('/api/auth/student/pin-login').send({pin}).expect(200)).body.data.token
  const next=async(token:string)=>(await request(app).get('/api/students/me/next-lesson').set('Authorization',token).expect(200)).body.data
  const auth=await login()
  expect(await next(auth)).toMatchObject({grade,blocked:true,lessonId:null,complete:false})
  await expect(publishSpeakingLevel(grade,true,{})).rejects.toThrow('blocked')
  let saved
  if(legacy){
    const status=grade===4?'active':'draft'
    const parent=await CurriculumClass.create({grade,name:'Class '+grade,order:grade,status})
    const titles=['My Favourite Things','All About My Partner',"Let's Order",'On My Calendar',
      'Let Me Help You','Familiar Folk Tales','My Special Moment','Using Our Voices for Good']
    for(const [index,title] of titles.entries()){
      const number=index+1
      const level=await Level.create({classId:parent.id,number,order:number,unitNumber:number,title,place:title,status,
        curriculumVersion:grade===4?'class4-term1-v1':'class6-unpublished',availability:grade===4&&number<=4?'PUBLISHED':'UPCOMING'})
      if(number<=4) await Lesson.create({levelId:level.id,title,order:1,status:'active'})
    }
    if(grade===4){
      const progress=await ProgressService.getForStudent(student.id,parent.id)
      await Progress.updateOne({_id:progress._id},{$set:{'levels.0.status':'completed','levels.1.status':'in-progress',xp:150}})
      saved=await Progress.findById(progress._id).lean()
    }
    const plan=(await publishSpeakingLevel(grade,false)).manifest.plan
    expect(plan).toMatchObject({retainLegacyLessons:true,markUpcoming:grade===4?[2,3,4]:[],createUpcoming:[9,10]})
  }
  const gates=await approvals(grade)
  await publishSpeakingLevel(grade,true,gates)
  await expect(publishSpeakingLevel(grade,true,gates)).rejects.toThrow('blocked')
  expect(await Lesson.countDocuments()).toBe(legacy?5:1)
  if(saved)expect(await Progress.findById(saved._id).lean()).toEqual(saved)
  expect(await Level.countDocuments({availability:'UPCOMING'})).toBe(9)
  expect(await next(auth)).toMatchObject({grade,studentRoute:route,complete:false})
  const map=(await request(app).get('/api/students/me/curriculum').set('Authorization',auth).expect(200)).body.data.units
  expect(map[0].status).toBe('CURRENT')
  expect(map.slice(1).map((u:{status:string})=>u.status)).toEqual(Array(legacy&&grade===6?2:9).fill('LOCKED'))
  await expect(practice.readState({...actor,schoolId:student.id},'start')).rejects.toThrow()
  const first=await practice.readState(actor,'start')
  await expect(practice.checkTurn(actor,first.sessionId!)).rejects.toThrow()
  await expect(practice.readState(actor,'finish',first.attempt)).rejects.toThrow('Introduction incomplete')
  await Progress.updateOne({studentId:student.id},{$set:{[field+'.started']:new Date(Date.now()-91000)}})
  await practice.readState(actor,'finish',first.attempt)
  const ticket=await practice.receipt(actor,first.sessionId!)
  await practice.acknowledge(actor,auth,first.sessionId!,ticket)
  await expect(practice.acknowledge(actor,auth,first.sessionId!,ticket)).rejects.toThrow()
  await publishSpeakingLevel(grade,true,await approvals(grade))
  expect(await next(await login())).toMatchObject({studentRoute:route})
  let state=await practice.readState(actor,'start')
  expect(state).toMatchObject({watched:true,cursor:1})
  for(let i=1;state.sessionId && i<40;i++){
    const id=state.sessionId
    state=await practice.acknowledge(actor,auth,id,await practice.receipt(actor,id))
  }
  expect(state.sessionId).toBeNull()
  if(saved)expect((await Progress.findById(saved._id))?.xp).toBe(150)
  expect(await next(auth)).toMatchObject({blocked:true,lessonId:null})
  expect(await practice.readState(actor,'start')).toMatchObject({complete:true,watched:true,cursor:0})
},60000)
