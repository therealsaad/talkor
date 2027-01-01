import { AzureVoiceProvider } from '../../src/providers/voice/AzureVoiceProvider'
import * as speech from '../../src/providers/speech'
import { env } from '../../src/config/env'
﻿import request from 'supertest'
import mongoose from 'mongoose'
import { createApp } from '../../src/app'
import { CurriculumClass } from '../../src/models/CurriculumClass'
import { Lesson } from '../../src/models/Lesson'
import { Level } from '../../src/models/Level'
import { Progress } from '../../src/models/Progress'
import { School } from '../../src/models/School'
import { Student } from '../../src/models/Student'
import { directionsScope, ownerRelease } from '../../src/scripts/owner-speaking-release'
import { class2Release } from '../../src/scripts/inspect-class2-release'
import { directionsPractice, likesPractice, marketPractice, retellingPractice } from '../../src/services/likes-practice'
import { VoiceWarmupService } from '../../src/services/voice-warmup.service'
import { pinLookup } from '../../src/utils/student-pin'
import { hashPassword } from '../../src/utils/password'
import { connectReplicaSetTestDatabase, clearTestDatabase, disconnectTestDatabase } from './dbTestUtils'

beforeAll(connectReplicaSetTestDatabase,90000)
afterEach(async()=>{jest.restoreAllMocks();await clearTestDatabase()})
afterAll(disconnectTestDatabase,60000)

it('keeps the owner scope separate from the five-gate publisher and rejects stale approvals',async()=>{
  const report=await ownerRelease(2,false,{})
  const approvals={TALKORA_CLASS2_OWNER_APPROVAL:'class2-sequence-r1:'+report.snapshot}
  await expect(class2Release(true,approvals)).rejects.toThrow('blocked')
  await expect(ownerRelease(2,true,{TALKORA_CLASS2_OWNER_APPROVAL:report.snapshot})).rejects.toThrow('blocked')
  await ownerRelease(2,true,approvals)
  await expect(ownerRelease(2,true,approvals)).rejects.toThrow('blocked')
  expect(await Level.countDocuments()).toBe(3)
})

