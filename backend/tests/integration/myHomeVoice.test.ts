import { Teacher } from '../../src/models/Teacher'
import { randomUUID } from 'node:crypto'
import { homePractice, homeReplayPractice, toysReplayPractice } from '../../src/services/my-home-practice'
import { CurriculumClass } from '../../src/models/CurriculumClass'
import { Level } from '../../src/models/Level'
import { Types } from 'mongoose'
/** Real routes, JWTs and disposable database. No speech provider calls. */
import express from 'express'
import request from 'supertest'
import { clearTestDatabase, connectTestDatabase, disconnectTestDatabase } from './dbTestUtils'
import { env } from '../../src/config/env'
import { errorHandler } from '../../src/middleware/error'
import { School } from '../../src/models/School'
import { Student } from '../../src/models/Student'
import { Progress } from '../../src/models/Progress'
import { AzureVoiceProvider } from '../../src/providers/voice/AzureVoiceProvider'
import * as speech from '../../src/providers/speech'
import staff from '../../src/routes/spoken-v2-staff-voice.routes'
import students from '../../src/routes/spoken-v2-student.routes'
import { signToken } from '../../src/utils/jwt'
import { classTwoPractice } from '../../src/services/class-two-practice'
import { ProgressService } from '../../src/services/progress.service'
import { toyPrompts } from '../../src/curriculum/spoken-v2/toys-and-play'
import { homePrompts } from '../../src/curriculum/spoken-v2/my-home'
import { reviewState, turns } from '../../src/services/greetings-review'

const app = express()
app.use(express.json())
app.use('/staff', staff)
app.use('/students', students)
app.use(errorHandler)
beforeAll(connectTestDatabase, 90000)
afterEach(clearTestDatabase)
afterAll(disconnectTestDatabase)

