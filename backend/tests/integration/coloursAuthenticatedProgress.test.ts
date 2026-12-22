/** Real JWT/Express and disposable Mongo. Provider audio and STT are synthetic test doubles. */
import express from 'express'
import request from 'supertest'
import mongoose from 'mongoose'
import { createHash,randomUUID } from 'node:crypto'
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
const flags=['TALKORA_COLOURS_GUIDED_PROGRESSIVE_ENABLED','TALKORA_GUIDED_PROGRESSIVE_ENABLED','AZURE_SPEECH_OUTPUT_FORMAT','TALKORA_COLOURS_STUDENT_ENABLED','TALKORA_COLOURS_REVIEW_HASH','TALKORA_SHARED_RATE_LIMITS','TALKORA_COLOURS_QWEN_ENABLED','TALKORA_GUIDED_QWEN_ENABLED','TALKORA_GUIDED_PILOT_ENABLED','TALKORA_GUIDED_PILOT_STUDENT_IDS','TALKORA_GUIDED_PILOT_REVIEW_HASH','TALKORA_SERVICE_KEY','TALKORA_SEMANTIC_EVALUATION_MODE','TALKORA_UNIVERSAL_SEMANTIC_ENABLED','TALKORA_ADAPTIVE_RETRY_ENABLED','TALKORA_PERSONALIZED_TEACHER_ENABLED','TALKORA_TEACHER_CONTRACT_V2','TALKORA_GUIDED_INSIGHTS_ENABLED','TALKORA_SEMANTIC_SCHOOL_ROLLOUT_ENABLED','TALKORA_SEMANTIC_SCHOOL_UNITS','TALKORA_GUIDED_SCHOOL_RELEASE_ENABLED','TALKORA_GUIDED_MEMORY_ENABLED'] as const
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
 jest.spyOn(speech,'getSpeechProvider').mockReturnValue({name:'sarvam',transcribe:async()=>({available:true,transcript,languageCode:'en-IN'})})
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
 expect((await StudentLessonFastService.next(String(a._id))).lessonId).toBe(String(hello._id))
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
 expect(await StudentLessonFastService.lesson(String(a._id),String(lesson._id))).toMatchObject({experienceId:COLOURS_LEVEL,activities:[]})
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
 const revisionPrompt=(await request(app).post(memoryRoute+'/prompt').set(header(otherToken)).send({stepId:due[0].stepId}).expect(200)).body.data
 const reviewTurn=()=>request(app).post(memoryRoute+'/turn').set(header(otherToken)).field('stepId',due[0].stepId).field('ticket',revisionPrompt.ticket).field('locale','en').field('durationMs','500').attach('audio',audio,{filename:'fixture.wav',contentType:'audio/wav'})
 transcript='blue'
 const failedReview=(await reviewTurn().expect(200)).body.data
 expect(failedReview).toMatchObject({accepted:false,retry:true})
 expect(failedReview.ticket).toBeUndefined()
 transcript='red'
 const passedReview=(await reviewTurn().expect(200)).body.data
 expect(passedReview.accepted).toBe(true)
 expect((await GuidedLearningMemory.findById(saved._id).lean())?.reviews).toBe(0)
 const reviewAck=(ticket:string)=>request(app).post(memoryRoute+'/ack').set(header(otherToken)).send({stepId:due[0].stepId,ticket})
 await reviewAck(revisionPrompt.ticket).expect(409)
 const reviewState=(await reviewAck(passedReview.ticket).expect(200)).body.data
 expect(reviewState).toMatchObject({reviews:1,mastery:'not-assessed'})
 await reviewAck(passedReview.ticket).expect(404)
 expect((await GuidedClassroomProgress.findById(otherId).lean())?.cursor).toBe(3)
 await GuidedStudentConsent.updateOne({studentId:b._id,revision},{$set:{learningMemoryApproved:false}})
 await request(app).get(memoryRoute).set(header(otherToken)).expect(403)
 await request(app).delete('/student/learning-memory').set(header(otherToken)).expect(200)
 expect(await GuidedLearningMemory.countDocuments({owner})).toBe(0)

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
},60000)