it.each([4,6] as const)('preserves grade %i legacy records and verifies scoped PIN practice',async grade=>{
  jest.spyOn(VoiceWarmupService,'schedule').mockImplementation(()=>undefined)
  const app=createApp()
  const school=await School.create({name:'Test school',code:'OWNER'+grade,passwordHash:'fixture'})
  const pin='71982'
  const student=await Student.create({schoolId:school.id,fullName:'Test student',rollNumber:'1',grade,
    passwordHash:await hashPassword(pin),pinLookup:pinLookup(pin)})
  const actor={role:'STUDENT',id:student.id,schoolId:school.id}
  const status=grade===4?'active':'draft'
  const parent=await CurriculumClass.create({name:'Class '+grade,grade,order:grade,status})
  const titles=['My Favourite Things','All About My Partner',"Let's Order",'On My Calendar']
  for(const [index,title] of titles.entries()){
    const number=index+1
    const l=await Level.create({classId:parent.id,title,place:title,order:number,number,unitNumber:number,status,
      availability:grade===4?'PUBLISHED':'UPCOMING',curriculumVersion:grade===4?'class4-term1-v1':'class6-unpublished'})
    await Lesson.create({levelId:l.id,title,status:'active',order:1})
  }
  const before=await Level.find().sort('number').lean()
  const legacy=await Lesson.find().sort('_id').lean()
  const dry=await ownerRelease(grade,false,{})
  expect(dry.blockers).toEqual([])
  expect(dry.pending).toEqual(['OWNER'])
  const scope=grade===4?'class4-parallel-r1':'class6-teaching-only-r1'
  await expect(ownerRelease(grade,true,{})).rejects.toThrow('blocked')
  await ownerRelease(grade,true,{['TALKORA_CLASS'+grade+'_OWNER_APPROVAL']:scope+':'+dry.snapshot})
  expect(await Lesson.find({order:1}).sort('_id').lean()).toEqual(legacy)
  if(grade===4)expect(await Level.find().sort('number').lean()).toEqual(before)
  if(grade===6){
    const preview=await ownerRelease(6,false,{},undefined,true)
    expect(preview.blockers).toEqual([])
    await expect(ownerRelease(6,true,{TALKORA_CLASS6_OWNER_APPROVAL:scope+':'+preview.snapshot},undefined,true)).rejects.toThrow('blocked')
    await ownerRelease(6,true,{TALKORA_CLASS6_OWNER_APPROVAL:directionsScope+':'+preview.snapshot},undefined,true)
    expect(await Lesson.find({order:1}).sort('_id').lean()).toEqual(legacy)
    await expect(directionsPractice.readState(actor,'start')).rejects.toThrow()
  }
  const token='Bearer '+(await request(app).post('/api/auth/student/pin-login').send({pin}).expect(200)).body.data.token
  const next=async()=>(await request(app).get('/api/students/me/next-lesson').set('Authorization',token).expect(200)).body.data
  if(grade===6)await request(app).post('/api/spoken-v2-student/directions/start').expect(401)
  expect((await next()).studentRoute).toBe(grade===4?'/student/likes-and-dislikes':'/student/story-retelling')
  const initial=await Progress.findOne({studentId:student.id}).lean()
  const start=async(path:string)=>(await request(app).post('/api/spoken-v2-student/'+path+'/start').set('Authorization',token).expect(200)).body.data
  const garden=async(path:string)=>(await request(app).get('/api/spoken-v2-student/'+path).set('Authorization',token).expect(200)).body.data
  const practice=grade===4?likesPractice:retellingPractice
  await expect(practice.readState({...actor,schoolId:student.id},'start')).rejects.toThrow()
  async function verifyVoice(sessionId:string,transcript:string){
    jest.replaceProperty(process,'env',{...process.env,AZURE_SPEECH_KEY:'synthetic-fixture'})
    jest.replaceProperty(env,'speechProvider','sarvam')
    jest.replaceProperty(env,'sarvamSttModel','saaras:v4')
    jest.replaceProperty(env,'sarvamApiKey','synthetic-fixture')
    const audio=Buffer.alloc(16044)
    audio.write('RIFF'); audio.writeUInt32LE(audio.length-8,4); audio.write('WAVEfmt ',8)
    audio.writeUInt32LE(16,16); audio.writeUInt16LE(1,20); audio.writeUInt16LE(1,22)
    audio.writeUInt32LE(16000,24); audio.writeUInt32LE(32000,28); audio.writeUInt16LE(2,32)
    audio.writeUInt16LE(16,34); audio.write('data',36); audio.writeUInt32LE(audio.length-44,40)
    const azure=jest.spyOn(AzureVoiceProvider.prototype,'synthesizeStream').mockImplementation(async()=>({
      provider:'azure',contentType:'audio/wav',
      body:new ReadableStream<Uint8Array>({start(c){c.enqueue(new Uint8Array(audio));c.close()}})
    }))
    jest.spyOn(speech,'getSpeechProvider').mockReturnValue({name:'sarvam',transcribe:async()=>({available:true,transcript,languageCode:'en-IN'})})
    const url='/api/spoken-v2-student/'
    const prompt=await request(app).post(url+'prompt').set('Authorization',token).send({sessionId,locale:'en'}).expect(200)
    expect(azure).toHaveBeenCalled()
    const calls=azure.mock.calls.length
    await request(app).post(url+'prompt').send({sessionId,locale:'en'}).expect(401)
    const repeat=await request(app).post(url+'prompt').set('Authorization',token).send({sessionId,locale:'en'}).expect(200)
    expect(repeat.body.data.audioBase64).toEqual(expect.any(String))
    expect(repeat.body.data.audioBase64).toBe(prompt.body.data.audioBase64)
    expect(azure).toHaveBeenCalledTimes(calls)
    const response=await request(app).post(url+'turn').set('Authorization',token)
      .field('sessionId',sessionId).field('locale','en').field('ticket',prompt.body.data.ticket)
      .field('turnAttemptId',crypto.randomUUID()).field('durationMs','500').attach('audio',audio,{filename:'fixture.wav',contentType:'audio/wav'}).expect(200)
    expect(response.body.data).toMatchObject({advance:true,heard:true,ticket:expect.any(String)})
    await request(app).post(url+(grade===4?'market':sessionId.startsWith('spoken-v2-g06-l02-')?'directions':'retelling')+'/ack').set('Authorization',token)
      .send({sessionId,ticket:response.body.data.ticket}).expect(200)
  }
  async function finishTurns(p:typeof practice){
    let state=await p.readState(actor)
    while(state.sessionId && state.cursor<30){
      const id=state.sessionId
      state=await p.acknowledge(actor,token,id,await p.receipt(actor,id))
    }
    return state
  }
  if(grade===4){
    await expect(marketPractice.readState(actor,'start')).rejects.toThrow()
    expect(await garden('likes')).toMatchObject({eligible:true,complete:false})
    expect(await garden('market')).toMatchObject({eligible:false})
    for(const [name,p] of [['likes',likesPractice],['market',marketPractice]] as const){
      const state=await start(name)
      await expect(p.readState(actor,'finish',state.attempt)).rejects.toThrow()
      await Progress.updateOne({studentId:student.id},{$set:{[name+'Practice.started']:new Date(Date.now()-101000)}})
      await p.readState(actor,'finish',state.attempt)
      if(name==='market')await verifyVoice(state.sessionId,'The customer buys tomatoes.')
      expect((await finishTurns(p)).complete).toBe(true)
      if(name==='likes'){
        expect((await next()).studentRoute).toBe('/student/market-and-money')
        expect(await garden('likes')).toMatchObject({eligible:true,complete:true})
        expect(await garden('market')).toMatchObject({eligible:true,complete:false})
      }
    }
    expect((await marketPractice.readState(actor)).cursor).toBe(21)
    const earned=await Progress.findOne({studentId:student.id}).lean()
    for(const [name,p] of [['likes',likesPractice],['market',marketPractice]] as const){
      const replay=await start(name)
      expect(replay).toMatchObject({complete:true,cursor:0,watched:false})
      await expect(p.readState(actor,'finish',replay.attempt)).rejects.toThrow('Introduction incomplete')
      await Progress.updateOne({studentId:student.id},{$set:{[name+'Review.started']:new Date(Date.now()-120_000)}})
      const afterFilm=await p.readState(actor,'finish',replay.attempt)
      expect(afterFilm).toMatchObject({complete:true,cursor:0,watched:true})
      const id=afterFilm.sessionId
      if(!id)throw new Error('Replay did not resume its first speaking checkpoint')
      await p.acknowledge(actor,token,id,await p.receipt(actor,id))
      expect(await start(name)).toMatchObject({complete:true,cursor:1,watched:true})
    }
    const reviewed=await Progress.findOne({studentId:student.id}).lean()
    expect(reviewed?.likesPractice).toEqual(earned?.likesPractice)
    expect(reviewed?.marketPractice).toEqual(earned?.marketPractice)
    expect(await garden('market')).toMatchObject({eligible:true,complete:true})
  }else{
    const state=await start('retelling')
    expect(state).toMatchObject({watched:false,teachingOnly:true,cursor:0})
    await expect(retellingPractice.readState(actor,'finish',state.attempt)).rejects.toThrow()
    await verifyVoice(state.sessionId,'First, a boy went to the river.')
    expect(await finishTurns(retellingPractice)).toMatchObject({cursor:11,sessionId:null,complete:false,watched:false})
    await expect(retellingPractice.checkTurn(actor,'spoken-v2-g06-l01-s12')).rejects.toThrow()
    const route=await next()
    expect(route.studentRoute).toBe('/student/giving-directions')
    await request(app).get('/api/students/me/lessons/'+route.lessonId).set('Authorization',token).expect(200)
    await expect(directionsPractice.readState({...actor,schoolId:student.id},'start')).rejects.toThrow()
    const first=await start('directions')
    expect(first).toMatchObject({teachingOnly:true,watched:false,cursor:0})
    await verifyVoice(first.sessionId,'Go straight from school.')
    const second=await start('directions')
    expect(second.cursor).toBe(1)
    const miss=crypto.randomUUID()
    for(const attempt of [miss,miss,crypto.randomUUID()])await directionsPractice.recordUnsuccessfulAttempt(actor,second.sessionId,attempt)
    await expect(directionsPractice.skipUnmasteredPrompt(actor,second.sessionId)).rejects.toThrow()
    await directionsPractice.recordUnsuccessfulAttempt(actor,second.sessionId,crypto.randomUUID())
    await expect(directionsPractice.skipUnmasteredPrompt(actor,second.sessionId)).resolves.toMatchObject({cursor:2,failedAttempts:0})
    await finishTurns(directionsPractice)
    await expect(directionsPractice.checkTurn(actor,'spoken-v2-g06-l02-s12')).rejects.toThrow()
    expect((await next()).blocked).toBe(true)
    const replay=await start('directions')
    expect(replay).toMatchObject({complete:true,cursor:0,teachingOnly:true})
    await directionsPractice.acknowledge(actor,token,replay.sessionId,await directionsPractice.receipt(actor,replay.sessionId))
    expect(await start('directions')).toMatchObject({cursor:1})
    expect((await Progress.findOne({studentId:student.id}).lean())?.directionsPractice?.cursor).toBe(11)
    const units=(await request(app).get('/api/students/me/curriculum').set('Authorization',token).expect(200)).body.data.units
    expect(units.find((unit:{unitNumber:number})=>unit.unitNumber===2)?.status).toBe('CURRENT')
    expect(units.some((unit:{unitNumber:number;status:string})=>unit.unitNumber===3&&unit.status==='CURRENT')).toBe(false)
  }
  const saved=await Progress.findOne({studentId:student.id}).lean()
  expect(saved?.xp).toBe(initial?.xp)
  expect(saved?.levels).toEqual(initial?.levels)
},90000)

it('commits the delegated release receipt atomically and rolls back on audit failure',async()=>{
  const collection=await mongoose.connection.db!.createCollection<{_id:string; snapshot:string}>('delegatedreleaseauditfixture')
  const preview=await ownerRelease(2,false,{})
  const approvals={TALKORA_CLASS2_OWNER_APPROVAL:'class2-sequence-r1:'+preview.snapshot}
  try {
    await expect(ownerRelease(2,true,approvals,async(session,snapshot)=>{
      await collection.insertOne({_id:'release-failed',snapshot},{session})
      throw Error('Audit write failed')
    })).rejects.toThrow('Audit write failed')
    expect(await Level.countDocuments()).toBe(0)
    expect(await collection.countDocuments()).toBe(0)
    await ownerRelease(2,true,approvals,async(session,snapshot)=>{
      await collection.insertOne({_id:'release-verified',snapshot},{session})
    })
    expect(await Level.countDocuments()).toBe(3)
    expect(await collection.countDocuments({_id:'release-verified',snapshot:preview.snapshot})).toBe(1)
    await expect(ownerRelease(2,true,approvals)).rejects.toThrow('blocked')
  } finally { await collection.drop() }
},90000)
