import request from 'supertest'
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

it.each([4,6] as const)('publishes grade %i only after review and resumes the PIN student',async grade=>{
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
  const gates=await approvals(grade)
  await publishSpeakingLevel(grade,true,gates)
  await expect(publishSpeakingLevel(grade,true,gates)).rejects.toThrow('blocked')
  expect(await Lesson.countDocuments()).toBe(1)
  expect(await Level.countDocuments({availability:'UPCOMING'})).toBe(9)
  expect(await next(auth)).toMatchObject({grade,studentRoute:route,complete:false})
  const map=(await request(app).get('/api/students/me/curriculum').set('Authorization',auth).expect(200)).body.data.units
  expect(map[0].status).toBe('CURRENT')
  expect(map.slice(1).map((u:{status:string})=>u.status)).toEqual(Array(9).fill('LOCKED'))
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
  expect(await next(auth)).toMatchObject({blocked:true,lessonId:null})
  expect(await practice.readState(actor,'start')).toMatchObject({complete:true,watched:true,cursor:0})
},60000)
