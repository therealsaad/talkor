// Native-driver read-only preflight. Prints no credentials or personal records.
const {MongoClient}=require('mongodb');
require('dotenv').config({path:require('node:path').join(__dirname,'../.env'),quiet:true});
async function main(){
 const uri=process.env.MONGODB_URI,u=new URL(uri);
 if(u.hostname!=='cluster0.2klzqi0.mongodb.net')throw Error('Unexpected host');
 const c=new MongoClient(uri,{serverSelectionTimeoutMS:15000,appName:'talkora-recovery-readonly-preflight'});
 try{await c.connect();const admin=c.db('admin');const result={host:u.hostname,utc:new Date().toISOString()};
 for(const[name,command]of Object.entries({hello:{hello:1},buildInfo:{buildInfo:1},fcv:{getParameter:1,featureCompatibilityVersion:1},permissions:{connectionStatus:1,showPrivileges:true}})){
  try{const v=await admin.command(command);result[name]=name==='buildInfo'?{version:v.version}:name==='hello'?{setName:v.setName,hosts:v.hosts,primary:v.primary,maxWireVersion:v.maxWireVersion,logicalSessionTimeoutMinutes:v.logicalSessionTimeoutMinutes}:name==='permissions'?{roles:v.authInfo?.authenticatedUserRoles,privileges:v.authInfo?.authenticatedUserPrivileges}:v;}catch(e){result[name]={errorCode:e.code,codeName:e.codeName};}
 }
 result.writers={};
 try{const rows=await admin.aggregate([{$currentOp:{allUsers:true,idleConnections:false}},{$match:{ns:{$regex:'^(test|talkora)\\.'},op:{$in:['insert','update','remove','command']}}},{$project:{op:1,ns:1,active:1}}]).toArray();result.writers.activeOperations=rows;}catch(e){result.writers.inspectionError=e.codeName||e.name;}
 result.databases={};for(const name of ['test','talkora']){const db=c.db(name),cols=await db.listCollections().toArray();let ttl=[];for(const col of cols){if(col.type==='view')continue;for(const idx of await db.collection(col.name).listIndexes().toArray())if(idx.expireAfterSeconds!==undefined)ttl.push({collection:col.name,index:idx.name,expireAfterSeconds:idx.expireAfterSeconds});}result.databases[name]={collections:cols.length,ttl};}
 result.consistency={};
 try{const row=await c.db('local').collection('oplog.rs').findOne({}, {projection:{ts:1}});result.consistency.oplogReadable=!!row;}catch(e){result.consistency.oplogError=e.codeName||e.name;}
 const session=c.startSession({snapshot:true});try{await c.db('test').collection('schools').find({}, {session,projection:{_id:1}}).toArray();await c.db('talkora').collection('schools').find({}, {session,projection:{_id:1}}).toArray();result.consistency.crossDatabaseSnapshotSupported=true;result.consistency.snapshotTime=session.snapshotTime;}catch(e){result.consistency.snapshotError={code:e.codeName||e.name,message:e.message?.replace(/mongodb[^\s]+/g,'[redacted]').slice(0,200)};}finally{await session.endSession();}
 const fs=require('node:fs');fs.writeFileSync(require('node:path').join(__dirname,'../../docs/database-audit/recovery-preflight.json'),JSON.stringify(result,null,2));
 console.log(JSON.stringify({host:result.host,buildInfo:result.buildInfo,fcv:result.fcv,hello:result.hello,writers:result.writers,databases:result.databases,consistency:result.consistency},null,2));
 }finally{await c.close();}
}
main().catch(e=>{console.error('Read-only preflight failed:',e.codeName||e.code||e.name);process.exitCode=1;});
