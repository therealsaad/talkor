// READ ONLY: native driver only; never imports application startup or models.
const { MongoClient, BSON } = require('mongodb');
const fs = require('node:fs');
const path = require('node:path');
require('dotenv').config({path:path.join(__dirname,'../.env'), quiet:true});
const out = path.resolve(__dirname,'../../docs/database-audit');
const canon = v => {
  if(Array.isArray(v)) return v.map(canon);
  if(v && typeof v==='object') return Object.fromEntries(Object.keys(v).sort().map(k=>[k,canon(v[k])]));
  return v;
};
const serial = v => JSON.stringify(canon(JSON.parse(BSON.EJSON.stringify(v,{relaxed:false}))));
const id = v => v == null ? '' : serial(v);
const typ = v => v===null?'null':Array.isArray(v)?'array':v?._bsontype || (v instanceof Date?'date':typeof v);
const refs = {studentId:'students',eligibleStudentIds:'students',teacherId:'teachers',teacherIds:'teachers',previousTeacherId:'teachers',reviewerId:'teachers',schoolId:'schools',classId:'curriculumclasses',classroomId:'curriculumclasses',classroomIds:'curriculumclasses',assignedClassId:'curriculumclasses',levelId:'levels',requiredLevelId:'levels',lessonId:'lessons',activityId:'activities',activityIds:'activities',completedActivityIds:'activities',sourceActivityId:'activities',sourceConversationId:'conversations',achievementId:'achievements',periodId:'academicperiods',academicPeriodId:'academicperiods',teachingSessionId:'teacherteachingsessions',teachingPlanId:'teacherteachingplans',linkedInterventionId:'academicinterventions'};
async function main(){
  const u = new URL(process.env.MONGODB_URI);
  if(u.hostname!=='cluster0.2klzqi0.mongodb.net') throw Error('Unexpected cluster');
  const client = new MongoClient(process.env.MONGODB_URI,{serverSelectionTimeoutMS:15000,appName:'talkora-readonly-consolidation-audit'});
  const report={mode:'READ_ONLY',startedAt:new Date().toISOString(),host:u.hostname,localBackendDatabase:u.pathname.replace(/^\//,'')||'test',databases:{},crossDatabase:{},limitations:['Live reads are not a point-in-time snapshot.','Reference detection uses known field names and ObjectId values; string IDs in static curriculum require separate runtime validation.','Schema report describes observed field types; it does not prove every application invariant.']};
  const all={};
  try{
    await client.connect();
    for(const dbName of ['test','talkora']){
      const db=client.db(dbName), collections=await db.listCollections().toArray(); all[dbName]={};
      report.databases[dbName]={collections:{},brokenReferences:[],duplicateCandidates:[],curriculum:[]};
      for(const c of collections){
        const docs=await db.collection(c.name).find({}).toArray(); all[dbName][c.name]=docs;
        const schema={};
        function walk(v,p=''){if(!v || typeof v!=='object' || v._bsontype || v instanceof Date)return;for(const [k,x]of Object.entries(v)){const q=p?`${p}.${k}`:k;schema[q]??={};const t=typ(x);schema[q][t]=(schema[q][t]||0)+1;if(Array.isArray(x))x.forEach(z=>walk(z,q+'[]'));else walk(x,q);}}
        docs.forEach(d=>walk(d));
        report.databases[dbName].collections[c.name]={count:docs.length,indexes:c.type==='view'?[]:await db.collection(c.name).listIndexes().toArray(),options:c.options,schema};
      }
      const data=all[dbName], r=report.databases[dbName];
      function check(v,docId,col,p=''){
        if(!v || typeof v!=='object' || v._bsontype || v instanceof Date)return;
        for(const[k,x]of Object.entries(v)){
          const q=p?`${p}.${k}`:k;
          if(refs[k])for(const z of Array.isArray(x)?x:[x])if(z?._bsontype==='ObjectId' && !(data[refs[k]]||[]).some(d=>id(d._id)===id(z)))r.brokenReferences.push({collection:col,documentId:docId,path:q,target:refs[k],targetId:String(z)});
          if(Array.isArray(x))x.forEach(z=>check(z,docId,col,q+'[]'));else check(x,docId,col,q);
        }
      }
      for(const[col,docs]of Object.entries(data)){
        docs.forEach(d=>check(d,String(d._id),col));
        const keys=[...(r.collections[col].indexes||[]).filter(i=>i.unique&&i.name!=='_id_').map(i=>Object.keys(i.key)),...({curriculumclasses:[['grade']],levels:[['classId','number'],['classId','curriculumVersion','unitNumber']],lessons:[['levelId','order']],activities:[['lessonId','order']],students:[['schoolId','studentCode']],teachers:[['email']],schools:[['code']],progress:[['studentId','classId']]}[col]||[])];
        for(const fields of keys){const groups=new Map();for(const d of docs){if(fields.some(k=>d[k]==null))continue;const key=serial(fields.map(k=>typeof d[k]==='string'?d[k].trim().toLowerCase():d[k]));groups.set(key,[...(groups.get(key)||[]),String(d._id)]);}for(const ids of groups.values())if(ids.length>1)r.duplicateCandidates.push({collection:col,fields,ids});}
      }
      for(const c of data.curriculumclasses||[]){const levels=(data.levels||[]).filter(l=>id(l.classId)===id(c._id));const lessons=(data.lessons||[]).filter(l=>levels.some(v=>id(v._id)===id(l.levelId)));const acts=(data.activities||[]).filter(a=>lessons.some(l=>id(l._id)===id(a.lessonId)));r.curriculum.push({classId:String(c._id),grade:c.grade,name:c.name,status:c.status,levels:levels.map(l=>({id:String(l._id),number:l.number,unitNumber:l.unitNumber,title:l.title,status:l.status,availability:l.availability,version:l.curriculumVersion,lessonCount:lessons.filter(x=>id(x.levelId)===id(l._id)).length})),lessonCount:lessons.length,activityCount:acts.length,activeActivities:acts.filter(a=>a.status==='active').length});}
    }
    for(const col of new Set([...Object.keys(all.test),...Object.keys(all.talkora)])){
      const a=all.test[col]||[],b=all.talkora[col]||[],bm=new Map(b.map(d=>[id(d._id),d]));
      const same=a.filter(d=>bm.has(id(d._id)));report.crossDatabase[col]={testOnly:a.filter(d=>!bm.has(id(d._id))).length,talkoraOnly:b.filter(d=>!a.some(x=>id(x._id)===id(d._id))).length,sameIdIdentical:same.filter(d=>serial(d)===serial(bm.get(id(d._id)))).length,sameIdConflicts:same.filter(d=>serial(d)!==serial(bm.get(id(d._id)))).map(d=>({id:String(d._id),differingFields:[...new Set([...Object.keys(d),...Object.keys(bm.get(id(d._id)))])].filter(k=>serial(d[k]??null)!==serial(bm.get(id(d._id))[k]??null))}))};
    }
    report.crossNaturalKeyCandidates=[];
    for(const [col,fields] of Object.entries({schools:['code'],teachers:['email'],students:['studentCode'],curriculumclasses:['grade'],achievements:['key']})){
      for(const a of all.test[col]||[])for(const b of all.talkora[col]||[])if(fields.every(k=>a[k]!=null&&b[k]!=null&&String(a[k]).trim().toLowerCase()===String(b[k]).trim().toLowerCase()))report.crossNaturalKeyCandidates.push({collection:col,fields,testId:String(a._id),talkoraId:String(b._id),classification:'candidate only; identity review required'});
    }
    report.finishedAt=new Date().toISOString();fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'audit.json'),JSON.stringify(report,null,2));
    console.log(JSON.stringify({localBackendDatabase:report.localBackendDatabase,databases:Object.fromEntries(Object.entries(report.databases).map(([k,v])=>[k,{counts:Object.fromEntries(Object.entries(v.collections).map(([n,c])=>[n,c.count])),brokenReferences:v.brokenReferences.length,duplicateCandidates:v.duplicateCandidates,curriculum:v.curriculum}])),crossDatabase:report.crossDatabase},null,2));
  }finally{await client.close();}
}
main().catch(e=>{console.error('Audit failed:',e.code||e.name, String(e.message).replace(/mongodb[^\s]+/g,'[redacted]'));process.exitCode=1;});
