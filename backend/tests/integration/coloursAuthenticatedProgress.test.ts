/** Real JWT/Express and disposable Mongo. Provider audio and STT are synthetic test doubles. */
import express from 'express'
import request from 'supertest'
import mongoose from 'mongoose'
import { createHash,randomUUID } from 'node:crypto'
import {createServer} from 'node:http'
import {EventEmitter,once} from 'node:events'
import {attachRealtimeStt} from '../../src/services/realtime-stt.service'
import {env} from '../../src/config/env'
import { MongoMemoryServer } from 'mongodb-memory-server'
import analyticsRoutes from '../../src/routes/analytics.routes'
import {Teacher} from '../../src/models/Teacher'
import studentRoutes from '../../src/routes/spoken-v2-student.routes'
import * as voiceHandlers from '../../src/routes/spoken-v2-voice-handlers'
import * as speech from '../../src/providers/speech'
import { errorHandler } from '../../src/middleware/error'
import { voiceMediaLimiter } from '../../src/middleware/rateLimit'
import { AzureVoiceProvider } from '../../src/providers/voice/AzureVoiceProvider'
import {guidedProgressiveReplies} from '../../src/services/guided-progressive-reply'
import { School } from '../../src/models/School'
import { Student } from '../../src/models/Student'
import { CurriculumClass } from '../../src/models/CurriculumClass'
import { Level } from '../../src/models/Level'
import { Lesson } from '../../src/models/Lesson'
import {GuidedLearningMemory} from '../../src/models/GuidedLearningMemory'
import {memoryOwner} from '../../src/services/guided-learning-memory'
import { GuidedClassroomProgress } from '../../src/models/GuidedClassroomProgress'
import { GuidedUnitSchoolRelease } from '../../src/models/GuidedUnitSchoolRelease'
import { GuidedStudentConsent,GuidedSchoolRelease } from '../../src/models/GuidedSchoolRelease'
import { HELLO_RELEASE_FILTER } from '../../src/services/spoken-v2-release'
import { GUIDED_REVISION,guidedSteps } from '../../src/curriculum/spoken-v2/guided-classroom'
import { COLOURS_LEVEL,coloursDraft,coloursMicroturnNarrationDraft } from '../../src/curriculum/spoken-v2/colours-authoring'
import { coloursProgressKey,coloursSteps } from '../../src/services/colours-guided-progress'
import { S3Service } from '../../src/services/S3Service'
import { StudentCurriculumService } from '../../src/services/student-curriculum.service'
import { StudentLessonFastService } from '../../src/services/student-lesson-fast.service'
import { signToken } from '../../src/utils/jwt'

const app=express()
app.use(express.json())
app.use('/student',studentRoutes)
app.use('/analytics',analyticsRoutes)
app.use(errorHandler)
const route='/student/colours'
const dbName='talkora_colours_test_'+randomUUID().replace(/-/g,'')
let memory:MongoMemoryServer|null=null
const flags=['TALKORA_GUIDED_DASHBOARD_ENABLED','TALKORA_ADAPTIVE_LEARNING_ENABLED','TALKORA_COLOURS_GUIDED_PROGRESSIVE_ENABLED','TALKORA_GUIDED_PROGRESSIVE_ENABLED','AZURE_SPEECH_OUTPUT_FORMAT','TALKORA_COLOURS_STUDENT_ENABLED','TALKORA_COLOURS_REVIEW_HASH','TALKORA_SHARED_RATE_LIMITS','TALKORA_COLOURS_QWEN_ENABLED','TALKORA_GUIDED_QWEN_ENABLED','TALKORA_GUIDED_PILOT_ENABLED','TALKORA_GUIDED_PILOT_STUDENT_IDS','TALKORA_GUIDED_PILOT_REVIEW_HASH','TALKORA_SERVICE_KEY','TALKORA_SEMANTIC_EVALUATION_MODE','TALKORA_UNIVERSAL_SEMANTIC_ENABLED','TALKORA_ADAPTIVE_RETRY_ENABLED','TALKORA_PERSONALIZED_TEACHER_ENABLED','TALKORA_TEACHER_CONTRACT_V2','TALKORA_GUIDED_INSIGHTS_ENABLED','TALKORA_SEMANTIC_SCHOOL_ROLLOUT_ENABLED','TALKORA_SEMANTIC_SCHOOL_UNITS','TALKORA_GUIDED_SCHOOL_RELEASE_ENABLED','TALKORA_GUIDED_MEMORY_ENABLED'] as const
const original=Object.fromEntries(flags.map(key=>[key,process.env[key]]))
const audio=Buffer.alloc(16044)
audio.write('RIFF',0);audio.writeUInt32LE(audio.length-8,4);audio.write('WAVEfmt ',8);audio.writeUInt32LE(16,16);audio.writeUInt16LE(1,20);audio.writeUInt16LE(1,22);audio.writeUInt32LE(16000,24);audio.writeUInt32LE(32000,28);audio.writeUInt16LE(2,32);audio.writeUInt16LE(16,34);audio.write('data',36);audio.writeUInt32LE(audio.length-44,40)
const sha256=createHash('sha256').update(audio).digest('hex')
const reviewHash=createHash('sha256').update(JSON.stringify(coloursMicroturnNarrationDraft().map(line=>({key:line.s3Key,sha256,textHash:line.textHash,tempo:line.tempo})))).digest('hex')
const expiresAt=new Date(Date.now()+3600000)
const revision=coloursDraft.revision
const header=(token:string)=>({Authorization:'Bearer '+token})

beforeAll(async()=>{
 const external=process.env.TALKORA_CHECKPOINT_TEST_MONGO_URI
 if(external&&external!=='mongodb://127.0.0.1:27017')throw Error('Refusing a non-local test database')
 if(!external)memory=await MongoMemoryServer.create({binary:{version:process.env.MONGOMS_VERSION||'7.0.14'}})
 await mongoose.connect(external||memory!.getUri(),{dbName,serverSelectionTimeoutMS:15000})
 await Promise.all([GuidedClassroomProgress.init(),GuidedStudentConsent.init(),GuidedUnitSchoolRelease.init(),GuidedLearningMemory.init()])
 process.env.TALKORA_GUIDED_DASHBOARD_ENABLED='NO'
 process.env.TALKORA_SHARED_RATE_LIMITS='true'
 process.env.TALKORA_COLOURS_REVIEW_HASH=reviewHash
 process.env.TALKORA_COLOURS_STUDENT_ENABLED='YES'
 process.env.TALKORA_GUIDED_MEMORY_ENABLED='YES'
 process.env.TALKORA_GUIDED_SCHOOL_RELEASE_ENABLED='YES'
 process.env.TALKORA_COLOURS_QWEN_ENABLED='false'
},90000)

