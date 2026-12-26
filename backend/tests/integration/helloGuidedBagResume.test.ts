/** Real JWT/Express and disposable Mongo. Provider audio and STT are synthetic test doubles. */
import express from 'express'
import request from 'supertest'
import mongoose from 'mongoose'
import { createHash,randomUUID } from 'node:crypto'
import { MongoMemoryServer } from 'mongodb-memory-server'
import studentRoutes from '../../src/routes/spoken-v2-student.routes'
import { env } from '../../src/config/env'
import { AzureVoiceProvider } from '../../src/providers/voice/AzureVoiceProvider'
import * as speech from '../../src/providers/speech'
import { errorHandler } from '../../src/middleware/error'
import { School } from '../../src/models/School'
import { Student } from '../../src/models/Student'
import { CurriculumClass } from '../../src/models/CurriculumClass'
import { Level } from '../../src/models/Level'
import { Lesson } from '../../src/models/Lesson'
import { GuidedSchoolRelease,GuidedStudentConsent } from '../../src/models/GuidedSchoolRelease'
import { GuidedClassroomProgress } from '../../src/models/GuidedClassroomProgress'


import { HELLO_RELEASE_FILTER } from '../../src/services/spoken-v2-release'
import { GUIDED_LEVEL,GUIDED_REVISION,guidedSteps } from '../../src/curriculum/spoken-v2/guided-classroom'


import { S3Service } from '../../src/services/S3Service'
import { signToken } from '../../src/utils/jwt'

const app=express()
app.use(express.json())
app.use('/student',studentRoutes)
app.use(errorHandler)
const route='/student'
const dbName='talkora_hello_bag_test_'+randomUUID().replace(/-/g,'')
let memory:MongoMemoryServer|null=null
const flags=['TALKORA_GUIDED_PILOT_ENABLED','TALKORA_GUIDED_PILOT_STUDENT_IDS','TALKORA_GUIDED_PILOT_REVIEW_HASH','TALKORA_SHARED_RATE_LIMITS','TALKORA_GUIDED_QWEN_ENABLED','TALKORA_GUIDED_CONVERSATION_ENABLED','AZURE_SPEECH_KEY','TALKORA_SEMANTIC_EVALUATION_MODE','TALKORA_SERVICE_KEY','TALKORA_UNIVERSAL_SEMANTIC_ENABLED','TALKORA_ADAPTIVE_RETRY_ENABLED','TALKORA_PERSONALIZED_TEACHER_ENABLED','TALKORA_TEACHER_CONTRACT_V2','TALKORA_GUIDED_SCHOOL_RELEASE_ENABLED','TALKORA_SEMANTIC_SCHOOL_ROLLOUT_ENABLED','TALKORA_SEMANTIC_SCHOOL_UNITS'] as const
const originalProvider={speechProvider:env.speechProvider,sarvamSttModel:env.sarvamSttModel,sarvamApiKey:env.sarvamApiKey}
const original=Object.fromEntries(flags.map(key=>[key,process.env[key]]))
const audio=Buffer.alloc(16044)
audio.write('RIFF',0);audio.writeUInt32LE(audio.length-8,4);audio.write('WAVEfmt ',8);audio.writeUInt32LE(16,16);audio.writeUInt16LE(1,20);audio.writeUInt16LE(1,22);audio.writeUInt32LE(16000,24);audio.writeUInt32LE(32000,28);audio.writeUInt16LE(2,32);audio.writeUInt16LE(16,34);audio.write('data',36);audio.writeUInt32LE(audio.length-44,40)
const sha256=createHash('sha256').update(audio).digest('hex')
const reviewHash=createHash('sha256').update(JSON.stringify(guidedSteps.map(({line})=>({key:line.s3Key,sha256,textHash:line.textHash,tempo:line.tempo})))).digest('hex')
const header=(token:string)=>({Authorization:'Bearer '+token})

beforeAll(async()=>{
 const external=process.env.TALKORA_CHECKPOINT_TEST_MONGO_URI
 if(external&&external!=='mongodb://127.0.0.1:27017')throw Error('Refusing a non-local test database')
 if(!external)memory=await MongoMemoryServer.create({binary:{version:process.env.MONGOMS_VERSION||'7.0.14'}})
 await mongoose.connect(external||memory!.getUri(),{dbName,serverSelectionTimeoutMS:15000})
 await GuidedClassroomProgress.init()
 process.env.TALKORA_SHARED_RATE_LIMITS='true'
 process.env.TALKORA_GUIDED_PILOT_REVIEW_HASH=reviewHash
 process.env.TALKORA_GUIDED_PILOT_ENABLED='YES'
 process.env.TALKORA_GUIDED_QWEN_ENABLED='false'
 process.env.TALKORA_GUIDED_CONVERSATION_ENABLED='false'
 process.env.AZURE_SPEECH_KEY='synthetic-fixture'
 process.env.TALKORA_SEMANTIC_EVALUATION_MODE='off'
 process.env.TALKORA_UNIVERSAL_SEMANTIC_ENABLED='false'
 Object.assign(env,{speechProvider:'sarvam',sarvamSttModel:'saaras:v4',sarvamApiKey:'synthetic-fixture'})
},90000)

