// Writes ONLY to the explicitly approved temporary loopback recovery replica set.
const fs=require('node:fs'),fsp=require('node:fs/promises'),path=require('node:path');
const {spawn}=require('node:child_process'),{once}=require('node:events');
const {randomBytes,createHash}=require('node:crypto');
const {MongoClient,BSON}=require('mongodb');
const {decryptArchive,dpapi}=require('./recovery-crypto.cjs');
const {assertRecoveryTarget}=require('./recovery-target.cjs');
require('dotenv').config({path:path.join(__dirname,'../.env'),quiet:true});
const publicDir=path.join(__dirname,'../../docs/database-audit');
const status=JSON.parse(fs.readFileSync(path.join(publicDir,'backup-status.json'),'utf8'));
const run=path.resolve(status.restrictedBackupDirectory);
const root=path.resolve('D:/talkor/talkora-production-recovery');
if(!run.startsWith(root+path.sep))throw Error('Backup path outside restricted recovery folder');
const port=27193,setName='talkora-recovery-only',base=`mongodb://127.0.0.1:${port}/?directConnection=true`;
assertRecoveryTarget(base,setName);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const hash=buf=>createHash('sha256').update(buf).digest('hex');
function stable(v){if(Array.isArray(v))return v.map(stable);if(v&&typeof v==='object')return Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])]));return v;}
function normalizedIndex(i){return stable(Object.fromEntries(Object.entries(i).filter(([k])=>!['v','background','ns'].includes(k))));}
async function snapshot(client){
 const data={},metadata={};const session=client.startSession({snapshot:true});
 try{for(const name of ['test','talkora']){
  data[name]={};metadata[name]={};const db=client.db(name),cols=await db.listCollections().toArray();
  for(const c of cols){if(c.type==='view')throw Error('Unexpected view: requires explicit recovery handling');const raw=await db.collection(c.name).find({},{session,raw:true}).toArray();data[name][c.name]=raw;metadata[name][c.name]={options:c.options,indexes:await db.collection(c.name).listIndexes().toArray()};}
 }}finally{await session.endSession();}return{data,metadata};
}
async function main(){
 const startedAt=new Date().toISOString();const dir=path.join(run,'temporary-recovery');
 await fsp.mkdir(dir,{recursive:false});await fsp.mkdir(path.join(dir,'data'));
 const serverRoot=path.join(__dirname,'../../tmp/mongodb-server');
 const serverName=fs.readdirSync(serverRoot).find(n=>n.startsWith('mongodb-win'));
 const server=path.join(serverRoot,serverName,'bin/mongod.exe');
 const keyfile=path.join(dir,'replica-key');await fsp.writeFile(keyfile,randomBytes(512).toString('base64'),{flag:'wx'});
 const child=spawn(server,['--bind_ip','127.0.0.1','--port',String(port),'--dbpath',path.join(dir,'data'),'--replSet',setName,'--keyFile',keyfile,'--auth','--setParameter','ttlMonitorEnabled=false','--logpath',path.join(dir,'mongod.log')],{windowsHide:true,stdio:'ignore'});
 const exited=once(child,'close');let client,source,initial,archive;
 const recoverySecret=randomBytes(32).toString('base64url');
 const localUri=`mongodb://recovery_operator:${encodeURIComponent(recoverySecret)}@127.0.0.1:${port}/?authSource=admin&directConnection=true`;
 assertRecoveryTarget(localUri,setName);
 const config=path.join(dir,'restore-secret.yaml');
 try{
  // Allow a bind conflict to terminate our child before any localhost bootstrap command.
  await sleep(1500);
  for(let i=0;i<45;i++){
   if(child.exitCode!==null)throw Error('Local recovery mongod exited; inspect restricted log');
   try{initial=new MongoClient(base,{serverSelectionTimeoutMS:500});await initial.connect();break;}catch(e){await initial?.close();initial=null;await sleep(500);}
  }
  if(!initial)throw Error('Recovery server unavailable');
  const hello=await initial.db('admin').command({hello:1});
  if(hello.setName&&hello.setName!==setName)throw Error('Unexpected recovery server identity');
  await initial.db('admin').command({replSetInitiate:{_id:setName,members:[{_id:0,host:`127.0.0.1:${port}`} ]}});
  let primary=false;for(let i=0;i<60;i++){const h=await initial.db('admin').command({hello:1});if(h.setName!==setName)throw Error('Unexpected replica set');if(h.isWritablePrimary){primary=true;break;}await sleep(500);}if(!primary)throw Error('Recovery primary not elected');
  await initial.db('admin').command({createUser:'recovery_operator',pwd:recoverySecret,roles:[{role:'root',db:'admin'}]});await initial.close();initial=null;
  client=new MongoClient(localUri,{serverSelectionTimeoutMS:2000});await client.connect();
  const identity=await client.db('admin').command({hello:1});assertRecoveryTarget(localUri,identity.setName);
  if((await client.db('admin').admin().listDatabases()).databases.some(d=>['test','talkora'].includes(d.name)))throw Error('Recovery databases unexpectedly pre-exist');
  const encryptedPath=path.join(run,status.archive);
  if(hash(await fsp.readFile(encryptedPath))!==status.encryptedSha256)throw Error('Encrypted backup checksum mismatch');
  const key=dpapi(await fsp.readFile(path.join(run,'archive-key.dpapi')),'Unprotect');
  try{archive=await decryptArchive(encryptedPath,key);}finally{key.fill(0);}
  if(hash(archive)!==status.decryptedArchiveSha256)throw Error('Decrypted archive checksum mismatch');
  await fsp.writeFile(config,`uri: ${JSON.stringify(localUri)}\n`,{flag:'wx'});
  const toolRoot=path.join(__dirname,'../../tmp/mongodb-tools');const toolName=fs.readdirSync(toolRoot).find(n=>n.startsWith('mongodb-database-tools-windows-'));
  const restore=spawn(path.join(toolRoot,toolName,'bin/mongorestore.exe'),[`--config=${config}`,'--archive','--gzip','--oplogReplay','--stopOnError'],{windowsHide:true,stdio:['pipe','ignore','pipe']});
  const restoreExit=once(restore,'close');const log=fs.createWriteStream(path.join(run,'mongorestore.log'),{flags:'wx'});restore.stderr.pipe(log);restore.stdin.on('error',()=>{});restore.stdin.end(archive);
  const [code]=await restoreExit;if(code!==0)throw Error(`Local mongorestore failed (${code}); inspect restricted log`);
  archive.fill(0);archive=null;
  const restored=await snapshot(client);
  // A new consistent live read can detect post-backup drift; it is never used to overwrite source data.
  const sourceUri=new URL(process.env.MONGODB_URI);if(sourceUri.hostname!==status.sourceHost)throw Error('Source identity mismatch');
  source=new MongoClient(process.env.MONGODB_URI,{serverSelectionTimeoutMS:15000,appName:'talkora-restore-compare-readonly'});await source.connect();
  const live=await snapshot(source);await source.close();source=null;
  const collections=[],hashInventory={};
  for(const name of ['test','talkora']){
   hashInventory[name]={};for(const col of new Set([...Object.keys(restored.data[name]),...Object.keys(live.data[name])])){
    const restoredDocs=restored.data[name][col]||[],liveDocs=live.data[name][col]||[];
    const hashes=docs=>new Map(docs.map(buf=>[String(BSON.deserialize(buf)._id),hash(buf)]));const a=hashes(restoredDocs),b=hashes(liveDocs);
    hashInventory[name][col]=Object.fromEntries(a);
    const differences=[...new Set([...a.keys(),...b.keys()])].filter(k=>a.get(k)!==b.get(k));
    const im=restored.metadata[name][col],jm=live.metadata[name][col];
    const indexEqual=!!im&&!!jm&&JSON.stringify(stable(im.indexes.map(normalizedIndex).sort((x,y)=>x.name.localeCompare(y.name))))===JSON.stringify(stable(jm.indexes.map(normalizedIndex).sort((x,y)=>x.name.localeCompare(y.name))));
    const optionsEqual=!!im&&!!jm&&JSON.stringify(stable(im.options))===JSON.stringify(stable(jm.options));
    collections.push({database:name,collection:col,restoredCount:a.size,liveCount:b.size,documentHashDifferences:differences.length,indexesMatch:indexEqual,optionsMatch:optionsEqual,hasTTLIndex:!!im?.indexes.some(i=>i.expireAfterSeconds!==undefined)});
   }
  }
  // Prove reversible mutation on the recovery copy only, preserving complete BSON before-image.
  const lesson=client.db('test').collection('lessons'),target=new BSON.ObjectId('3a3f93d82c0b4c9a0a8c775d');
  const before=await lesson.findOne({_id:target},{raw:true});if(!before)throw Error('Rollback fixture missing in restored backup');
  const beforeDoc=BSON.deserialize(before,{promoteValues:false});
  const beforeValue=Number(beforeDoc.order.valueOf());
  if(beforeValue!==1)throw Error('Unexpected rollback fixture state');
  const m=await lesson.updateOne({_id:target,order:1},{$set:{order:2}});if(m.modifiedCount!==1)throw Error('Recovery rehearsal mutation failed');
  await lesson.replaceOne({_id:target},beforeDoc);
  const after=await lesson.findOne({_id:target},{raw:true});if(hash(before)!==hash(after))throw Error('Rollback BSON mismatch');
  const final=await snapshot(client);let rollbackDifferences=0;for(const name of ['test','talkora'])for(const[col,docs]of Object.entries(final.data[name])){const expected=hashInventory[name][col]||{};const now=Object.fromEntries(docs.map(buf=>[String(BSON.deserialize(buf)._id),hash(buf)]));for(const k of new Set([...Object.keys(expected),...Object.keys(now)]))if(expected[k]!==now[k])rollbackDifferences++;}if(rollbackDifferences)throw Error('Full recovery-state hash mismatch after rollback');
  await fsp.writeFile(path.join(run,'restored-document-hashes.json'),JSON.stringify(hashInventory,null,2));
  const differences=collections.filter(c=>c.documentHashDifferences||!c.indexesMatch||!c.optionsMatch);
  const report={status:differences.length?'RESTORED_WITH_LIVE_DRIFT_REVIEW_REQUIRED':'RESTORE_AND_ROLLBACK_VERIFIED_LOCAL',startedAt,finishedAt:new Date().toISOString(),sourceHost:status.sourceHost,localRecoveryReplicaSet:setName,localRecoveryVersion:(await client.db('admin').command({buildInfo:1})).version,restoreMethod:'mongorestore --archive --gzip --oplogReplay --stopOnError',encryptedArchiveSha256:status.encryptedSha256,collections,totals:Object.fromEntries(['test','talkora'].map(name=>[name,collections.filter(c=>c.database===name).reduce((s,c)=>s+c.restoredCount,0)])),restoredNamespaceCount:collections.length,fullBsonHashesCompared:true,credentialsComparedAsPartOfFullBson:true,ttlMonitorDisabledOnlyOnRecovery:true,rollback:{target:'recovery test.lessons only',operation:'order 1 -> 2 -> original complete BSON before-image',beforeSha256:hash(before),afterSha256:hash(after),allRestoredDocumentHashesUnchanged:true},sourceWritesPerformed:false,offHostCopy:'PENDING_USER_DESTINATION',sourceSnapshotNote:'Live comparison is after backup completion; any changed records require drift review. No source freeze was performed.',productionReadiness:'NOT_CERTIFIED'};
  await fsp.writeFile(path.join(run,'restore-verification.json'),JSON.stringify(report,null,2));await fsp.writeFile(path.join(publicDir,'restore-verification.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify({status:report.status,totals:report.totals,namespaces:report.restoredNamespaceCount,differences,rollback:report.rollback,sourceWritesPerformed:false},null,2));
 }finally{
  archive?.fill(0);await fsp.unlink(config).catch(()=>{});await initial?.close();await source?.close();
  if(client){try{await client.db('admin').command({shutdown:1,force:true});}catch{}await client.close();}
  if(child.exitCode===null){await Promise.race([exited,sleep(7000)]);if(child.exitCode===null){child.kill();await Promise.race([exited,sleep(3000)]);}}
  if(child.exitCode===null)throw Error('Recovery server shutdown unconfirmed; restricted data retained');
  // Exact, checked local directory only. Never deletes a MongoDB source namespace.
  const checked=path.resolve(dir);if(checked.startsWith(root+path.sep)&&checked.endsWith(path.sep+'temporary-recovery'))await fsp.rm(checked,{recursive:true,force:true});
  const file=path.join(publicDir,'restore-verification.json');if(fs.existsSync(file)){const r=JSON.parse(await fsp.readFile(file,'utf8'));r.recoveryInstanceStopped=true;r.temporaryRecoveryDataRemoved=true;await fsp.writeFile(file,JSON.stringify(r,null,2));await fsp.writeFile(path.join(run,'restore-verification.json'),JSON.stringify(r,null,2));}
 }
}
main().catch(e=>{console.error('Recovery rehearsal stopped:',String(e.message).replace(/mongodb(?:\+srv)?:\/\/[^\s]+/gi,'[redacted]'));process.exitCode=1;});
