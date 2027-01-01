import mongoose from 'mongoose'
import { CurriculumClass } from '../../src/models/CurriculumClass'
import { Level } from '../../src/models/Level'
import { Lesson } from '../../src/models/Lesson'
import { class5HealthRelease,class5HealthScope } from '../../src/scripts/class5-health-delegated-release'
import * as evidence from '../../src/scripts/class5-health-release-evidence'
import { fixtureEvidence } from '../class5-health-evidence-fixture'
import { connectReplicaSetTestDatabase,clearTestDatabase,disconnectTestDatabase } from './dbTestUtils'

beforeAll(connectReplicaSetTestDatabase,90000)
afterEach(async()=>{jest.restoreAllMocks();await clearTestDatabase()})
afterAll(disconnectTestDatabase,60000)
async function fixture(){
  const parent=await CurriculumClass.create({grade:5,name:'Class 5',order:5,status:'active'})
  const first=await Level.create({classId:parent._id,number:1,order:1,unitNumber:1,title:'Describing People',place:'Campus',status:'active',availability:'PUBLISHED'})
  const original=await Lesson.create({levelId:first._id,title:'Describing People',order:1,status:'active',settings:{experienceId:'spoken-v2-g05-l01',spokenV2Release:'spoken-v2-g05-l01-r1',studentPlayable:true}})
  const second=await Level.create({classId:parent._id,number:2,order:2,unitNumber:2,title:'Health and the Doctor',place:'Clinic',status:'draft',availability:'UPCOMING'})
  const next=await Level.create({classId:parent._id,number:3,order:3,unitNumber:3,title:'Level 3',place:'School',status:'draft',availability:'UPCOMING'})
  return {original,first,second,next}
}
function mockReviewed(){
  const digest='a'.repeat(64)
  jest.spyOn(evidence,'clinicPackageDigest').mockReturnValue(digest)
  jest.spyOn(evidence,'clinicReviewedEvidence').mockReturnValue(fixtureEvidence(digest))
}
it('blocks absent genuine evidence and never mutates production-shaped records',async()=>{
  jest.spyOn(evidence,'clinicReviewedEvidence').mockReturnValue({status:'pending'})
  const {second}=await fixture()
  const preview=await class5HealthRelease(false,{})
  expect(preview.blockers.length).toBeGreaterThan(0)
  await expect(class5HealthRelease(true,{TALKORA_CLASS5_OWNER_APPROVAL:class5HealthScope+':'+preview.snapshot})).rejects.toThrow('blocked')
  expect((await Level.findById(second._id))?.status).toBe('draft')
  expect(await Lesson.countDocuments({levelId:second._id})).toBe(0)
},90000)
it('activates exact Level 2 only with fixture review, atomic audit and linked prerequisite',async()=>{
  mockReviewed()
  const {original,first,second,next}=await fixture()
  const existing=await Lesson.create({levelId:second._id,title:'Health and the Doctor',order:1,status:'draft',xpReward:70,settings:{experienceId:'spoken-v2-g05-l02',spokenV2Release:'spoken-v2-g05-l02-r1',studentPlayable:false}})
  const l1Before=await Lesson.findById(original._id).lean()
  const nextBefore=await Level.findById(next._id).lean()
  const before=await class5HealthRelease(false,{})
  expect(before.blockers).toEqual([])
  expect(before.plan[0].action).toBe('activate')
  const approval={TALKORA_CLASS5_OWNER_APPROVAL:class5HealthScope+':'+before.snapshot}
  const audit=await mongoose.connection.db!.createCollection<{_id:string}>('clinicreleasefixture')
  try{
    await expect(class5HealthRelease(true,approval,async session=>{await audit.insertOne({_id:'fail'},{session});throw Error('Audit failed')})).rejects.toThrow('Audit failed')
    expect((await Lesson.findById(existing._id))?.status).toBe('draft')
    expect(await audit.countDocuments()).toBe(0)
    const done=await class5HealthRelease(true,approval,async session=>{await audit.insertOne({_id:'ok'},{session})})
    expect(done.plan[0].action).toBe('retain')
    const saved=await Lesson.findById(existing._id)
    expect(saved?.xpReward).toBe(70)
    expect(saved?.settings).toMatchObject({studentPlayable:true,healthDoctorCertification:'approved-v2'})
    expect((await Level.findById(second._id))?.requiredLevelId?.equals(first._id)).toBe(true)
    expect(await Lesson.findById(original._id).lean()).toEqual(l1Before)
    expect(await Level.findById(next._id).lean()).toEqual(nextBefore)
    expect(await audit.countDocuments()).toBe(1)
    await expect(class5HealthRelease(true,approval)).rejects.toThrow('blocked')
  }finally{await audit.drop()}
},90000)
it('refuses competing active legacy content and does not rewrite it',async()=>{
  mockReviewed()
  const {second}=await fixture()
  const legacy=await Lesson.create({levelId:second._id,title:'Existing legacy',order:1,status:'active'})
  const before=await Lesson.findById(legacy._id).lean()
  const report=await class5HealthRelease(false,{})
  expect(report.blockers).toContain('Competing Level 2 lessons require independent reconciliation')
  await expect(class5HealthRelease(true,{TALKORA_CLASS5_OWNER_APPROVAL:class5HealthScope+':'+report.snapshot})).rejects.toThrow('blocked')
  expect(await Lesson.findById(legacy._id).lean()).toEqual(before)
},90000)
