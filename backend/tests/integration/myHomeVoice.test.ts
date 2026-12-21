import { CurriculumClass } from '../../src/models/CurriculumClass'
import { Level } from '../../src/models/Level'
/** Real routes, JWTs and disposable database. No speech provider calls. */
import express from 'express'
import request from 'supertest'
import { connectTestDatabase, disconnectTestDatabase } from './dbTestUtils'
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

const app = express()
app.use(express.json())
app.use('/staff', staff)
app.use('/students', students)
app.use(errorHandler)
beforeAll(connectTestDatabase, 90000)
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
    const auth=(role:'SCHOOL_ADMIN'|'TEACHER'|'STUDENT')=>'Bearer '+signToken({
      sub:role==='STUDENT'?student.id:school.id,role,schoolId:school.id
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
