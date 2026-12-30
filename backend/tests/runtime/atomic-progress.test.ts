import {after,before,test} from 'node:test'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import {runProgressTransaction,insideProgressTransaction} from '../../src/services/runtime/atomic-progress'
const uri=process.env.TALKORA_TEST_MONGO_URI
if(!uri)throw Error('TALKORA_TEST_MONGO_URI must identify an isolated replica set')
const Progress=mongoose.model('Phase4SyntheticProgress',new mongoose.Schema({id:{type:String,unique:true},xp:Number}))
const Event=mongoose.model('Phase4SyntheticEvent',new mongoose.Schema({id:{type:String,unique:true}}))
before(async()=>{
 process.env.TALKORA_ATOMIC_PROGRESS_ENABLED='true'
 await mongoose.connect(uri,{dbName:'phase4_synthetic'})
 await Promise.all([Progress.init(),Event.init()])
})
after(async()=>{await mongoose.disconnect()})
test('transaction rolls back both progress and event on failure',async()=>{
 await assert.rejects(runProgressTransaction(async()=>{
  assert.equal(insideProgressTransaction(),true)
  await Progress.create({id:'rollback',xp:1})
  await Event.create({id:'rollback'})
  throw Error('synthetic fault')
 }))
 assert.equal(await Progress.countDocuments({id:'rollback'}),0)
 assert.equal(await Event.countDocuments({id:'rollback'}),0)
})
test('parallel duplicates award one XP change and one event',async()=>{
 await Progress.create({id:'race',xp:0})
 const complete=()=>runProgressTransaction(async()=>{
  if(await Event.exists({id:'race'}))return
  await Event.create({id:'race'})
  await runProgressTransaction(async()=>{await Progress.updateOne({id:'race'},{$inc:{xp:1}})})
 })
 await Promise.all([complete(),complete()])
 assert.equal((await Progress.findOne({id:'race'}))?.xp,1)
 assert.equal(await Event.countDocuments({id:'race'}),1)
})