afterAll(async()=>{
 guidedProgressiveReplies.clear()
 jest.restoreAllMocks()
 for(const key of flags){if(original[key]===undefined)delete process.env[key];else process.env[key]=original[key]}
 if(mongoose.connection.readyState===1){
  if(mongoose.connection.name!==dbName)throw Error('Refusing to drop an unexpected database')
  await mongoose.connection.dropDatabase()
  await mongoose.disconnect()
 }
 if(memory)await memory.stop()
},90000)

it('enforces publication, consent, completed L1, signed receipts, atomic replay and fresh-session resume',async()=>{
 // No network provider or S3 call is allowed from this synthetic test.
 jest.spyOn(S3Service,'headAudio').mockResolvedValue({contentLength:audio.length,contentType:'audio/wav',cacheControl:null,serverSideEncryption:'AES256',sha256})
 jest.spyOn(S3Service,'getAudio').mockResolvedValue(audio)
 jest.spyOn(voiceHandlers,'checkProvider').mockImplementation(()=>{})
 jest.spyOn(voiceHandlers,'azure').mockResolvedValue({audioBase64:audio.toString('base64'),provider:'azure',contentType:'audio/wav'})
 let transcript='blue'
 const restRecognition=jest.fn(async()=>({available:true,transcript,languageCode:'en-IN' as const}))
 jest.spyOn(speech,'getSpeechProvider').mockReturnValue({name:'sarvam',transcribe:restRecognition})
 const school=await School.create({name:'Synthetic A',code:'COLA',passwordHash:'fixture',status:'active'})
 const otherSchool=await School.create({name:'Synthetic B',code:'COLB',passwordHash:'fixture',status:'active'})
 const cls=await CurriculumClass.create({grade:1,name:'Class 1',order:1,status:'active'})
 const level1=await Level.create({classId:cls._id,number:1,order:1,title:'Hello',place:'Garden',status:'active',availability:'PUBLISHED'})
 const level2=await Level.create({classId:cls._id,number:2,order:2,title:'Colours',place:'Workshop',status:'active',availability:'UPCOMING'})
 const hello=await Lesson.create({levelId:level1._id,order:1,title:'Hello',status:'active',settings:{experienceId:HELLO_RELEASE_FILTER['settings.experienceId'],spokenV2Release:HELLO_RELEASE_FILTER['settings.spokenV2Release'],narrationRevision:'v2',studentPlayable:true}})
 const lesson=await Lesson.create({levelId:level2._id,order:1,title:'Colours',status:'active',settings:{experienceId:COLOURS_LEVEL,guidedRevision:revision,studentPlayable:true}})
 const a=await Student.create({schoolId:school._id,grade:1,fullName:'Synthetic A',rollNumber:'1',passwordHash:'fixture'})
 const b=await Student.create({schoolId:otherSchool._id,grade:1,fullName:'Synthetic B',rollNumber:'1',passwordHash:'fixture'})
 const tokenFor=(student:typeof a)=>signToken({sub:String(student._id),schoolId:String(student.schoolId),role:'STUDENT',sv:student.authVersion})
 const token=tokenFor(a),otherToken=tokenFor(b)
 const teachingId=(student:typeof a)=>[student.schoolId,student._id,cls._id,hello._id,GUIDED_REVISION].join(':')
 const id=coloursProgressKey(String(school._id),String(a._id),String(cls._id),String(lesson._id),reviewHash)
 const otherId=coloursProgressKey(String(otherSchool._id),String(b._id),String(cls._id),String(lesson._id),reviewHash)
 const availability=(t=token)=>request(app).get(route+'/availability').set(header(t))
 const prompt=(i:number,t=token)=>request(app).post(route+'/guided/prompt').set(header(t)).send({sessionId:coloursSteps[i].id,locale:'en'})
 const ack=(i:number,ticket:string,t=token)=>request(app).post(route+'/guided/ack').set(header(t)).send({sessionId:coloursSteps[i].id,locale:'en',ticket})
 await request(app).get(route+'/availability').expect(401)
 await availability(signToken({sub:String(school._id),schoolId:String(school._id),role:'SCHOOL_ADMIN'})).expect(403)
 await availability().expect(403) // L1 locked
 const nextHello=await StudentLessonFastService.next(String(a._id))
 expect(nextHello).toMatchObject({
  lessonId:String(hello._id),runtime:{version:1,kind:'lesson',lessonId:String(hello._id),activityId:null},
 })
 expect(await StudentLessonFastService.lesson(String(a._id),String(hello._id))).toMatchObject({
  runtime:{version:1,kind:'spoken-story',experienceId:'spoken-v2-g01-l01'},
  spokenV2Practice:{experienceId:'spoken-v2-g01-l01'},
 })
 await expect(StudentLessonFastService.lesson(String(a._id),String(lesson._id))).rejects.toThrow()
 await GuidedClassroomProgress.create([{_id:teachingId(a),cursor:guidedSteps.length},{_id:teachingId(b),cursor:guidedSteps.length}])
 await availability().expect(403) // L2 not published
 await Level.updateOne({_id:level2._id},{$set:{availability:'PUBLISHED'}})
 await availability().expect(403) // no approval
 const evidence={educatorReview:'fixture-educator',consentReview:'fixture-consent',liveVoiceReview:'fixture-voice',safetyReview:'fixture-safety',capacityReview:'fixture-capacity'}
 for(const student of [a,b])await GuidedUnitSchoolRelease.create({schoolId:student.schoolId,lessonId:lesson._id,revision,status:'APPROVED',reviewHash,expiresAt,...evidence})
 await availability().expect(403) // no individual consent
 expect(await StudentLessonFastService.next(String(a._id))).toMatchObject({lessonId:null,blocked:true})
 for(const student of [a,b])await GuidedStudentConsent.create({schoolId:student.schoolId,studentId:student._id,revision,status:'APPROVED',expiresAt})
 process.env.TALKORA_COLOURS_STUDENT_ENABLED='NO'
 await availability().expect(403)
 process.env.TALKORA_COLOURS_STUDENT_ENABLED='YES'
 expect((await availability().expect(200)).body.data.guidedState.cursor).toBe(0)
 expect(await StudentLessonFastService.next(String(a._id))).toMatchObject({lessonId:String(lesson._id),complete:false})
 expect(await StudentLessonFastService.lesson(String(a._id),String(lesson._id))).toMatchObject({
  experienceId:COLOURS_LEVEL,activities:[],
  runtime:{version:1,kind:'dedicated-page',page:'class1-colours',experienceId:'spoken-v2-g01-l02'},
 })
 const journey=await StudentCurriculumService.get(String(a._id))
 expect(journey.units.find(u=>u.id===String(level1._id))).toMatchObject({status:'COMPLETED',progress:100})
 expect(journey.units.find(u=>u.id===String(level2._id))).toMatchObject({status:'CURRENT',progress:0})
 await prompt(1).expect(409)
 const intro=await prompt(0).expect(200)
 expect(intro.body.data.provider).toBe('priya-v7')
 expect(await GuidedClassroomProgress.exists({_id:id})).toBeNull()
 await ack(0,intro.body.data.ticket,otherToken).expect(409)
 expect(await GuidedClassroomProgress.exists({_id:otherId})).toBeNull()
 await ack(0,intro.body.data.ticket+'tampered').expect(409)
 expect((await ack(0,intro.body.data.ticket).expect(200)).body.data.cursor).toBe(1)
 const model=await prompt(1).expect(200)
 const replay=await Promise.all([ack(1,model.body.data.ticket),ack(1,model.body.data.ticket)])
 expect(replay.map(r=>r.status)).toEqual([200,200])
 expect((await GuidedClassroomProgress.findById(id).lean())?.cursor).toBe(2)
 const practice=await prompt(2).expect(200)
 await ack(2,practice.body.data.ticket).expect(409)
 // Real local WebSocket handshake and two concurrently authorized schools;
 // Sarvam itself is a strictly synthetic upstream. No paid call, audio files
 // or external service. The fake closes immediately after its final frame.
 const realtimeFlags=['TALKORA_REALTIME_STT_ENABLED','TALKORA_GUIDED_REALTIME_STT_ENABLED','TALKORA_COLOURS_GUIDED_REALTIME_STT_ENABLED','TALKORA_GUIDED_PILOT_ENABLED','TALKORA_GUIDED_PILOT_STUDENT_IDS','TALKORA_GUIDED_PILOT_REVIEW_HASH']
 const oldRealtime=Object.fromEntries(realtimeFlags.map(k=>[k,process.env[k]]))
 const oldProvider={speechProvider:env.speechProvider,sarvamApiKey:env.sarvamApiKey,sarvamSttModel:env.sarvamSttModel}
 const server=createServer(app)
 let detach=()=>{}
 class FakeSarvam extends EventEmitter {
  readyState=1
  bufferedAmount=0
  private sample=0
  constructor(){super();setImmediate(()=>this.emit('message',Buffer.from(JSON.stringify({event:'session.begin'})),false))}
  send(raw:string){
   const message=JSON.parse(raw)
   if(message.event==='audio_input')this.sample=Buffer.from(message.audio,'base64')[0]
   if(message.event==='speech_end'){
    // speech_end closes the utterance and yields transcript.final. It does not
    // finish the Sarvam session.
    if(this.sample===4){
     // A provider must not announce session.end before the transcript and
     // before Node has sent the distinct end message.
     this.emit('message',Buffer.from(JSON.stringify({event:'session.end',audio_duration_s:0.3})),false)
     if(this.readyState!==3)this.emit('message',Buffer.from(JSON.stringify({
      event:'transcript.final',text:'red',language:'en-IN'
     })),false)
     return
    }
    this.emit('message',Buffer.from(JSON.stringify({
     event:'transcript.final',text:this.sample===1?'red':'blue',language:'en-IN'
    })),false)
    if(this.sample===3)this.close() // missing session.end must never issue a receipt
   }
   if(message.event==='end'&&this.sample!==3&&this.sample!==4){
    this.emit('message',Buffer.from(JSON.stringify({event:'session.end',audio_duration_s:0.3})),false)
    this.close()
   }
  }
  close(){if(this.readyState===3)return;this.readyState=3;this.emit('close')}
  terminate(){this.close()}
 }
 const clientSockets:any[]=[]
 const WS=require('ws')
 const receive=(ws:any)=>new Promise<any>((resolve,reject)=>{
  const timeout=setTimeout(()=>{ws.off('message',onMessage);reject(Error('Synthetic realtime message timed out'))},20000)
  const onMessage=(raw:Buffer)=>{clearTimeout(timeout);try{resolve(JSON.parse(raw.toString()))}catch(error){reject(error)}}
  ws.once('message',onMessage)
 })
 const ticketRequest=(t:string,promptTicket:string)=>request(app).post(route+'/guided/realtime-ticket').set(header(t)).send({sessionId:coloursSteps[2].id,locale:'en',ticket:promptTicket})
 const uploadReceipt=(t:string,promptTicket:string,receipt:string)=>request(app).post(route+'/guided/turn').set(header(t)).field('sessionId',coloursSteps[2].id).field('locale','en').field('ticket',promptTicket).field('durationMs','500').field('recognitionReceipt',receipt).attach('audio',audio,{filename:'fixture.wav',contentType:'audio/wav'})
 try{
  Object.assign(env,{speechProvider:'sarvam',sarvamApiKey:'synthetic-no-provider-call',sarvamSttModel:'saaras:v4'})
  process.env.TALKORA_REALTIME_STT_ENABLED='true'
  process.env.TALKORA_GUIDED_REALTIME_STT_ENABLED='true'
  process.env.TALKORA_COLOURS_GUIDED_REALTIME_STT_ENABLED='false'
  process.env.TALKORA_GUIDED_PILOT_ENABLED='YES'
  process.env.TALKORA_GUIDED_PILOT_STUDENT_IDS=[a._id,b._id].join(',')
  process.env.TALKORA_GUIDED_PILOT_REVIEW_HASH='a'.repeat(64)
  expect((await availability().expect(200)).body.data.guidedRealtime).toBe(false)
  await ticketRequest(token,practice.body.data.ticket).expect(503)
  process.env.TALKORA_COLOURS_GUIDED_REALTIME_STT_ENABLED='true'
  expect((await availability().expect(200)).body.data.guidedRealtime).toBe(true)
  await GuidedClassroomProgress.create({_id:otherId,cursor:2})
  const bPrompt=(await prompt(2,otherToken).expect(200)).body.data.ticket
  await ticketRequest(otherToken,practice.body.data.ticket).expect(409)
  const upstreams=jest.fn((url:string,options:{headers:Record<string,string>})=>{
   expect(new URL(url).searchParams.get('model')).toBe('saaras:v4')
   expect(new URL(url).searchParams.get('mode')).toBe('codemix')
   expect(options.headers['Api-Subscription-Key']).toBe('synthetic-no-provider-call')
   return new FakeSarvam()
  })
  detach=attachRealtimeStt(server,upstreams)
  server.listen(0,'127.0.0.1');await once(server,'listening')
  const port=(server.address() as {port:number}).port
  const connect=async(ticket:string)=>{
   const ws=new WS('ws://127.0.0.1:'+port+'/api/v1/voice/realtime',{origin:'http://localhost:3000'})
   clientSockets.push(ws)
   const closed=once(ws,'close')
   await once(ws,'open')
   const ready=receive(ws);ws.send(JSON.stringify({ticket}))
   expect(await ready).toEqual({type:'ready'})
   return {ws,closed}
  }
  const [aKey,bKey]=await Promise.all([ticketRequest(token,practice.body.data.ticket).expect(200),ticketRequest(otherToken,bPrompt).expect(200)])
  const [socketA,socketB]=await Promise.all([connect(aKey.body.data.ticket),connect(bKey.body.data.ticket)])
  expect(upstreams).toHaveBeenCalledTimes(2)
  await ticketRequest(token,practice.body.data.ticket).expect(429) // one live socket per child
  const finish=(ws:any,value:number)=>{
   const response=receive(ws)
   for(let i=0;i<3;i++)ws.send(Buffer.alloc(3200,value))
   ws.send('finish')
   return response
  }
  const [aFinal,bFinal]=await Promise.all([finish(socketA.ws,1),finish(socketB.ws,2)])
  await Promise.all([socketA.closed,socketB.closed])
  for(const result of [aFinal,bFinal]){
   expect(Object.keys(result).sort()).toEqual(['recognitionReceipt','type'])
   expect(result.type).toBe('final');expect(result.recognitionReceipt).toMatch(/^[a-f0-9]{48}$/)
  }
  expect(aFinal.recognitionReceipt).not.toBe(bFinal.recognitionReceipt)
  // A final transcript without the explicit provider session.end is not complete.
  const incompleteTicket=(await ticketRequest(otherToken,bPrompt).expect(200)).body.data.ticket
  const incomplete=await connect(incompleteTicket)
  expect(await finish(incomplete.ws,3)).toEqual({type:'unavailable'})
  await incomplete.closed
  // A terminal event before transcript.final and before Node's explicit end
  // message is invalid provider ordering and must fail closed.
  const badOrderTicket=(await ticketRequest(otherToken,bPrompt).expect(200)).body.data.ticket
  const badOrder=await connect(badOrderTicket)
  expect(await finish(badOrder.ws,4)).toEqual({type:'unavailable'})
  await badOrder.closed
  const calls=restRecognition.mock.calls.length
  // A foreign receipt never grants credit; it uses ordinary REST. The exact
  // receipt skips duplicate STT but still needs the existing accepted ACK.
  expect((await uploadReceipt(token,practice.body.data.ticket,bFinal.recognitionReceipt).expect(200)).body.data.advance).toBe(false)
  expect(restRecognition.mock.calls.length).toBe(calls+1)
  expect((await uploadReceipt(token,practice.body.data.ticket,aFinal.recognitionReceipt).expect(200)).body.data).toMatchObject({advance:true,retry:false})
  expect(restRecognition.mock.calls.length).toBe(calls+1)
  expect((await uploadReceipt(token,practice.body.data.ticket,aFinal.recognitionReceipt).expect(200)).body.data.advance).toBe(false)
  expect(restRecognition.mock.calls.length).toBe(calls+2)
  expect((await uploadReceipt(otherToken,bPrompt,bFinal.recognitionReceipt).expect(200)).body.data.advance).toBe(false)
  expect(restRecognition.mock.calls.length).toBe(calls+2)
  expect((await GuidedClassroomProgress.findById(id).lean())?.cursor).toBe(2)
  expect((await GuidedClassroomProgress.findById(otherId).lean())?.cursor).toBe(2)
  const secondB=(await ticketRequest(otherToken,bPrompt).expect(200)).body.data.ticket
  const revoked=await connect(secondB)
  await GuidedStudentConsent.updateOne({studentId:b._id,revision},{$set:{status:'REVOKED'}})
  expect(await finish(revoked.ws,1)).toEqual({type:'unavailable'})
  await revoked.closed
  await GuidedStudentConsent.updateOne({studentId:b._id,revision},{$set:{status:'APPROVED'}})
 }finally{
  for(const ws of clientSockets)try{ws.terminate()}catch{/* closed */}
  detach()
  if(server.listening)await new Promise<void>(resolve=>server.close(()=>resolve()))
  Object.assign(env,oldProvider)
  for(const k of realtimeFlags){if(oldRealtime[k]===undefined)delete process.env[k];else process.env[k]=oldRealtime[k]}
  await GuidedClassroomProgress.deleteOne({_id:otherId})
  await voiceMediaLimiter.resetKey(`${school._id}:${a._id}`)
  await voiceMediaLimiter.resetKey(`${otherSchool._id}:${b._id}`)
 }

 const turn=()=>request(app).post(route+'/guided/turn').set(header(token)).field('sessionId',coloursSteps[2].id).field('locale','en').field('ticket',practice.body.data.ticket).field('durationMs','500').attach('audio',audio,{filename:'fixture.wav',contentType:'audio/wav'})
 const wrong=await turn().expect(200)
 expect(wrong.body.data).toMatchObject({advance:false,retry:true})
 expect(wrong.body.data.ticket).toBeUndefined()
 transcript='red'
 const accepted=await turn().expect(200)
 expect(accepted.body.data).toMatchObject({advance:true,retry:false})
 expect((await GuidedClassroomProgress.findById(id).lean())?.cursor).toBe(2)
 await ack(2,accepted.body.data.ticket).expect(200)
 expect((await ack(2,accepted.body.data.ticket).expect(200)).body.data.cursor).toBe(3)
 await Student.updateOne({_id:a._id},{$inc:{authVersion:1}})
 await availability(token).expect(401)
 const fresh=signToken({sub:String(a._id),schoolId:String(a.schoolId),role:'STUDENT',sv:1})
 expect((await availability(fresh).expect(200)).body.data.guidedState.cursor).toBe(3)
 expect((await GuidedClassroomProgress.findById(teachingId(a)).lean())?.cursor).toBe(guidedSteps.length)
 expect((await availability(otherToken).expect(200)).body.data.guidedState.cursor).toBe(0)
 // Isolated second student: explicit memory consent, a real signed lesson ACK,
 // due review, separate signed review ACK, replay rejection and privacy deletion.
 const memoryRoute='/student/learning-memory/colours'
 const planRoute='/student/learning-memory/plan'
 process.env.TALKORA_ADAPTIVE_LEARNING_ENABLED='NO'
 await request(app).get(planRoute).set(header(otherToken)).expect(404)
 process.env.TALKORA_ADAPTIVE_LEARNING_ENABLED='YES'
 await request(app).get(planRoute).set(header(otherToken)).expect(403)
 await request(app).get(memoryRoute).set(header(otherToken)).expect(403)
 expect(await GuidedLearningMemory.countDocuments()).toBe(0)
 await GuidedStudentConsent.updateOne({studentId:b._id,revision},{$set:{learningMemoryApproved:true,expiresAt:new Date(Date.now()+30*86400000)}})
 await GuidedUnitSchoolRelease.updateOne({schoolId:b.schoolId,revision},{$set:{expiresAt:new Date(Date.now()+30*86400000)}})
 const empty=(await request(app).get(memoryRoute).set(header(otherToken)).expect(200)).body.data
 expect(empty.recordedItems).toBe(0)
 // Fixture cursor only; no historical backfill occurs.
 await GuidedClassroomProgress.create({_id:otherId,cursor:2})
 const memoryPractice=await prompt(2,otherToken).expect(200)
 const bTurn=await request(app).post(route+'/guided/turn').set(header(otherToken)).field('sessionId',coloursSteps[2].id).field('locale','en').field('ticket',memoryPractice.body.data.ticket).field('durationMs','500').attach('audio',audio,{filename:'fixture.wav',contentType:'audio/wav'}).expect(200)
 expect(await GuidedLearningMemory.countDocuments()).toBe(0)
 await ack(2,bTurn.body.data.ticket,otherToken).expect(200)
 await ack(2,bTurn.body.data.ticket,otherToken).expect(200)
 const owner=memoryOwner({id:String(b._id),schoolId:String(b.schoolId),role:'STUDENT'})
 expect(await GuidedLearningMemory.countDocuments({owner})).toBe(1)
 const saved=(await GuidedLearningMemory.findOne({owner}).lean())!
 expect(saved.reviews).toBe(0)
 expect(saved.dueAt.getTime()-saved.lastPractisedAt.getTime()).toBe(86400000)
 expect(JSON.stringify(saved)).not.toContain(String(b._id))
 expect((await request(app).get(memoryRoute).set(header(otherToken)).expect(200)).body.data.due).toHaveLength(0)
 await GuidedLearningMemory.updateOne({_id:saved._id},{$set:{dueAt:new Date(Date.now()-1000)}})
 const due=(await request(app).get(memoryRoute).set(header(otherToken)).expect(200)).body.data.due
 expect(due).toHaveLength(1)
 expect(due[0].stepId).toBe(coloursSteps[2].id)
 const adaptivePlan=(await request(app).get(planRoute).set(header(otherToken)).expect(200)).body.data
 expect(adaptivePlan.mastery).toBe('not-assessed')
 expect(adaptivePlan.units).toHaveLength(1)
 expect(adaptivePlan.units[0]).toMatchObject({unit:'colours',recordedItems:1,adaptive:{dueCount:1,counts:{firstReview:1,repeatPractice:0,spacedPractice:0}}})
 expect(adaptivePlan.units[0].due[0]).toMatchObject({stepId:coloursSteps[2].id,stage:'first-review'})
 expect(adaptivePlan.units[0].due[0].topic).toBeUndefined()
 await request(app).get(planRoute).set(header(fresh)).expect(403)
 // Phase 11 independently consents reporting, not merely voice or memory.
 process.env.TALKORA_GUIDED_INSIGHTS_ENABLED='YES'
 process.env.TALKORA_GUIDED_DASHBOARD_ENABLED='YES'
 const bAdmin=signToken({sub:String(otherSchool._id),schoolId:String(otherSchool._id),role:'SCHOOL_ADMIN'})
 const bInsight='/analytics/guided-learning/students/'+b._id
 const bConsent='/analytics/guided-learning/consents/'+b._id
 expect((await request(app).get(bInsight).set(header(bAdmin)).expect(200)).body.data.units).toHaveLength(0)
 expect((await request(app).get(bConsent).set(header(bAdmin)).expect(200)).body.data.units[1]).toMatchObject({voice:true,reporting:false,memory:true})
 await request(app).get(bConsent).set(header(otherToken)).expect(403)
 await request(app).get('/analytics/guided-learning/consents/'+a._id).set(header(bAdmin)).expect(404)
 await request(app).post(bConsent+'/revoke').set(header(bAdmin)).send({unit:'colours',kind:'approve'}).expect(400)
 // Reporting-purpose approval does not rotate an independent memory scope.
 await GuidedStudentConsent.updateOne({studentId:b._id,revision},{$set:{learningInsightsApproved:true,learningInsightsReview:'fixture-reporting'}},{timestamps:false})
 const dashboard=(await request(app).get(bInsight).set(header(bAdmin)).expect(200)).body.data
 expect(dashboard.units[0]).toMatchObject({levelId:COLOURS_LEVEL,cursor:3,mastery:'not-assessed',revisionSummary:{recordedItems:1,dueCount:1,reviewedItems:0}})
 expect(JSON.stringify(dashboard)).not.toContain(saved.owner)
 expect(JSON.stringify(dashboard)).not.toContain(saved.scope)
 await Student.updateOne({_id:b._id},{$set:{division:'A'}})
 const bOverview=(await request(app).get('/analytics/guided-learning/overview?division=A').set(header(bAdmin)).expect(200)).body.data
 expect(bOverview.units[0]).toMatchObject({participants:1,sessionsAcknowledged:0,revisionSummary:{participants:1,recordedItems:1,dueCount:1}})
 expect((await request(app).get('/analytics/guided-learning/overview?division=B').set(header(bAdmin)).expect(200)).body.data.units).toHaveLength(0)
 const revisionPrompt=(await request(app).post(memoryRoute+'/prompt').set(header(otherToken)).send({stepId:due[0].stepId}).expect(200)).body.data
 const reviewTurn=()=>request(app).post(memoryRoute+'/turn').set(header(otherToken)).field('stepId',due[0].stepId).field('ticket',revisionPrompt.ticket).field('locale','en').field('durationMs','500').attach('audio',audio,{filename:'fixture.wav',contentType:'audio/wav'})
 transcript='blue'
 const failedReview=(await reviewTurn().expect(200)).body.data
 expect(failedReview).toMatchObject({accepted:false,retry:true,evaluationSource:'RULE',retryStrategy:'retry'})
 expect(failedReview.ticket).toBeUndefined()
 transcript='red'
 const passedReview=(await reviewTurn().expect(200)).body.data
 expect(passedReview.accepted).toBe(true)
 expect((await GuidedLearningMemory.findById(saved._id).lean())?.reviews).toBe(0)
 const reviewAck=(ticket:string)=>request(app).post(memoryRoute+'/ack').set(header(otherToken)).send({stepId:due[0].stepId,ticket})
 await reviewAck(revisionPrompt.ticket).expect(409)
 const reviewState=(await reviewAck(passedReview.ticket).expect(200)).body.data
 expect(reviewState).toMatchObject({reviews:1,mastery:'not-assessed'})
 const afterReview=(await request(app).get(planRoute).set(header(otherToken)).expect(200)).body.data.units[0]
 expect(afterReview.adaptive).toMatchObject({dueCount:0,counts:{firstReview:0,repeatPractice:1,spacedPractice:0},recommendation:'return-later'})
 expect(afterReview.due).toHaveLength(0)
 await reviewAck(passedReview.ticket).expect(404)
 expect((await GuidedClassroomProgress.findById(otherId).lean())?.cursor).toBe(3)
 const withdrawn=(await request(app).post(bConsent+'/revoke').set(header(bAdmin)).send({unit:'colours',kind:'reporting'}).expect(200)).body.data
 expect(withdrawn.units[1]).toMatchObject({voice:true,reporting:false,memory:true,reportingRevoked:true})
 expect((await request(app).get(bInsight).set(header(bAdmin)).expect(200)).body.data.units).toHaveLength(0)
 expect((await request(app).get(planRoute).set(header(otherToken)).expect(200)).body.data.units[0].recordedItems).toBe(1)
 process.env.TALKORA_GUIDED_DASHBOARD_ENABLED='NO'
 expect((await request(app).get(bInsight).set(header(bAdmin)).expect(200)).body.data.units).toHaveLength(0)
 process.env.TALKORA_GUIDED_DASHBOARD_ENABLED='YES'
 await request(app).post(bConsent+'/revoke').set(header(bAdmin)).send({unit:'colours',kind:'memory'}).expect(200)
 await GuidedStudentConsent.updateOne({studentId:b._id,revision},{$set:{learningInsightsApproved:true,learningInsightsReview:'fixture-renewed-reporting'},$unset:{learningInsightsRevokedAt:1}},{timestamps:false})
 const withoutMemory=(await request(app).get(bInsight).set(header(bAdmin)).expect(200)).body.data.units[0]
 expect(withoutMemory.cursor).toBe(3)
 expect(withoutMemory.revisionSummary).toBeUndefined()
 process.env.TALKORA_GUIDED_DASHBOARD_ENABLED='NO'
 await request(app).get(memoryRoute).set(header(otherToken)).expect(403)
 await request(app).get(planRoute).set(header(otherToken)).expect(403)
 await request(app).delete('/student/learning-memory').set(header(otherToken)).expect(200)
 expect(await GuidedLearningMemory.countDocuments({owner})).toBe(0)
 process.env.TALKORA_ADAPTIVE_LEARNING_ENABLED='NO'

 // Synthetic checkpoint for a sentence turn; verify shadow, partial, Qwen and signed ACK.
 const sentenceIndex=coloursSteps.findIndex(t=>t.id==='spoken-v2-g01-l02-s04-t03')
 await GuidedClassroomProgress.updateOne({_id:id},{$set:{cursor:sentenceIndex}})
 process.env.TALKORA_GUIDED_QWEN_ENABLED='true'
 process.env.TALKORA_GUIDED_PILOT_ENABLED='NO'
 process.env.TALKORA_GUIDED_SCHOOL_RELEASE_ENABLED='YES'
 process.env.TALKORA_SEMANTIC_SCHOOL_ROLLOUT_ENABLED='YES'
 process.env.TALKORA_SEMANTIC_SCHOOL_UNITS=String(school._id)+':'+COLOURS_LEVEL+':'+revision
 process.env.TALKORA_GUIDED_PILOT_STUDENT_IDS=String(a._id)
 process.env.TALKORA_GUIDED_PILOT_REVIEW_HASH='a'.repeat(64)
 process.env.TALKORA_SERVICE_KEY='synthetic-semantic-bridge-key-000000'
 process.env.TALKORA_UNIVERSAL_SEMANTIC_ENABLED='true'
 process.env.TALKORA_SEMANTIC_EVALUATION_MODE='shadow'
 process.env.TALKORA_ADAPTIVE_RETRY_ENABLED='true'
 let verdict='match'
 const brain=jest.spyOn(global,'fetch').mockImplementation(async(_url,options)=>{
  const {phrase,...scope}=JSON.parse(String(options?.body))
  expect(phrase).toBe('this is red')
  return new Response(JSON.stringify({...scope,verdict}),{status:200})
 })
 const sentencePrompt=await prompt(sentenceIndex,fresh).expect(200)
 const sentenceTurn=(context?:string,progressive=false)=>{const call=request(app).post(route+'/guided/turn').set(header(fresh)).field('sessionId',coloursSteps[sentenceIndex].id).field('locale','en').field('ticket',sentencePrompt.body.data.ticket).field('durationMs','500');if(context)call.field('teacherContext',context);if(progressive)call.field('progressive','1');return call.attach('audio',audio,{filename:'fixture.wav',contentType:'audio/wav'})}
 transcript='this is red'
 process.env.TALKORA_SEMANTIC_SCHOOL_ROLLOUT_ENABLED='NO'
 expect((await sentenceTurn().expect(200)).body.data.advance).toBe(false)
 expect(brain).not.toHaveBeenCalled()
 process.env.TALKORA_SEMANTIC_SCHOOL_ROLLOUT_ENABLED='YES'
 const shadow=(await sentenceTurn().expect(200)).body.data
 expect(shadow.ticket).toBeUndefined()
 expect(shadow.retryStrategy).toBeUndefined()
 process.env.TALKORA_SEMANTIC_EVALUATION_MODE='approve'
 transcript='please repeat the question'
 const repeated=(await sentenceTurn().expect(200)).body.data
 expect(repeated).toMatchObject({retry:true,advance:false,retryStrategy:'REPEAT_QUESTION'})
 expect(repeated.message).toContain(coloursSteps[sentenceIndex].text)
 expect(repeated.ticket).toBeUndefined()
 expect((await GuidedClassroomProgress.findById(id).lean())?.cursor).toBe(sentenceIndex)
 transcript='red'
 const partial=(await sentenceTurn().expect(200)).body.data
 expect(partial).toMatchObject({retry:true,advance:false,retryStrategy:'COMPLETE_SENTENCE'})
 expect(partial.ticket).toBeUndefined()
 expect(partial.message).toContain('full English sentence')
 transcript='this is blue'
 const wrongSentence=(await sentenceTurn().expect(200)).body.data
 expect(wrongSentence).toMatchObject({retry:true,advance:false,retryStrategy:'REFOCUS'})
 expect(wrongSentence.ticket).toBeUndefined()
 // Separate opt-in for optional, non-credit Colours playback. A supported
 // browser can request a stream, but rollout must be authorized by the server.
 process.env.TALKORA_GUIDED_PROGRESSIVE_ENABLED='true'
 process.env.TALKORA_COLOURS_GUIDED_PROGRESSIVE_ENABLED='false'
 process.env.AZURE_SPEECH_OUTPUT_FORMAT='audio-24khz-48kbitrate-mono-mp3'
 expect((await availability(fresh).expect(200)).body.data.guidedProgressive).toBe(false)
 await voiceMediaLimiter.resetKey(`${school._id}:${a._id}`)
 expect((await sentenceTurn(undefined,true).expect(200)).body.data.streamTicket).toBeUndefined()
 process.env.TALKORA_COLOURS_GUIDED_PROGRESSIVE_ENABLED='true'
 expect((await availability(fresh).expect(200)).body.data.guidedProgressive).toBe(false)
 process.env.TALKORA_GUIDED_PILOT_ENABLED='YES'
 expect((await availability(fresh).expect(200)).body.data.guidedProgressive).toBe(true)
 const offered=(await sentenceTurn(undefined,true).expect(200)).body.data
 expect(offered).toMatchObject({retry:true,advance:false,provider:'azure',contentType:'application/x-ndjson',audioBase64:''})
 expect(offered.streamTicket).toMatch(/^[a-f0-9]{48}$/)
 expect(offered.ticket).toBeUndefined()
 const chunk=Buffer.from('{"type":"synthetic-test"}\n')
 const provider=jest.spyOn(AzureVoiceProvider.prototype,'openSupportStream').mockImplementation(()=>({
  provider:'azure',contentType:'application/x-ndjson',body:new ReadableStream<Uint8Array>({start(controller){controller.enqueue(chunk);controller.close()}})
 }))
 const streamBody={sessionId:coloursSteps[sentenceIndex].id,locale:'en',ticket:sentencePrompt.body.data.ticket,streamTicket:offered.streamTicket}
 await request(app).post(route+'/guided/progressive-reply').set(header(otherToken)).send(streamBody).expect(403)
 expect(provider).not.toHaveBeenCalled()
 const streamed=await request(app).post(route+'/guided/progressive-reply').set(header(fresh)).send(streamBody).expect(200)
 expect(streamed.headers['content-type']).toContain('application/x-ndjson')
 expect(provider).toHaveBeenCalledTimes(1)
 await request(app).post(route+'/guided/progressive-reply').set(header(fresh)).send(streamBody).expect(409)
 expect(provider).toHaveBeenCalledTimes(1)
 expect((await GuidedClassroomProgress.findById(id).lean())?.cursor).toBe(sentenceIndex)
 provider.mockRestore()
 process.env.TALKORA_COLOURS_GUIDED_PROGRESSIVE_ENABLED='false'
 process.env.TALKORA_GUIDED_PILOT_ENABLED='NO'
 await voiceMediaLimiter.resetKey(`${school._id}:${a._id}`)

 transcript='this is red'
 verdict='uncertain'
 const uncertain=(await sentenceTurn().expect(200)).body.data
 expect(uncertain).toMatchObject({retry:true,advance:false,retryStrategy:'REPEAT_CLEARLY'})
 expect(uncertain.ticket).toBeUndefined()
 expect((await GuidedClassroomProgress.findById(id).lean())?.cursor).toBe(sentenceIndex)
 process.env.TALKORA_PERSONALIZED_TEACHER_ENABLED='true'
 process.env.TALKORA_TEACHER_CONTRACT_V2='false'
 transcript='red'
 const nudge=(await sentenceTurn().expect(200)).body.data
 expect(nudge).toMatchObject({coachingStage:'NUDGE',advance:false,retry:true})
 await ack(sentenceIndex,nudge.teacherContext,fresh).expect(409)
 const scaffold=(await sentenceTurn(nudge.teacherContext).expect(200)).body.data
 expect(scaffold).toMatchObject({coachingStage:'SCAFFOLD',advance:false})
 const modelReply=(await sentenceTurn(scaffold.teacherContext).expect(200)).body.data
 expect(modelReply).toMatchObject({coachingStage:'MODEL',advance:false})
 expect(modelReply.message).toContain('It is red.')
 transcript='red ka matlab'
 const help=(await sentenceTurn(modelReply.teacherContext).expect(200)).body.data
 expect(help).toMatchObject({coachingStage:'HELP',advance:false,language:'hi-IN',englishReturn:'It is red.'})
 expect(help.ticket).toBeUndefined()
 expect((await GuidedClassroomProgress.findById(id).lean())?.cursor).toBe(sentenceIndex)
 transcript='this is red'
 verdict='match'
 process.env.TALKORA_GUIDED_PILOT_ENABLED='YES'
 process.env.TALKORA_COLOURS_GUIDED_PROGRESSIVE_ENABLED='true'
 const semantic=await sentenceTurn(help.teacherContext,true).expect(200)
 expect(semantic.body.data.streamTicket).toBeUndefined()
 expect(semantic.body.data.audioBase64).toBeTruthy()
 process.env.TALKORA_COLOURS_GUIDED_PROGRESSIVE_ENABLED='false'
 process.env.TALKORA_GUIDED_PILOT_ENABLED='NO'
 expect(semantic.body.data).toMatchObject({advance:true,retry:false,evaluationSource:'QWEN_SEMANTIC'})
 expect((await GuidedClassroomProgress.findById(id).lean())?.cursor).toBe(sentenceIndex)
 expect((await ack(sentenceIndex,semantic.body.data.ticket,fresh).expect(200)).body.data.cursor).toBe(sentenceIndex+1)
 expect(brain).toHaveBeenCalledTimes(3)
 // Read-only, consented educator evidence from exact current release cursor.
 const admin=signToken({sub:String(school._id),schoolId:String(school._id),role:'SCHOOL_ADMIN'})
 const foreign=signToken({sub:String(otherSchool._id),schoolId:String(otherSchool._id),role:'SCHOOL_ADMIN'})
 const insight='/analytics/guided-learning/students/'+a._id
 process.env.TALKORA_GUIDED_INSIGHTS_ENABLED='NO'
 await request(app).get(insight).set(header(admin)).expect(404)
 process.env.TALKORA_GUIDED_INSIGHTS_ENABLED='YES'
 await request(app).get(insight).expect(401)
 await request(app).get(insight).set(header(fresh)).expect(403)
 await request(app).get(insight).set(header(foreign)).expect(404)
 await GuidedSchoolRelease.create({_id:school._id,revision:GUIDED_REVISION,status:'APPROVED',reviewHash:process.env.TALKORA_GUIDED_PILOT_REVIEW_HASH,expiresAt,...evidence})
 await GuidedStudentConsent.create({schoolId:school._id,studentId:a._id,revision:GUIDED_REVISION,status:'APPROVED',expiresAt})
 const report=(await request(app).get(insight).set(header(admin)).expect(200)).body.data
 expect(report.units).toHaveLength(2)
 expect(report.units.find((u:{levelId:string})=>u.levelId===COLOURS_LEVEL)).toMatchObject({cursor:sentenceIndex+1,mastery:'not-assessed',complete:false})
 expect(report.units[0]).toMatchObject({complete:true,sessionsAcknowledged:16,mastery:'not-assessed'})
 expect(JSON.stringify(report)).not.toContain(String(a._id))
 const overview=(await request(app).get('/analytics/guided-learning/overview').set(header(admin)).expect(200)).body.data
 expect(overview.rosterSample).toBe(1)
 expect(overview.units).toHaveLength(2)
 expect(overview.units[0]).toMatchObject({participants:1,started:1,completed:1})
 const teacher=await Teacher.create({schoolId:school._id,name:'Synthetic teacher',email:'synthetic@example.invalid',passwordHash:'fixture',status:'active',assignedClassId:cls._id,assignedGrade:1})
 const teacherToken=signToken({sub:String(teacher._id),schoolId:String(school._id),role:'TEACHER'})
 await request(app).get(insight).set(header(teacherToken)).expect(404)
 await Student.updateOne({_id:a._id},{$set:{teacherId:teacher._id}})
 await request(app).get(insight).set(header(teacherToken)).expect(200)
 expect((await request(app).get('/analytics/guided-learning/overview').set(header(teacherToken)).expect(200)).body.data.rosterSample).toBe(1)
 process.env.TALKORA_GUIDED_DASHBOARD_ENABLED='YES'
 await request(app).get('/analytics/guided-learning/consents/'+a._id).set(header(teacherToken)).expect(403)
 await request(app).post('/analytics/guided-learning/consents/'+a._id+'/revoke').set(header(teacherToken)).send({unit:'hello',kind:'reporting'}).expect(403)
 expect((await request(app).get(insight).set(header(teacherToken)).expect(200)).body.data.units).toHaveLength(0)
 await GuidedStudentConsent.updateOne({studentId:a._id,revision:GUIDED_REVISION},{$set:{learningInsightsApproved:true,learningInsightsReview:'fixture-reporting'}},{timestamps:false})
 expect((await request(app).get(insight).set(header(teacherToken)).expect(200)).body.data.units).toHaveLength(1)
 await Teacher.updateOne({_id:teacher._id},{$set:{assignedGrade:2}})
 await request(app).get(insight).set(header(teacherToken)).expect(403)
 await Teacher.updateOne({_id:teacher._id},{$set:{assignedGrade:1}})
 await GuidedStudentConsent.updateOne({studentId:a._id,revision:GUIDED_REVISION},{$set:{learningInsightsReview:'invalid'}})
 expect((await request(app).get(insight).set(header(teacherToken)).expect(200)).body.data.units).toHaveLength(0)
 process.env.TALKORA_GUIDED_DASHBOARD_ENABLED='NO'
 await Teacher.updateOne({_id:teacher._id},{$set:{status:'suspended'}})
 await request(app).get(insight).set(header(teacherToken)).expect(403)
 await GuidedStudentConsent.updateOne({studentId:a._id,revision},{$set:{status:'REVOKED'}})
 await availability(fresh).expect(403)
 // The extra synthetic repeat request exhausts this fixture's 18-request
 // bucket. Simulate a fresh test window to exercise revoked consent itself,
 // not the earlier rate-limit middleware. Production limits are unchanged.
 await voiceMediaLimiter.resetKey(`${school._id}:${a._id}`)
 await sentenceTurn().expect(403)
 const revoked=(await request(app).get(insight).set(header(admin)).expect(200)).body.data
 expect(revoked.units.map((u:{levelId:string})=>u.levelId)).not.toContain(COLOURS_LEVEL)
 expect((await GuidedClassroomProgress.findById(id).lean())?.cursor).toBe(sentenceIndex+1)
},90000)