afterAll(async()=>{
 jest.restoreAllMocks()
 Object.assign(env,originalProvider)
 for(const key of flags){if(original[key]===undefined)delete process.env[key];else process.env[key]=original[key]}
 if(mongoose.connection.readyState===1){
  if(mongoose.connection.name!==dbName)throw Error('Refusing to drop an unexpected database')
  await mongoose.connection.dropDatabase()
  await mongoose.disconnect()
 }
 if(memory)await memory.stop()
},90000)

it('resumes the persisted 6/16 bag checkpoint through authenticated speech and signed playback without skipping',async()=>{
 jest.spyOn(S3Service,'headAudio').mockResolvedValue({contentLength:audio.length,contentType:'audio/wav',cacheControl:null,serverSideEncryption:'AES256',sha256})
 jest.spyOn(S3Service,'getAudio').mockResolvedValue(audio)
 jest.spyOn(AzureVoiceProvider.prototype,'synthesizeStream').mockImplementation(async()=>({
  provider:'azure',contentType:'audio/wav',
  body:new ReadableStream<Uint8Array>({start(controller){controller.enqueue(new Uint8Array(audio));controller.close()}})
 }))
 let transcript='book'
 // Deliberately mislabel English as Marathi, as a code-mixed recognizer can do.
 jest.spyOn(speech,'getSpeechProvider').mockReturnValue({name:'sarvam',transcribe:async()=>({available:true,transcript,languageCode:'mr-IN'})})
 const school=await School.create({name:'Synthetic Hello',code:'HLBAG',passwordHash:'fixture',status:'active'})
 const cls=await CurriculumClass.create({grade:1,name:'Class 1',order:1,status:'active'})
 const level=await Level.create({classId:cls._id,number:1,order:1,title:'Hello',place:'Garden',status:'active',availability:'PUBLISHED'})
 const lesson=await Lesson.create({levelId:level._id,order:1,title:'Hello',status:'active',settings:{experienceId:HELLO_RELEASE_FILTER['settings.experienceId'],spokenV2Release:HELLO_RELEASE_FILTER['settings.spokenV2Release'],narrationRevision:'v2',studentPlayable:true}})
 const student=await Student.create({schoolId:school._id,grade:1,fullName:'Synthetic Bag',rollNumber:'1',passwordHash:'fixture'})
 process.env.TALKORA_GUIDED_PILOT_STUDENT_IDS=String(student._id)
 const token=signToken({sub:String(student._id),schoolId:String(student.schoolId),role:'STUDENT',sv:student.authVersion})
 const id=[school._id,student._id,cls._id,lesson._id,GUIDED_REVISION].join(':')
 await GuidedClassroomProgress.create({_id:id,cursor:37})
 const availability=()=>request(app).get(route+'/availability').set(header(token))
 const current=(await availability().expect(200)).body.data.guidedState
 expect(current.cursor).toBe(37)
 expect(current.practisedSessionIds).toHaveLength(6)
 const sessionId=guidedSteps[37].id
 const prompt=await request(app).post(route+'/guided/prompt').set(header(token)).send({sessionId,locale:'en'}).expect(200)
 const ticket=prompt.body.data.ticket
 const ack=(receipt:string)=>request(app).post(route+'/guided/ack').set(header(token)).send({sessionId,locale:'en',ticket:receipt})
 await ack(ticket).expect(409)
 const turn=()=>request(app).post(route+'/guided/turn').set(header(token)).field('sessionId',sessionId).field('locale','en').field('ticket',ticket).field('durationMs','500').attach('audio',audio,{filename:'fixture.wav',contentType:'audio/wav'})
 const wrong=await turn().expect(200)
 expect(wrong.body.data).toMatchObject({advance:false,retry:true})
 expect(wrong.body.data.ticket).toBeUndefined()
 expect((await GuidedClassroomProgress.findById(id).lean())?.cursor).toBe(37)
 // Exact wrong-object evidence still fails. Shadow mode cannot issue a receipt.
 process.env.TALKORA_GUIDED_QWEN_ENABLED='true'
 process.env.TALKORA_SERVICE_KEY='synthetic-semantic-bridge-key-000000'
 process.env.TALKORA_SEMANTIC_EVALUATION_MODE='shadow'
 transcript='backpack'
 let verdict='match'
 const brain=jest.spyOn(global,'fetch').mockImplementation(async(url,options)=>{
  if(String(url).endsWith('/v2/brain/semantic-answer')||String(url).endsWith('/v2/brain/semantic-answer-v2')){
   const {phrase,...scope}=JSON.parse(String(options?.body))
   expect(phrase).toBe('backpack')
   return new Response(JSON.stringify({...scope,verdict}),{status:200})
  }
  return new Response('',{status:503})
 })
 const shadow=await turn().expect(200)
 expect(shadow.body.data).toMatchObject({advance:false,retry:true})
 expect(shadow.body.data.ticket).toBeUndefined()
 expect((await GuidedClassroomProgress.findById(id).lean())?.cursor).toBe(37)
 process.env.TALKORA_UNIVERSAL_SEMANTIC_ENABLED='true'
 const shadowV2=await turn().expect(200)
 expect(shadowV2.body.data.ticket).toBeUndefined()
 expect((await GuidedClassroomProgress.findById(id).lean())?.cursor).toBe(37)
 // Switch from the original pilot into the school-authorized exact revision rollout.
 process.env.TALKORA_GUIDED_PILOT_ENABLED='NO'
 process.env.TALKORA_GUIDED_SCHOOL_RELEASE_ENABLED='YES'
 process.env.TALKORA_GUIDED_CONVERSATION_ENABLED='true'
 process.env.TALKORA_SEMANTIC_SCHOOL_ROLLOUT_ENABLED='YES'
 process.env.TALKORA_SEMANTIC_SCHOOL_UNITS=String(school._id)+':'+GUIDED_LEVEL+':'+GUIDED_REVISION
 await turn().expect(403)
 const expiresAt=new Date(Date.now()+3600000)
 await GuidedSchoolRelease.create({_id:school._id,revision:GUIDED_REVISION,reviewHash,status:'APPROVED',expiresAt,educatorReview:'fixture-educator',consentReview:'fixture-consent',liveVoiceReview:'fixture-voice',safetyReview:'fixture-safety',capacityReview:'fixture-capacity'})
 await turn().expect(403)
 await GuidedStudentConsent.create({schoolId:school._id,studentId:student._id,revision:GUIDED_REVISION,status:'APPROVED',expiresAt})
 process.env.TALKORA_SEMANTIC_EVALUATION_MODE='approve'
 process.env.TALKORA_ADAPTIVE_RETRY_ENABLED='true'
 verdict='uncertain'
 const uncertain=(await turn().expect(200)).body.data
 expect(uncertain).toMatchObject({retry:true,advance:false,retryStrategy:'REPEAT_CLEARLY'})
 expect(uncertain.ticket).toBeUndefined()
 expect((await GuidedClassroomProgress.findById(id).lean())?.cursor).toBe(37)
 process.env.TALKORA_PERSONALIZED_TEACHER_ENABLED='true'
 process.env.TALKORA_TEACHER_CONTRACT_V2='false'
 transcript='example please'
 const help=(await turn().expect(200)).body.data
 expect(help).toMatchObject({coachingStage:'HELP',advance:false,retry:true})
 expect(help.ticket).toBeUndefined()
 expect(help.teacherContext).toBeDefined()
 expect((await GuidedClassroomProgress.findById(id).lean())?.cursor).toBe(37)
 transcript='backpack'
 verdict='match'
 const accepted=await turn().expect(200)
 expect(accepted.body.data).toMatchObject({advance:true,retry:false,language:'en-IN',evaluationSource:'QWEN_SEMANTIC'})
 expect((await GuidedClassroomProgress.findById(id).lean())?.cursor).toBe(37)
 const next=(await ack(accepted.body.data.ticket).expect(200)).body.data
 expect(next.cursor).toBe(38)
 expect(next.practisedSessionIds).toHaveLength(7)
 expect((await ack(accepted.body.data.ticket).expect(200)).body.data.cursor).toBe(38)
 expect((await availability().expect(200)).body.data.guidedState.cursor).toBe(38)
 expect(brain.mock.calls.filter(([url])=>String(url).endsWith('/v2/brain/semantic-answer'))).toHaveLength(1)
 expect(brain.mock.calls.filter(([url])=>String(url).endsWith('/v2/brain/semantic-answer-v2'))).toHaveLength(3)
 await GuidedStudentConsent.updateOne({studentId:student._id,revision:GUIDED_REVISION},{$set:{status:'REVOKED'}})
 await turn().expect(403)
 expect((await GuidedClassroomProgress.findById(id).lean())?.cursor).toBe(38)
},60000)
