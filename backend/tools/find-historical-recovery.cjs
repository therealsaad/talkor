// READ ONLY local inventory and S3 List/Get metadata. Never uploads or restores.
const fs=require('node:fs'),path=require('node:path');
const dotenv=require('dotenv');
const {S3Client,ListBucketsCommand,ListObjectsV2Command,ListObjectVersionsCommand,GetBucketVersioningCommand}=require('@aws-sdk/client-s3');
const out=path.join(__dirname,'../../docs/database-audit');
const roots=['D:/talkor','D:/allabouttalkora','D:/live_talkora','D:/azuretalkoraold','D:/fluento project','D:/fluento project old','D:/cloned','D:/talkora-safe-update','D:/zips of project','C:/Users/devsa/Desktop','C:/Users/devsa/Documents','C:/Users/devsa/Downloads','C:/Users/devsa/OneDrive','C:/data','D:/data'];
const skip=new Set(['node_modules','.git','.venv','venv','.next','.pnpm-store','__pycache__','tmp','temporary-recovery','talkora-production-recovery']);
const report={mode:'READ_ONLY_DISCOVERY',startedAt:new Date().toISOString(),roots:[],candidateFiles:[],zipFiles:[],mongoConfigurations:[],awsConfigurations:[],s3:[],limitations:[]};
const envs=[];let files=0,dirs=0;
function visit(dir,depth=0){if(depth>18)return;let entries;try{entries=fs.readdirSync(dir,{withFileTypes:true});dirs++;}catch(e){report.limitations.push({path:dir,error:e.code});return;}
 for(const item of entries){if(item.isSymbolicLink())continue;const file=path.join(dir,item.name);if(item.isDirectory()){if(!skip.has(item.name))visit(file,depth+1);continue;}if(!item.isFile())continue;files++;
  if(/\.(bson(?:\.gz)?|archive(?:\.gz)?|mongodump|bak)$/i.test(item.name)||/(mongo.*(?:dump|backup)|(?:dump|backup).*mongo)/i.test(item.name)||/(students|levels|progress|curriculum).*(export|backup|snapshot).*\.(json|gz)$/i.test(item.name))report.candidateFiles.push({file,bytes:fs.statSync(file).size});
  if(/\.(zip|7z|rar|tar|tgz|gz)$/i.test(item.name)&&!/(\.bson\.gz|\.archive\.gz|node_modules)/i.test(item.name))report.zipFiles.push({file,bytes:fs.statSync(file).size});
  if(/^\.env(?:\.[\w.-]+)?(?:\.bak)?$/.test(item.name)&&fs.statSync(file).size<200000){let env;try{env=dotenv.parse(fs.readFileSync(file));}catch{continue;}envs.push({file,env});for(const[k,value]of Object.entries(env))if(/MONGO.*(?:URI|URL)|DATABASE_URL/.test(k)&&/^mongodb/.test(value)){try{const u=new URL(value);report.mongoConfigurations.push({file,variable:k,host:u.hostname,database:u.pathname.replace(/^\//,'')||'test',hasCredentials:!!u.username});}catch{report.mongoConfigurations.push({file,variable:k,unparseable:true});}}if(env.AWS_ACCESS_KEY_ID||env.AWS_S3_BUCKET)report.awsConfigurations.push({file,bucket:env.AWS_S3_BUCKET||null,region:env.AWS_REGION||null,hasExplicitCredentials:!!(env.AWS_ACCESS_KEY_ID&&env.AWS_SECRET_ACCESS_KEY)});}
 }
}
const isCandidate=k=>/(^|\/)(?:[^/]*(?:mongo|mongodump|database[-_]?backup|db[-_]?backup|backup|dump)[^/]*)(\/|$)|\.(?:bson(?:\.gz)?|archive(?:\.gz)?|sql|bak)$/i.test(k);
async function main(){
 for(const root of roots){if(!fs.existsSync(root)){report.roots.push({root,status:'absent'});continue;}report.roots.push({root,status:'scanned'});visit(root);}
 report.scanned={directories:dirs,files};
 const unique=new Set();for(const {file,env}of envs){if(!env.AWS_ACCESS_KEY_ID||!env.AWS_SECRET_ACCESS_KEY)continue;const sig=env.AWS_ACCESS_KEY_ID+'|'+(env.AWS_S3_BUCKET||'');if(unique.has(sig))continue;unique.add(sig);
  const s3=new S3Client({region:env.AWS_REGION||'ap-south-1',credentials:{accessKeyId:env.AWS_ACCESS_KEY_ID,secretAccessKey:env.AWS_SECRET_ACCESS_KEY,...(env.AWS_SESSION_TOKEN?{sessionToken:env.AWS_SESSION_TOKEN}:{})},maxAttempts:2});
  const result={configurationFile:file,buckets:[],errors:[]};let buckets=[];
  try{const res=await s3.send(new ListBucketsCommand({}));buckets=(res.Buckets||[]).map(b=>b.Name);result.bucketListing='COMPLETE';}catch(e){result.bucketListing=e.name;if(env.AWS_S3_BUCKET)buckets=[env.AWS_S3_BUCKET];}
  for(const bucket of new Set(buckets)){
   const b={bucket,objectsScanned:0,candidateObjects:[],versionsScanned:0,candidateVersions:[],listingComplete:false};
   try{let token;do{const r=await s3.send(new ListObjectsV2Command({Bucket:bucket,ContinuationToken:token,MaxKeys:1000}));for(const o of r.Contents||[]){b.objectsScanned++;if(isCandidate(o.Key))b.candidateObjects.push({key:o.Key,bytes:o.Size,lastModified:o.LastModified,etag:o.ETag});}token=r.IsTruncated?r.NextContinuationToken:undefined;}while(token);b.listingComplete=true;}catch(e){b.listError=e.name;}
   try{const v=await s3.send(new GetBucketVersioningCommand({Bucket:bucket}));b.versioning=v.Status||'NOT_ENABLED';if(v.Status){let keyMarker,versionMarker;do{const r=await s3.send(new ListObjectVersionsCommand({Bucket:bucket,KeyMarker:keyMarker,VersionIdMarker:versionMarker,MaxKeys:1000}));for(const o of r.Versions||[]){b.versionsScanned++;if(isCandidate(o.Key))b.candidateVersions.push({key:o.Key,versionId:o.VersionId,bytes:o.Size,lastModified:o.LastModified,isLatest:o.IsLatest});}keyMarker=r.IsTruncated?r.NextKeyMarker:undefined;versionMarker=r.NextVersionIdMarker;}while(keyMarker);b.versionsListingComplete=true;}}catch(e){b.versioningError=e.name;}
   result.buckets.push(b);
  }s3.destroy();report.s3.push(result);
 }
 report.finishedAt=new Date().toISOString();fs.writeFileSync(path.join(out,'historical-recovery-discovery.json'),JSON.stringify(report,null,2));
 console.log(JSON.stringify({scanned:report.scanned,candidateFiles:report.candidateFiles,mongoConfigurations:report.mongoConfigurations,awsConfigurationCount:report.awsConfigurations.length,s3:report.s3,zipCount:report.zipFiles.length,limitations:report.limitations},null,2));
}
main().catch(e=>{console.error('Read-only discovery stopped:',e.name,e.code||'');process.exitCode=1;});