test('signed staff audio, language binding and gated student playback, resume and acknowledgements', async () => {
  const previous = process.env
  const provider = {speechProvider:env.speechProvider,sarvamApiKey:env.sarvamApiKey,sarvamSttModel:env.sarvamSttModel}
  try {
    process.env = {...previous, TALKORA_SPOKEN_V2_STAFF_VOICE_ENABLED:'true', AZURE_SPEECH_KEY:'synthetic-fixture',
      TALKORA_SPOKEN_V2_STAFF_QWEN_ENABLED:'false', C2_REVIEW_QWEN:'false'}
    Object.assign(env,{speechProvider:'sarvam',sarvamSttModel:'saaras:v4',sarvamApiKey:'synthetic-fixture'})
    const audio=Buffer.alloc(16044)
    audio.write('RIFF'); audio.writeUInt32LE(audio.length-8,4); audio.write('WAVEfmt ',8)
    audio.writeUInt32LE(16,16); audio.writeUInt16LE(1,20); audio.writeUInt16LE(1,22)
    audio.writeUInt32LE(16000,24); audio.writeUInt32LE(32000,28); audio.writeUInt16LE(2,32)
    audio.writeUInt16LE(16,34); audio.write('data',36); audio.writeUInt32LE(audio.length-44,40)
    const azure=jest.spyOn(AzureVoiceProvider.prototype,'synthesizeStream').mockImplementation(async()=>({
      provider:'azure',contentType:'audio/wav',
      body:new ReadableStream<Uint8Array>({start(c){c.enqueue(new Uint8Array(audio));c.close()}})
    }))
    let transcript='house'
    const stt=jest.spyOn(speech,'getSpeechProvider').mockReturnValue({
      name:'sarvam',transcribe:async()=>({available:true,transcript,languageCode:'en-IN'})
    })
    const school=await School.create({name:'Home review',code:'QA2HOME',passwordHash:'fixture'})
    const student=await Student.create({schoolId:school.id,grade:2,fullName:'Learner',rollNumber:'1',passwordHash:'fixture'})
    const staff = await Teacher.create({ schoolId: school._id, name: 'QA Teacher', email: 'qa@school.test', passwordHash: 'fixture' })
    const auth=(role:'SCHOOL_ADMIN'|'TEACHER'|'STUDENT')=>'Bearer '+signToken({
      sub:role==='STUDENT'?student.id:role==='TEACHER'?staff.id:school.id,role,schoolId:school.id
    })
    const teacher=auth('TEACHER')
    const sessionId='spoken-v2-g02-l02-s01'
    const body={sessionId,locale:'hi'}
    await request(app).post('/staff/prompt').send(body).expect(401)
    await request(app).post('/staff/prompt').set('Authorization',auth('STUDENT')).send(body).expect(403)
    await request(app).post('/students/prompt').set('Authorization',auth('STUDENT')).send(body).expect(403)
    expect(azure).not.toHaveBeenCalled()
    await request(app).post('/staff/prompt').set('Authorization',auth('SCHOOL_ADMIN')).send({...body,locale:'mr'}).expect(200)
    const prompt=await request(app).post('/staff/prompt').set('Authorization',teacher).send(body).expect(200)
    expect(azure.mock.calls[1][1]).toMatchObject({language:'hi-IN',englishReturn:'House. This is my house.'})
    const toyId='spoken-v2-g02-l03-s01'
    const toyBody={sessionId:toyId,locale:'mr'}
    await request(app).post('/students/prompt').set('Authorization',auth('STUDENT')).send(toyBody).expect(403)
    await request(app).post('/students/toys/start').set('Authorization',auth('STUDENT')).expect(403)
    await request(app).post('/students/toys/start').set('Authorization',teacher).expect(403)
    await request(app).post('/staff/prompt').set('Authorization',auth('SCHOOL_ADMIN')).send(toyBody).expect(200)
    const toyPrompt=(await request(app).post('/staff/prompt').set('Authorization',teacher).send(toyBody).expect(200)).body.data
    expect(azure.mock.calls.at(-1)?.[1]).toMatchObject({language:'mr-IN',englishReturn:'Ball. I have a ball.'})
    const turn=(locale:string)=>request(app).post('/staff/turn').set('Authorization',teacher)
      .field('sessionId',sessionId).field('locale',locale).field('ticket',prompt.body.data.ticket)
      .field('durationMs','500').attach('audio',audio,{filename:'fixture.wav',contentType:'audio/wav'})
    await turn('mr').expect(403)
    expect(stt).not.toHaveBeenCalled()
    expect((await turn('hi').expect(200)).body.data).toMatchObject({retry:true,advance:false})
    transcript='This is my house.'
    const success=(await turn('hi').expect(200)).body.data
    expect(success).toMatchObject({advance:true,retry:false,message:'Perfect! Well done!'})
    expect(success.ticket).toBeUndefined()
    const toyTurn=(ticket:string)=>request(app).post('/staff/turn').set('Authorization',teacher)
      .field('sessionId',toyId).field('locale','mr').field('ticket',ticket)
      .field('durationMs','500').attach('audio',audio,{filename:'fixture.wav',contentType:'audio/wav'})
    await toyTurn(prompt.body.data.ticket).expect(403)
    expect((await toyTurn(toyPrompt.ticket).expect(200)).body.data).toMatchObject({advance:false,retry:true})
    transcript='I have a ball.'
    const toySuccess=(await toyTurn(toyPrompt.ticket).expect(200)).body.data
    expect(toySuccess).toMatchObject({advance:true,retry:false,message:'Perfect! Well done!'})
    expect(toySuccess.ticket).toBeUndefined()
    expect(await Progress.countDocuments()).toBe(0)

    const studentAuth = auth('STUDENT')
    const post = (path:string, data:object={}) => request(app).post('/students/'+path)
      .set('Authorization',studentAuth).send(data)
    await request(app).post('/students/home/start').expect(401)
    await request(app).post('/students/home/start').set('Authorization',teacher).expect(403)
    const grade = await CurriculumClass.create({grade:2,name:'Class Two',order:2,status:'active'})
    const level = (number:number,title:string)=>Level.create({
      classId:grade.id,number,title,place:title,order:number,status:'active',availability:'PUBLISHED',
    })
    const first = await level(1,'Greetings and Manners')
    const second = await level(2,'My Home')
    const progress = await Progress.create({studentId:student.id,classId:grade.id,levels:[
      {levelId:first.id,status:'in-progress'}, {levelId:second.id,status:'unlocked'},
    ]})
    const access = ()=>request(app).get('/students/home').set('Authorization',studentAuth)
    expect((await access().expect(200)).body.data).toEqual({eligible:false})
    await post('home/start').expect(403)
    progress.levels[0].status='completed'
    progress.levels[0].completedAt=new Date()
    await progress.save()
    expect((await access().expect(200)).body.data).toEqual({eligible:true,complete:false})
    const stale=(await post('home/start').expect(200)).body.data
    const current=(await post('home/start').expect(200)).body.data
    expect(current).toMatchObject({watched:false,cursor:0,sessionId})
    expect(current.attempt).not.toBe(stale.attempt)
    await post('home/finish',current).expect(409)
    await post('prompt',body).expect(403)
    await Progress.updateOne({_id:progress.id},{$set:{'homePractice.started':new Date(Date.now()-81000)}})
    await post('home/finish',stale).expect(409)
    await post('home/finish',current).expect(200)
    await post('home/finish',current).expect(409)
    await post('prompt',{...body,sessionId:'spoken-v2-g02-l02-s02'}).expect(403)
    const issued=(await post('prompt',body).expect(200)).body.data
    await post('home/ack',{sessionId,ticket:issued.ticket}).expect(409)
    const speak = ()=>request(app).post('/students/turn').set('Authorization',studentAuth)
      .field('sessionId',sessionId).field('locale','hi').field('ticket',issued.ticket)
      .field('durationMs','500').attach('audio',audio,{filename:'fixture.wav',contentType:'audio/wav'})
    transcript='please repeat'
    const help=(await speak().expect(200)).body.data
    expect(help).toMatchObject({advance:false,retry:true,teachingSource:'AUTHORED_CLASSROOM_HELP'})
    expect(help.ticket).toBeUndefined()
    expect((await Progress.findById(progress.id).lean())?.homePractice?.cursor).toBe(0)
    transcript='This is my bed.'
    expect((await speak().expect(200)).body.data.ticket).toBeUndefined()
    transcript='This is my house.'
    const {ticket}=(await speak().expect(200)).body.data
    expect(typeof ticket).toBe('string')
    await post('home/ack',{sessionId,ticket}).expect(200)
    await post('home/ack',{sessionId,ticket}).expect(403)
    const saved=(await post('home/start').expect(200)).body.data
    expect(saved).toMatchObject({cursor:1,watched:true,attempt:current.attempt})
    expect(await Progress.findById(progress.id).lean()).toMatchObject({xp:0,stars:0,levels:[
      {status:'completed'}, {status:'unlocked'},
    ]})
    const retryActor={id:student.id,schoolId:school.id,role:'STUDENT'}
    const practiceId=homePrompts[1].id
    const once=randomUUID()
    for(const id of [once,once,randomUUID()])await homePractice.retryPractice(retryActor,practiceId,id)
    await post('home/skip',{sessionId:practiceId}).expect(409)
    await homePractice.retryPractice(retryActor,practiceId,randomUUID())
    await post('home/skip',{sessionId:practiceId}).expect(200)
    await post('home/skip',{sessionId:practiceId}).expect(403)
    expect(await Progress.findById(progress.id).lean()).toMatchObject({
      xp:0,stars:0,homePractice:{cursor:2,skippedSessionIds:[practiceId],failedAttemptIds:[]},
    })
    await School.updateOne({_id:school.id},{status:'suspended'})
    await post('home/start').expect(403)
    await School.updateOne({_id:school.id},{status:'active'})
    await Level.updateOne({_id:second.id},{availability:'ARCHIVED'})
    await post('home/start').expect(403)
  } finally {
    process.env=previous
    Object.assign(env,provider)
    jest.restoreAllMocks()
  }
}, 60000)

