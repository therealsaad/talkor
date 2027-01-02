/** Disposable synthetic database only. Never connect to a hosted school. */
import mongoose from 'mongoose'
import * as releaseEvidence from '../../src/scripts/class5-health-release-evidence'
import {fixtureEvidence} from '../class5-health-evidence-fixture'
import { randomUUID } from 'node:crypto'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { School } from '../../src/models/School'
import { Student } from '../../src/models/Student'
import { CurriculumClass } from '../../src/models/CurriculumClass'
import { Level } from '../../src/models/Level'
import { Lesson } from '../../src/models/Lesson'
import { Progress } from '../../src/models/Progress'
import { describingPeoplePractice, DESCRIBING_PEOPLE_RELEASE } from '../../src/services/describing-people-practice'
import { DESCRIBING_PEOPLE_DATA, DESCRIBING_PEOPLE_LEVEL_ID } from '../../src/curriculum/spoken-v2/describing-people'
import { healthDoctorPractice as clinic, HEALTH_DOCTOR_RELEASE } from '../../src/services/health-doctor-practice'
import { HEALTH_DOCTOR_DATA, HEALTH_DOCTOR_LEVEL_ID } from '../../src/curriculum/spoken-v2/health-and-doctor'

const dbName='class5_clinic_'+randomUUID().replace(/-/g,'')
let memory:MongoMemoryServer|undefined
beforeAll(async()=>{
  memory=await MongoMemoryServer.create({binary:{version:process.env.MONGOMS_VERSION||'7.0.14'}})
  await mongoose.connect(memory.getUri(),{dbName,serverSelectionTimeoutMS:15000})
},90000)
afterAll(async()=>{
  if(mongoose.connection.readyState===1&&mongoose.connection.name===dbName){
    await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  }
  jest.restoreAllMocks()
  await memory?.stop()
},90000)

it('requires Level 1 and unique certified Level 2; isolates signed progress, retry and replay',async()=>{
  const reviewed=fixtureEvidence('a'.repeat(64))
  const certification=releaseEvidence.clinicRuntimeCertification(reviewed)!
  jest.spyOn(releaseEvidence,'clinicRuntimeCertification').mockReturnValue(certification)
  const school=await School.create({name:'Clinic Test School',code:'C5CLINIC',passwordHash:'fixture',status:'active'})
  const cls=await CurriculumClass.create({grade:5,name:'Class 5',order:5,status:'active'})
  const l1=await Level.create({classId:cls._id,number:1,unitNumber:1,order:1,title:'Describing People',place:'Campus',status:'active',availability:'PUBLISHED'})
  await Lesson.create({levelId:l1._id,order:1,title:'Describing People',status:'active',settings:{experienceId:DESCRIBING_PEOPLE_LEVEL_ID,spokenV2Release:DESCRIBING_PEOPLE_RELEASE,studentPlayable:true}})
  const l2=await Level.create({classId:cls._id,number:2,unitNumber:2,order:2,title:'Health and the Doctor',place:'Clinic',status:'active',availability:'PUBLISHED',requiredLevelId:l1._id})
  const lesson=await Lesson.create({levelId:l2._id,order:1,title:'Health and the Doctor',status:'active',settings:{experienceId:HEALTH_DOCTOR_LEVEL_ID,spokenV2Release:HEALTH_DOCTOR_RELEASE,studentPlayable:true}})
  const first=await Student.create({schoolId:school._id,grade:5,fullName:'Synthetic First',rollNumber:'1',passwordHash:'fixture',status:'active'})
  const second=await Student.create({schoolId:school._id,grade:5,fullName:'Synthetic Second',rollNumber:'2',passwordHash:'fixture',status:'active'})
  const actor={role:'STUDENT',id:first._id.toString(),schoolId:school._id.toString()}
  const other={...actor,id:second._id.toString()}
  const rubric={vocabulary:4,grammar:3,fluency:null,decisionSource:'DETERMINISTIC_FALLBACK'}
  await expect(clinic.readState(actor,'start')).rejects.toThrow()
  // Complete L1 through the canonical receipt path, not synthetic progress flags.
  for(const learner of [actor,other]){
    await describingPeoplePractice.readState(learner,'start')
    for(const step of DESCRIBING_PEOPLE_DATA.sessions){
      const ticket=await describingPeoplePractice.receipt(learner,step.id,'learning',rubric)
      await describingPeoplePractice.acknowledge(learner,step.id,ticket)
    }
  }
  await expect(clinic.readState(actor,'start')).rejects.toThrow()
  // Approval is seeded solely inside the disposable test DB.
  await Lesson.updateOne({_id:lesson._id},{$set:{'settings.healthDoctorCertification':'approved-v2','settings.clinicPackageDigest':certification.packageDigest,'settings.clinicEvidenceDigest':certification.evidenceDigest}})
  expect((await clinic.readState(actor,'start')).cursor).toBe(0)
  expect((await clinic.readState(other,'start')).cursor).toBe(0)
  const sessions=HEALTH_DOCTOR_DATA.sessions
  const ticket=await clinic.receipt(actor,sessions[0].id,'learning',rubric)
  await expect(clinic.acknowledge(other,sessions[0].id,ticket)).rejects.toThrow()
  await expect(clinic.acknowledge(actor,sessions[1].id,ticket)).rejects.toThrow()
  await expect(clinic.acknowledge(actor,sessions[0].id,'invalid-ticket')).rejects.toThrow()
  expect((await clinic.acknowledge(actor,sessions[0].id,ticket)).cursor).toBe(1)
  expect((await clinic.acknowledge(actor,sessions[0].id,ticket)).cursor).toBe(1)
  expect((await clinic.readState(other)).cursor).toBe(0)
  for(const step of sessions.slice(1)){
    const ack=await clinic.receipt(actor,step.id,'learning',rubric)
    await clinic.acknowledge(actor,step.id,ack)
    if(step.order===sessions.length)expect((await clinic.acknowledge(actor,step.id,ack)).cursor).toBe(16)
  }
  const before=await Progress.findOne({studentId:actor.id,classId:cls._id}).lean()
  expect(before?.healthDoctorPractice?.cursor).toBe(16)
  expect(before?.describingPeoplePractice?.cursor).toBe(16)
  expect((await clinic.readState(actor,'replay')).cursor).toBe(0)
  const review=await clinic.receipt(actor,sessions[0].id,'replay',rubric)
  await expect(clinic.acknowledge(actor,sessions[0].id,review,'learning')).rejects.toThrow()
  expect((await clinic.acknowledge(actor,sessions[0].id,review,'replay')).cursor).toBe(1)
  const after=await Progress.findOne({studentId:actor.id,classId:cls._id}).lean()
  expect(after?.xp).toBe(before?.xp)
  expect(after?.healthDoctorPractice?.cursor).toBe(16)
  expect(after?.healthDoctorReview?.cursor).toBe(1)
},90000)
