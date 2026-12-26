const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {Readable}=require('node:stream');
const {randomBytes}=require('node:crypto');
const {encryptArchive,decryptArchive}=require('./recovery-crypto.cjs');
test('backup encryption round-trips binary content and rejects a modified archive or wrong key',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'talkora-crypto-test-'));
 try{const file=path.join(dir,'synthetic.enc'),data=Buffer.concat([Buffer.from('SYNTHETIC ONLY'),randomBytes(200000)]),key=randomBytes(32);
 await encryptArchive(Readable.from([data]),file,key);
 assert.deepEqual(await decryptArchive(file,key),data);
 await assert.rejects(()=>decryptArchive(file,randomBytes(32)));
 const buf=await fs.readFile(file);buf[40]^=1;await fs.writeFile(file,buf);
 await assert.rejects(()=>decryptArchive(file,key));
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