test('Level 3 practice enforces Level 2 completion and server-owned resume', async () => {
  const school=await School.create({name:'Toys prerequisite',code:'QA2TOYS',passwordHash:'fixture'})
  const student=await Student.create({schoolId:school.id,grade:2,fullName:'Toy Learner',rollNumber:'2',passwordHash:'fixture'})
  const grade=await CurriculumClass.create({grade:2,name:'Class Two Toys',order:3,status:'active'})
  const level=(number:number,title:string,requiredLevelId?:string)=>Level.create({
    classId:grade.id,number,title,place:title,order:number,status:'active',availability:'PUBLISHED',
    ...(requiredLevelId?{requiredLevelId}:{}),
  })
  const first=await level(1,'Greetings and Manners')
  const second=await level(2,'My Home',first.id)
  const third=await level(3,'Toys and Play',second.id)
  const progress=await Progress.create({studentId:student.id,classId:grade.id,levels:[
    {levelId:second.id,status:'unlocked'}, {levelId:third.id,status:'unlocked'},
  ]})
  const practice=classTwoPractice({
    number:3,title:'toys and play',field:'toysPractice',prefix:'toys',
    prompts:toyPrompts,accepted:true,duration:1,
  })
  const actor={role:'STUDENT',id:student.id,schoolId:school.id}
  await expect(practice.readState(actor)).rejects.toMatchObject({statusCode:403})
  await expect(practice.readState({...actor,schoolId:new Types.ObjectId().toString()})).rejects.toMatchObject({statusCode:403})
  progress.levels[0].status='completed'
  progress.levels[0].completedAt=new Date()
  await progress.save()
  // A stale completion for Level 2 alone must never grant Level 3 access.
  await expect(practice.readState(actor)).rejects.toMatchObject({statusCode:403})
  progress.levels.push({levelId:first._id,status:'completed',completedAt:new Date(),lessons:[],accuracy:100,totalTimeMs:1000})
  await progress.save()
  const started=await practice.readState(actor,'start')
  expect(started).toMatchObject({cursor:0,watched:false,sessionId:toyPrompts[0].id})
  await Progress.updateOne({_id:progress.id},{$set:{'toysPractice.started':new Date(Date.now()-1100)}})
  const finished=await practice.readState(actor,'finish',started.attempt)
  expect(finished).toMatchObject({cursor:0,watched:true,sessionId:toyPrompts[0].id})
  const ticket=await practice.receiptFor(actor,toyPrompts[0].id,'Bearer fixture')
  await expect(practice.acknowledge(actor,'Bearer fixture',toyPrompts[0].id,ticket)).resolves.toMatchObject({
    cursor:1,watched:true,sessionId:toyPrompts[1].id,
  })
  await expect(practice.acknowledge(actor,'Bearer fixture',toyPrompts[0].id,ticket)).rejects.toMatchObject({statusCode:403})
}, 60000)

