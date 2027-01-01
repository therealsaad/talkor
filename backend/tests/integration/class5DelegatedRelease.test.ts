import mongoose from 'mongoose'
import {createHash} from 'node:crypto'
import {CurriculumClass} from '../../src/models/CurriculumClass'
import {Level} from '../../src/models/Level'
import {Lesson} from '../../src/models/Lesson'
import {S3Service} from '../../src/services/S3Service'
import {class5Release,class5Scope,class5MediaKeys} from '../../src/scripts/class5-delegated-release'
import {DESCRIBING_PEOPLE_REVISION} from '../../src/curriculum/spoken-v2/describing-people'
import {connectReplicaSetTestDatabase,clearTestDatabase,disconnectTestDatabase} from './dbTestUtils'

beforeAll(connectReplicaSetTestDatabase,90000)
afterEach(async()=>{jest.restoreAllMocks();await clearTestDatabase()})
afterAll(disconnectTestDatabase,60000)

const scope='spoken-v2-g05-l01'
function mockMedia(){
  const audio=Buffer.alloc(16044)
  audio.write('RIFF');audio.writeUInt32LE(audio.length-8,4);audio.write('WAVEfmt ',8)
  audio.writeUInt32LE(16,16);audio.writeUInt16LE(1,20);audio.writeUInt16LE(1,22)
  audio.writeUInt32LE(16000,24);audio.writeUInt32LE(32000,28);audio.writeUInt16LE(2,32);audio.writeUInt16LE(16,34)
  audio.write('data',36);audio.writeUInt32LE(audio.length-44,40)
  jest.spyOn(S3Service,'headAudio').mockResolvedValue({contentLength:audio.length,contentType:'audio/wav',
    cacheControl:'private',serverSideEncryption:'AES256',sha256:createHash('sha256').update(audio).digest('hex')})
  jest.spyOn(S3Service,'getAudio').mockResolvedValue(audio)
}
async function fixture(){
  const parent=await CurriculumClass.create({grade:5,name:'Class 5',order:5,status:'active'})
  const level=await Level.create({classId:parent._id,number:1,order:1,title:'Describing People',place:'Friendship Campus',
    status:'active',availability:'PUBLISHED',curriculumVersion:'class5-unpublished'})
  const legacy=await Lesson.create({levelId:level._id,title:'My Favourite Things',order:1,status:'active',xpReward:230})
  const selected=await Lesson.create({levelId:level._id,title:'Describing People',order:1,status:'draft',
    xpReward:100,settings:{experienceId:scope,spokenV2Release:scope+'-r1',narrationRevision:DESCRIBING_PEOPLE_REVISION,
      reviewStatus:'approved',studentPlayable:false,practiceOnly:false}})
  return {legacy,selected}
}
it('reactivates only the installed revision and commits its audit atomically',async()=>{
  mockMedia()
  const {legacy,selected}=await fixture()
  const before=await Lesson.findById(legacy._id).lean()
  const preview=await class5Release(false,{})
  expect(preview.blockers).toEqual([])
  expect(preview.plan[0].action).toBe('activate')
  expect(class5MediaKeys().length).toBeGreaterThan(16)
  const approval={TALKORA_CLASS5_OWNER_APPROVAL:class5Scope+':'+preview.snapshot}
  const audit=await mongoose.connection.db!.createCollection<{_id:string}>('class5auditfixture')
  try{
    await expect(class5Release(true,approval,async(session)=>{
      await audit.insertOne({_id:'failed'},{session});throw Error('Audit failed')
    })).rejects.toThrow('Audit failed')
    expect((await Lesson.findById(selected._id))?.status).toBe('draft')
    expect(await audit.countDocuments()).toBe(0)
    const done=await class5Release(true,approval,async(session)=>{await audit.insertOne({_id:'approved'},{session})})
    expect(done.plan[0].action).toBe('retain')
    expect((await Lesson.findById(selected._id))?.settings?.studentPlayable).toBe(true)
    expect(await Lesson.findById(legacy._id).lean()).toEqual(before)
    expect(await Lesson.countDocuments()).toBe(2)
    expect(await audit.countDocuments()).toBe(1)
    await expect(class5Release(true,approval)).rejects.toThrow('blocked')
  }finally{await audit.drop()}
},90000)
it('blocks missing media, an uninstalled revision, and competing lessons without writes',async()=>{
  jest.spyOn(S3Service,'headAudio').mockResolvedValue(null)
  const {selected}=await fixture()
  expect((await class5Release(false,{})).blockers).toContain('Class 5 narration is not byte-verified')
  jest.restoreAllMocks();mockMedia()
  await Lesson.updateOne({_id:selected._id},{$set:{'settings.narrationRevision':'wrong'}})
  const bad=await class5Release(false,{})
  expect(bad.blockers).toContain('Exact installed Class 5 lesson revision required')
  await expect(class5Release(true,{TALKORA_CLASS5_OWNER_APPROVAL:class5Scope+':'+bad.snapshot})).rejects.toThrow('blocked')
  expect((await Lesson.findById(selected._id))?.status).toBe('draft')
},90000)
