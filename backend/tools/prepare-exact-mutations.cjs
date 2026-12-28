// READ ONLY: source snapshots are inspected in memory. Emits proposed operations only.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {MongoClient,BSON}=require('mongodb');
require('dotenv').config({path:path.join(__dirname,'../.env'),quiet:true});
const out=path.join(__dirname,'../../docs/database-audit');
const id=v=>String(v??'');
const hash=d=>createHash('sha256').update(BSON.serialize(d)).digest('hex');
const same=(a,b)=>BSON.EJSON.stringify(a,{relaxed:false})===BSON.EJSON.stringify(b,{relaxed:false});
async function main(){
 const u=new URL(process.env.MONGODB_URI);if(u.hostname!=='cluster0.2klzqi0.mongodb.net')throw Error('Wrong source');
 const client=new MongoClient(process.env.MONGODB_URI,{serverSelectionTimeoutMS:15000,appName:'talkora-readonly-mutation-preparation'}),data={},report={mode:'PROPOSALS_ONLY_NO_SOURCE_WRITES',utc:new Date().toISOString(),sourceHost:u.hostname,canonical:'test',operations:[],blockers:[],review:[],limits:['Preparation snapshot is not an execution precondition; recheck hashes under the migration write freeze.','No account identity is inferred from names, school code or email alone.']};
 try{await client.connect();const catalogs={};for(const name of ['test','talkora'])catalogs[name]=await client.db(name).listCollections().toArray();
 const session=client.startSession({snapshot:true});try{for(const name of ['test','talkora']){data[name]={};for(const col of catalogs[name])data[name][col.name]=await client.db(name).collection(col.name).find({},{session,promoteValues:false}).toArray();}report.snapshotTime=session.snapshotTime;}finally{await session.endSession();}
 // Re-read normally promoted data from BSON in memory; preserve BSON precondition hashes.
 const sourceHashes={};for(const name of ['test','talkora']){sourceHashes[name]={};for(const[col,docs]of Object.entries(data[name])){sourceHashes[name][col]=Object.fromEntries(docs.map(d=>[id(d._id),hash(d)]));data[name][col]=docs.map(d=>BSON.deserialize(BSON.serialize(d)));}}
 const a=data.test,b=data.talkora;
 const dupIds=['6ad9e214f25f66081f232075','3a3f93d82c0b4c9a0a8c775d'];
 const duplicates=(a.lessons||[]).filter(d=>dupIds.includes(id(d._id)));
 for(const l of duplicates){const acts=(a.activities||[]).filter(d=>id(d.lessonId)===id(l._id));const progress=(a.progresses||[]).filter(d=>JSON.stringify(d).includes(id(l._id)));const attempts=(a.activityattempts||[]).filter(d=>id(d.lessonId)===id(l._id));report.review.push({kind:'duplicateLesson',id:id(l._id),levelId:id(l.levelId),title:l.title,order:l.order,status:l.status,activityCount:acts.length,progressDocumentCount:progress.length,attemptCount:attempts.length,preconditionSha256:sourceHashes.test.lessons[id(l._id)]});}
 if(duplicates.length===2&&id(duplicates[0].levelId)===id(duplicates[1].levelId)&&duplicates[0].order===duplicates[1].order){
 const keep=duplicates.find(d=>id(d._id)===dupIds[0]),move=duplicates.find(d=>id(d._id)===dupIds[1]);const siblings=(a.lessons||[]).filter(d=>id(d.levelId)===id(move.levelId));const used=new Set(siblings.map(d=>d.order));let order=move.order+1;while(used.has(order))order++;
 report.operations.push({operationId:'integrity-duplicate-lesson-position-001',status:'REQUIRES_APPROVAL_AND_RUNTIME_REVIEW',database:'test',collection:'lessons',operation:'updateOne',filter:{_id:{$oid:id(move._id)},levelId:{$oid:id(move.levelId)},order:move.order},preconditionSha256:sourceHashes.test.lessons[id(move._id)],update:{$set:{order}},rollback:{$set:{order:move.order}},preservesIdsAndContent:true,reason:`Retain both lesson IDs; keep ${id(keep._id)} at its existing position and assign the other next unoccupied order. Must verify lesson sequencing and prerequisite behavior.`});
 }
 const missing=new Map();for(const l of a.lessons||[])if(!(a.levels||[]).some(v=>id(v._id)===id(l.levelId))){const key=id(l.levelId);missing.set(key,{missingLevelId:key,childLessonIds:[...(missing.get(key)?.childLessonIds||[]),id(l._id)],inOtherDatabase:(b.levels||[]).some(v=>id(v._id)===key)});}
 for(const m of missing.values())report.blockers.push({kind:'missingLevel',...m,action:'Restore exact original BSON parent from an authoritative historical backup; do not invent or remap by position.'});
 const unlocks=(a.achievementunlocks||[]).filter(d=>!(a.students||[]).some(s=>id(s._id)===id(d.studentId)));
 for(const missingId of new Set(unlocks.map(d=>id(d.studentId))))report.blockers.push({kind:'missingStudent',studentId:missingId,achievementUnlockIds:unlocks.filter(d=>id(d.studentId)===missingId).map(d=>id(d._id)),inOtherDatabase:(b.students||[]).some(d=>id(d._id)===missingId),action:'Recover original account/credentials from authoritative historical backup; do not create a replacement account.'});
 for(const col of ['schools','teachers']){
 const key=col==='schools'?'code':'email';for(const x of a[col]||[])for(const y of b[col]||[])if(x[key]&&y[key]&&String(x[key]).trim().toLowerCase()===String(y[key]).trim().toLowerCase()){
 const credentialFields=['passwordHash','pinLookup','authVersion','activationTokenHash'];
 report.blockers.push({kind:'accountIdentityConflict',collection:col,testId:id(x._id),talkoraId:id(y._id),matchingField:key,credentialComparisons:Object.fromEntries(credentialFields.filter(k=>x[k]!==undefined||y[k]!==undefined).map(k=>[k,{presentInTest:x[k]!==undefined,presentInTalkora:y[k]!==undefined,equal:same(x[k],y[k])}])),sameNonCredentialFields:Object.fromEntries(['name','status','schoolId'].filter(k=>x[k]!==undefined||y[k]!==undefined).map(k=>[k,same(x[k],y[k])])),action:'Preserve both source IDs and all credentials. A matching identifier alone does not authorize merging or renaming. Auth-compatible identity/alias decision is required.'});
 }}
 const classes=(b.curriculumclasses||[]).map(c=>({sourceId:id(c._id),targetId:id((a.curriculumclasses||[]).find(t=>t.grade===c.grade)?._id),grade:c.grade}));
 report.classMappingCandidates=classes;
 for(const col of ['achievements','levels','lessons','activities'])report.review.push({kind:'sourceCurriculumInventory',collection:col,sourceCount:(b[col]||[]).length,targetCount:(a[col]||[]).length,sourceIds:(b[col]||[]).map(d=>id(d._id)),disposition:'Retain original IDs and BSON; any parent remap, semantic key/version/order change must be enumerated before execution.'});
 for(const source of b.achievements||[]){const target=(a.achievements||[]).find(x=>x.key===source.key);if(target)report.review.push({kind:'achievementKeyCollision',sourceId:id(source._id),targetId:id(target._id),sameContentExcludingIds:same(Object.fromEntries(Object.entries(source).filter(([k])=>!['_id','createdAt','updatedAt','__v'].includes(k))),Object.fromEntries(Object.entries(target).filter(([k])=>!['_id','createdAt','updatedAt','__v'].includes(k)))),action:'Retain both IDs; review stable legacy-key namespacing and unlock logic before proposing exact changes.'});}
 report.indexReview={keepCanonicalIndexes:true,copyLegacyIndexes:false,sourceOnlyStudentIndexes:['schoolId_1_rollNumber_1','schoolId_1_studentCode_1'],pending:'Evaluate compound sparse/partial uniqueness against transformed records, including missing fields and collation, before execution.'};
 report.counts=Object.fromEntries(Object.entries(data).map(([name,cols])=>[name,Object.fromEntries(Object.entries(cols).map(([col,docs])=>[col,docs.length]))]));
 report.sourceDispositionSummary={talkoraDocuments:Object.values(b).reduce((s,docs)=>s+docs.length,0),executableMutations:0,exactConditionalProposals:report.operations.length,blocked:'Account identity, parent recovery, legacy curriculum semantic collisions and restore gates'};
 fs.writeFileSync(path.join(out,'mutation-preparation.json'),JSON.stringify(report,null,2));
 console.log(JSON.stringify({snapshotTime:report.snapshotTime,conditionalProposals:report.operations,blockerSummary:report.blockers.map(x=>({kind:x.kind,id:x.missingLevelId||x.studentId||x.talkoraId,collection:x.collection})),duplicateLessonReview:report.review.filter(x=>x.kind==='duplicateLesson'),accountConflicts:report.blockers.filter(x=>x.kind==='accountIdentityConflict'),sourceDispositionSummary:report.sourceDispositionSummary},null,2));
 }finally{await client.close();}
}
main().catch(e=>{console.error('Read-only mutation preparation stopped:',e.codeName||e.code||e.name);process.exitCode=1;});