test('final Level 2 acknowledgement completes the level and unlocks Level 3', async () => {
  const school=await School.create({name:'Sequential completion',code:'QA2SEQ',passwordHash:'fixture'})
  const student=await Student.create({schoolId:school.id,grade:2,fullName:'Sequential Learner',rollNumber:'3',passwordHash:'fixture'})
  const grade=await CurriculumClass.create({grade:2,name:'Class Two Sequential',order:4,status:'active'})
  const level=(number:number,title:string,requiredLevelId?:string)=>Level.create({
    classId:grade.id,number,title,place:title,order:number,status:'active',availability:'PUBLISHED',
    ...(requiredLevelId?{requiredLevelId}:{}),
  })
  const first=await level(1,'Greetings and Manners')
  const second=await level(2,'My Home',first.id)
  const third=await level(3,'Toys and Play',second.id)
  const progress=await Progress.create({studentId:student.id,classId:grade.id,levels:[
    {levelId:first.id,status:'completed',completedAt:new Date()},
    {levelId:second.id,status:'unlocked'},
    {levelId:third.id,status:'locked'},
  ]})
  const practice=classTwoPractice({
    number:2,title:'my home',field:'homePractice',prefix:'home',
    prompts:homePrompts.slice(0,1),accepted:true,duration:1,
  })
  const actor={role:'STUDENT',id:student.id,schoolId:school.id}
  const started=await practice.readState(actor,'start')
  await Progress.updateOne({_id:progress.id},{$set:{'homePractice.started':new Date(Date.now()-1100)}})
  await practice.readState(actor,'finish',started.attempt)
  const ticket=await practice.receiptFor(actor,homePrompts[0].id,'Bearer fixture')
  const failure=jest.spyOn(ProgressService,'_unlockNextLevel').mockRejectedValueOnce(new Error('Interrupted after cursor write'))
  try{await expect(practice.acknowledge(actor,'Bearer fixture',homePrompts[0].id,ticket)).rejects.toThrow('Interrupted after cursor write')}
  finally{failure.mockRestore()}
  await expect(practice.readState(actor)).resolves.toMatchObject({cursor:1,sessionId:null,watched:true})
  await expect(practice.acknowledge(actor,'Bearer fixture',homePrompts[0].id,ticket)).resolves.toMatchObject({cursor:1})
  const saved=await Progress.findById(progress.id).lean()
  expect(saved?.levels.find(item=>item.levelId.equals(second.id))).toMatchObject({status:'completed'})
  expect(saved?.levels.find(item=>item.levelId.equals(third.id))).toMatchObject({status:'unlocked'})
}, 60000)

