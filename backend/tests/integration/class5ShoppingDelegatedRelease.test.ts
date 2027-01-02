import mongoose from 'mongoose'
import { CurriculumClass } from '../../src/models/CurriculumClass'
import { Level } from '../../src/models/Level'
import { Lesson } from '../../src/models/Lesson'
import { class5ShoppingRelease,class5ShoppingScope } from '../../src/scripts/class5-shopping-delegated-release'
import * as evidence from '../../src/scripts/class5-shopping-release-evidence'
import * as clinicEvidence from '../../src/scripts/class5-health-release-evidence'
import { connectReplicaSetTestDatabase,clearTestDatabase,disconnectTestDatabase } from './dbTestUtils'

beforeAll(connectReplicaSetTestDatabase,90000)
afterEach(async()=>{jest.restoreAllMocks();await clearTestDatabase()})
afterAll(disconnectTestDatabase,60000)
const clinicDigest='c'.repeat(64), clinicReviewDigest='d'.repeat(64)
async function fixture(staged=true){
  const parent=await CurriculumClass.create({grade:5,name:'Class 5',order:5,status:'active'})
  const first=await Level.create({classId:parent._id,number:1,order:1,unitNumber:1,title:'Describing People',place:'Campus',status:'active',availability:'PUBLISHED'})
  await Lesson.create({levelId:first._id,title:'Describing People',order:1,status:'active',settings:{experienceId:'spoken-v2-g05-l01',spokenV2Release:'spoken-v2-g05-l01-r1',studentPlayable:true}})
  const second=await Level.create({classId:parent._id,number:2,order:2,unitNumber:2,title:'Health and the Doctor',place:'Clinic',status:'active',availability:'PUBLISHED',requiredLevelId:first._id})
  const clinic=await Lesson.create({levelId:second._id,title:'Health and the Doctor',order:1,status:'active',settings:{experienceId:'spoken-v2-g05-l02',spokenV2Release:'spoken-v2-g05-l02-r1',studentPlayable:true,studentPublicationAuthority:'delegated-maintainer-v1',healthDoctorCertification:'pending-v2',clinicPackageDigest:clinicDigest,clinicEvidenceDigest:clinicReviewDigest}})
  const third=await Level.create({classId:parent._id,number:3,order:3,unitNumber:3,title:'Shopping and Bargaining',place:'Bazaar Square',status:'draft',availability:'UPCOMING'})
  const next=await Level.create({classId:parent._id,number:4,order:4,unitNumber:4,title:'Level 4',place:'School',status:'draft',availability:'UPCOMING'})
  const draft=staged?await Lesson.create({levelId:third._id,title:'Shopping and Bargaining',order:1,status:'draft',xpReward:77,settings:{experienceId:'spoken-v2-g05-l03',spokenV2Release:'spoken-v2-g05-l03-r1',studentPlayable:false,preservedNote:'fixture'}}):null
  const progressCollection=mongoose.connection.db!.collection('progresses')
  const progress=await progressCollection.insertOne({studentId:new mongoose.Types.ObjectId(),classId:parent._id,levels:[{levelId:second._id,status:'completed',timeSpentSeconds:227}],xp:123})
  return {parent,first,second,clinic,third,next,draft,progressCollection,progressId:progress.insertedId}
}
function mockReviewedFixture(){
  // Exercise only the isolated transaction with fabricated evidence. The
  // actual pending evidence and advisory runtime are separately tested.
  jest.spyOn(evidence,'shoppingPackageDigest').mockReturnValue('a'.repeat(64))
  jest.spyOn(evidence,'shoppingReviewedEvidence').mockReturnValue({fixtureOnly:true})
  jest.spyOn(evidence,'shoppingEvidenceBlockers').mockReturnValue([])
  jest.spyOn(clinicEvidence,'clinicRuntimeCertification').mockReturnValue({packageDigest:clinicDigest,evidenceDigest:clinicReviewDigest})
}
it('fails closed for pending real evidence, does not write, and requires an audit hook',async()=>{
  const {third,draft}=await fixture()
  const report=await class5ShoppingRelease(false,{})
  expect(report.blockers).toContain('Authoritative live Qwen teaching is not certified')
  const approval={TALKORA_CLASS5_OWNER_APPROVAL:class5ShoppingScope+':'+report.snapshot}
  await expect(class5ShoppingRelease(true,approval)).rejects.toThrow('audit is required')
  await expect(class5ShoppingRelease(true,approval,async()=>{})).rejects.toThrow('blocked')
  expect((await Level.findById(third._id))?.status).toBe('draft')
  expect((await Lesson.findById(draft!._id))?.status).toBe('draft')
},90000)
it('synthetic approved transaction preserves exact IDs, XP, prerequisite, unrelated data and progress; audit rollback is atomic',async()=>{
  mockReviewedFixture()
  const {second,third,clinic,next,draft,progressCollection,progressId}=await fixture()
  const clinicBefore=await Lesson.findById(clinic._id).lean(), nextBefore=await Level.findById(next._id).lean()
  const progressBefore=await progressCollection.findOne({_id:progressId})
  const report=await class5ShoppingRelease(false,{})
  expect(report.blockers).toEqual([])
  expect(report.plan[0].action).toBe('activate')
  const approval={TALKORA_CLASS5_OWNER_APPROVAL:class5ShoppingScope+':'+report.snapshot}
  const audit=await mongoose.connection.db!.createCollection<{_id:string}>('shoppingreleasefixture')
  try{
    await expect(class5ShoppingRelease(true,approval,async session=>{await audit.insertOne({_id:'fail'},{session});throw Error('Audit failed')})).rejects.toThrow('Audit failed')
    expect((await Lesson.findById(draft!._id))?.status).toBe('draft')
    expect(await audit.countDocuments()).toBe(0)
    const applied=await class5ShoppingRelease(true,approval,async session=>{await audit.insertOne({_id:'ok'},{session})})
    expect(applied.plan[0].action).toBe('retain')
    const saved=await Lesson.findById(draft!._id)
    expect(saved?.xpReward).toBe(77)
    expect(saved?.settings).toMatchObject({studentPlayable:true,shoppingCertification:'approved-v1',preservedNote:'fixture'})
    expect((await Level.findById(third._id))?.requiredLevelId?.equals(second._id)).toBe(true)
    expect(await Lesson.findById(clinic._id).lean()).toEqual(clinicBefore)
    expect(await Level.findById(next._id).lean()).toEqual(nextBefore)
    expect(await progressCollection.findOne({_id:progressId})).toEqual(progressBefore)
    expect(await Lesson.countDocuments({levelId:third._id})).toBe(1)
    expect(await audit.countDocuments()).toBe(1)
    await expect(class5ShoppingRelease(true,approval,async()=>{})).rejects.toThrow('blocked')
  }finally{await audit.drop()}
},90000)
it('never creates replacement lessons, refuses competing legacy rows or missing certified prerequisite',async()=>{
  mockReviewedFixture()
  const {third,clinic}=await fixture(false)
  const legacy=await Lesson.create({levelId:third._id,title:'Legacy lesson',order:1,status:'active',xpReward:55})
  const prior=await Lesson.findById(legacy._id).lean()
  const report=await class5ShoppingRelease(false,{})
  expect(report.blockers).toEqual(expect.arrayContaining(['Competing Level 3 lessons require independent reconciliation','Exact staged shopping lesson required; never create or replace legacy lesson IDs in publication']))
  await expect(class5ShoppingRelease(true,{TALKORA_CLASS5_OWNER_APPROVAL:class5ShoppingScope+':'+report.snapshot},async()=>{})).rejects.toThrow('blocked')
  expect(await Lesson.findById(legacy._id).lean()).toEqual(prior)
  expect(await Lesson.countDocuments({levelId:third._id})).toBe(1)
  await Lesson.updateOne({_id:clinic._id},{$set:{'settings.studentPlayable':false}})
  expect((await class5ShoppingRelease(false,{})).blockers).toContain('Exactly one published Health and the Doctor prerequisite required')
},90000)

