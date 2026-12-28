const {test}=require('node:test');const assert=require('node:assert/strict');
const {assertRecoveryTarget}=require('./recovery-target.cjs');
test('recovery commands accept only the dedicated loopback port and recovery replica set',()=>{
 assert.doesNotThrow(()=>assertRecoveryTarget('mongodb://127.0.0.1:27193/?directConnection=true','talkora-recovery-only'));
 for(const uri of ['mongodb+srv://cluster0.2klzqi0.mongodb.net/test','mongodb://localhost:27193/','mongodb://127.0.0.1:27017/','mongodb://127.0.0.1:27193,talkora.example:27017/'])assert.throws(()=>assertRecoveryTarget(uri,'talkora-recovery-only'));
 assert.throws(()=>assertRecoveryTarget('mongodb://127.0.0.1:27193/','atlas-14ib3x-shard-0'));
});