test('completed Class 2 replay uses a separate cursor and cannot change student progression', async () => {
  const school=await School.create({name:'Replay isolation',code:'QA2REPLAY',passwordHash:'fixture'})
  const student=await Student.create({schoolId:school.id,grade:2,fullName:'Replay Learner',rollNumber:'4',passwordHash:'fixture'})
  const grade=await CurriculumClass.create({grade:2,name:'Class Two Replay',order:5,status:'active'})
  const level=(number:number,title:string,requiredLevelId?:string)=>Level.create({
    classId:grade.id,number,title,place:title,order:number,status:'active',availability:'PUBLISHED',
    ...(requiredLevelId?{requiredLevelId}:{}),
  })
  const first=await level(1,'Greetings and Manners')
  const second=await level(2,'My Home',first.id)
  const third=await level(3,'Toys and Play',second.id)
  const originalAttempt=randomUUID()
  const progress=await Progress.create({studentId:student.id,classId:grade.id,xp:95,stars:4,levels:[
    {levelId:first.id,status:'completed',completedAt:new Date()},
    {levelId:second.id,status:'completed',completedAt:new Date()},
    {levelId:third.id,status:'unlocked'},
  ],homePractice:{levelId:second.id,started:new Date(),watched:true,cursor:homePrompts.length,attempt:originalAttempt}})
  const actor={role:'STUDENT',id:student.id,schoolId:school.id}
  const replay=await homeReplayPractice.readState(actor,'start')
  expect(replay).toMatchObject({watched:false,cursor:0,sessionId:homePrompts[0].id})
  expect(replay.attempt).not.toBe(originalAttempt)
  await Progress.updateOne({_id:progress.id},{$set:{'homeReplay.started':new Date(Date.now()-81000)}})
  const watched=await homeReplayPractice.readState(actor,'finish',replay.attempt)
  expect(watched).toMatchObject({watched:true,cursor:0,sessionId:homePrompts[0].id})
  const ticket=await homeReplayPractice.receiptFor(actor,homePrompts[0].id,'Bearer replay')
  await homeReplayPractice.acknowledge(actor,'Bearer replay',homePrompts[0].id,ticket)
  const saved=await Progress.findById(progress.id).lean()
  expect(saved).toMatchObject({
    xp:95,stars:4,
    levels:[{status:'completed'},{status:'completed'},{status:'unlocked'}],
    homePractice:{cursor:homePrompts.length,watched:true,attempt:originalAttempt},
    homeReplay:{cursor:1,watched:true},
  })
  await expect(toysReplayPractice.readState(actor,'start')).rejects.toMatchObject({statusCode:403})
  await expect(homeReplayPractice.readState({...actor,role:'TEACHER'},'start')).rejects.toMatchObject({statusCode:403})
}, 60000)

