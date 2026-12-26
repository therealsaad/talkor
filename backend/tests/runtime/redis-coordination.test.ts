import {after,before,test} from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes,randomUUID,createHash} from 'node:crypto'
import {createClient} from 'redis'
import {acquireRuntime,openRuntime,closeRuntime,runtimeReady,ACQUIRE_RUNTIME_LUA,RELEASE_RUNTIME_LUA,runtimeKey} from '../../src/services/runtime/redis-coordination'
import {issueHandoff,takeHandoff,validateHandoffConfig} from '../../src/services/runtime/ephemeral-handoffs'
import {loadApprovedMedia,saveApprovedMedia} from '../../src/services/runtime/approved-media-cache'
import {mongoPoolOptions} from '../../src/config/mongo-pool'

const url=process.env.TALKORA_TEST_REDIS_URL
if(!url)throw Error('TALKORA_TEST_REDIS_URL must name an isolated test Redis')
const namespace='talkora:test:'+randomUUID()
const client=createClient({url})
before(async()=>{
 process.env.REDIS_URL=url
 process.env.TALKORA_RUNTIME_NAMESPACE=namespace
 process.env.TALKORA_DISTRIBUTED_RUNTIME_ENABLED='true'
 process.env.TALKORA_DISTRIBUTED_HANDOFFS_ENABLED='true'
 process.env.TALKORA_RUNTIME_ENCRYPTION_KEY=randomBytes(32).toString('base64')
 validateHandoffConfig()
 await client.connect();await openRuntime()
})
after(async()=>{
 await closeRuntime()
 for await(const key of client.scanIterator({MATCH:namespace+':*'}))await client.del(key)
 await client.quit()
})
const limit={active:1,queued:0,waitMs:0}
const digest=(v:string)=>createHash('sha256').update(v).digest('hex')

test('two independent Redis connections respect global concurrency and reclaim expiry',async()=>{
 const pool='shared',base=runtimeKey(pool),keys=['active','queue','starts','owner:-','school:-'].map(k=>base+':'+k)
 const lease=await acquireRuntime(pool,limit)
 assert.equal(await client.eval(ACQUIRE_RUNTIME_LUA,{keys,arguments:['other', '1','0','0','1000','0','0','1']}),-1)
 lease()
 // Release is asynchronous and fenced by lease ID; queue may wait briefly.
 const next=await acquireRuntime(pool,{...limit,queued:1,waitMs:300})
 next()
 await client.zAdd(keys[0],[{score:1,value:'crashed-worker'}])
 const reclaimed=await acquireRuntime(pool,{...limit,queued:1,waitMs:300});reclaimed()
})
test('per-student and school admission is shared, not duplicated',async()=>{
 const owner={id:'synthetic',schoolId:'synthetic-school'}
 const first=await acquireRuntime('students',{active:4,queued:0,waitMs:0,owner,perSchool:1})
 await assert.rejects(acquireRuntime('students',{active:4,queued:0,waitMs:0,owner,perSchool:1}))
 await assert.rejects(acquireRuntime('students',{active:4,queued:0,waitMs:0,owner:{...owner,id:'other'},perSchool:1}))
 first()
})
test('global queue is bounded and cancellation releases queued lease',async()=>{
 const first=await acquireRuntime('queue',limit)
 const abort=new AbortController()
 const queued=acquireRuntime('queue',{active:1,queued:1,waitMs:1000},abort.signal)
 const handled=assert.rejects(queued)
 for(let i=0;i<50&&await client.zCard(runtimeKey('queue')+':queue')===0;i++)await new Promise(r=>setTimeout(r,10))
 await assert.rejects(acquireRuntime('queue',{active:1,queued:1,waitMs:1000}))
 abort.abort();await handled
 await new Promise(r=>setTimeout(r,50))
 assert.equal(await client.zCard(runtimeKey('queue')+':queue'),0);first()
})
test('provider RPM stays shared after release',async()=>{
 const first=await acquireRuntime('quota',{...limit,rpm:1});first()
 await assert.rejects(acquireRuntime('quota',{...limit,rpm:1,queued:1,waitMs:100}))
})
test('encrypted handoffs are one-use, scoped and replaced atomically',async()=>{
 const payload={transcript:'synthetic-only'}
 const old=await issueHandoff('test-receipt','scope',payload,5000,8);assert.ok(old)
 const ticket=await issueHandoff('test-receipt','scope',payload,5000,8);assert.ok(ticket)
 assert.equal(await takeHandoff('test-receipt',old,'scope'),null)
 const raw=await client.get(runtimeKey('test-receipt')+':entry:'+ticket)
 assert.ok(raw&&!raw.includes('synthetic-only'))
 assert.equal(await takeHandoff('test-receipt',ticket,'wrong'),null)
 const results=await Promise.all([takeHandoff('test-receipt',ticket,'scope'),takeHandoff('test-receipt',ticket,'scope')])
 assert.equal(results.filter(Boolean).length,1);assert.deepEqual(results.find(Boolean),payload)
})
test('approved media cache verifies the entire review digest',async()=>{
 const rows=[{key:'fixed.wav',sha256:'a'.repeat(64),textHash:'b'.repeat(64),tempo:1}]
 const hash=digest(JSON.stringify(rows))
 await saveApprovedMedia(hash,rows)
 assert.deepEqual(await loadApprovedMedia(hash,1),rows)
 assert.equal(await loadApprovedMedia(hash,2),null)
 const keys=await client.keys(runtimeKey('approved-media')+':*')
 for(const key of keys)await client.set(key,JSON.stringify([{...rows[0],sha256:'c'.repeat(64)}]))
 assert.equal(await loadApprovedMedia(hash,1),null)
})
test('Mongo pool configuration bounded and single-connection compatible',()=>{
 assert.equal(mongoPoolOptions({MONGO_MAX_POOL_SIZE:'1'}).maxConnecting,1)
 assert.throws(()=>mongoPoolOptions({MONGO_MAX_POOL_SIZE:'1',MONGO_MIN_POOL_SIZE:'2'}))
 assert.equal(runtimeReady(),true)
})