test('completed Greetings replay starts at its own introduction cursor without resetting saved progress', async () => {
  const school=await School.create({name:'Greetings replay isolation',code:'QA2GREETREPLAY',passwordHash:'fixture'})
  const student=await Student.create({schoolId:school.id,grade:2,fullName:'Greeting Learner',rollNumber:'5',passwordHash:'fixture'})
  const grade=await CurriculumClass.create({grade:2,name:'Class Two Greetings Replay',order:6,status:'active'})
  const first=await Level.create({classId:grade.id,number:1,title:'Greetings and Manners',place:'Greetings',order:1,status:'active',availability:'PUBLISHED'})
  const second=await Level.create({classId:grade.id,number:2,title:'My Home',place:'Home',order:2,status:'active',availability:'PUBLISHED',requiredLevelId:first.id})
  const originalCursor=turns.length
  const progress=await Progress.create({studentId:student.id,classId:grade.id,xp:42,stars:2,levels:[
    {levelId:first.id,status:'completed',completedAt:new Date()},
    {levelId:second.id,status:'unlocked'},
  ],greetingsReview:{started:new Date(),watched:true,cursor:originalCursor}})
  const actor={role:'STUDENT',id:student.id,schoolId:school.id}
  const replay=await reviewState(actor,'start',true)
  expect(replay).toMatchObject({watched:false,cursor:0,turn:turns[0],replay:true})
  await Progress.updateOne({_id:progress.id},{$set:{'greetingsReplay.started':new Date(Date.now()-91000)}})
  await expect(reviewState(actor,'finish',true,randomUUID())).rejects.toMatchObject({statusCode:409})
  await expect(reviewState(actor,'finish',true,replay.attempt)).resolves.toMatchObject({watched:true,cursor:0,turn:turns[0],replay:true})
  const saved=await Progress.findById(progress.id).lean()
  expect(saved).toMatchObject({
    xp:42,stars:2,
    levels:[{status:'completed'},{status:'unlocked'}],
    greetingsReview:{watched:true,cursor:originalCursor},
    greetingsReplay:{watched:true,cursor:0},
  })
  await expect(reviewState({...actor,role:'TEACHER'},'start',true)).rejects.toMatchObject({statusCode:403})
}, 60000)

test('retelling reports disabled voice without opening prompts or other staff routes', async () => {
  const previous = process.env
  const school = await School.create({name:'Retelling',code:'QA6VOICE',passwordHash:'fixture'})
  const admin = 'Bearer '+signToken({sub:school.id,role:'SCHOOL_ADMIN',schoolId:school.id})
  const student = await Student.create({schoolId:school.id,grade:6,fullName:'Learner',rollNumber:'1',passwordHash:'fixture'})
  const learner = 'Bearer '+signToken({sub:student.id,role:'STUDENT',schoolId:school.id})
  const url = '/staff/availability?lesson=retelling'
  const azure = jest.spyOn(AzureVoiceProvider.prototype,'synthesizeStream').mockRejectedValue(new Error('Unexpected narration'))
  try {
    process.env = {...previous,TALKORA_SPOKEN_V2_STAFF_VOICE_ENABLED:'false'}
    await request(app).get(url).expect(401)
    await request(app).get(url).set('Authorization',learner).expect(403)
    const disabled = await request(app).get(url).set('Authorization',admin).expect('Cache-Control','no-store').expect(200)
    expect(disabled.body.data).toEqual({available:false,staffVoiceDisabled:true})
    await request(app).get('/staff/availability?lesson=likes').set('Authorization',admin).expect(404)
    await request(app).post('/staff/prompt').set('Authorization',admin)
      .send({sessionId:'spoken-v2-g06-l01-s01',locale:'en'}).expect(404)
    await request(app).post('/staff/turn').set('Authorization',admin).expect(404)
    process.env.TALKORA_SPOKEN_V2_STAFF_VOICE_ENABLED='true'
    process.env.AZURE_SPEECH_KEY=''
    const missing = await request(app).get(url).set('Authorization',admin).expect(200)
    expect(missing.body.data).toEqual({available:false,providerMissing:true})
    expect(azure).not.toHaveBeenCalled()
  } finally {
    azure.mockRestore()
    process.env = previous
  }
})
