// Source operation is mongodump only. No source writes or recovery DB creation.
const fs=require('node:fs'),fsp=require('node:fs/promises'),path=require('node:path');
const {spawn,spawnSync}=require('node:child_process');
const {randomBytes,createHash}=require('node:crypto');
const {once}=require('node:events');
const {encryptArchive,decryptArchive,dpapi}=require('./recovery-crypto.cjs');
require('dotenv').config({path:path.join(__dirname,'../.env'),quiet:true});
const root='D:/talkor/talkora-production-recovery';
async function main(){
 const uri=process.env.MONGODB_URI,u=new URL(uri);
 if(u.hostname!=='cluster0.2klzqi0.mongodb.net'||!['','/','/test'].includes(u.pathname))throw Error('Unexpected source target');
 u.pathname='/';
 const toolsRoot=path.join(__dirname,'../../tmp/mongodb-tools');
 const toolDir=fs.readdirSync(toolsRoot).find(n=>n.startsWith('mongodb-database-tools-windows-'));
 const executable=path.join(toolsRoot,toolDir,'bin/mongodump.exe');
 const run=path.join(root,new Date().toISOString().replace(/[:.]/g,'-'));
 await fsp.mkdir(run,{recursive:false});
 const key=randomBytes(32),keyFile=path.join(run,'archive-key.dpapi');
 await fsp.writeFile(keyFile,dpapi(key,'Protect'),{flag:'wx'});
 if(!dpapi(await fsp.readFile(keyFile),'Unprotect').equals(key))throw Error('Key recovery failed');
 const config=path.join(run,'source-secret.yaml');
 const archive=path.join(run,'cluster.archive.gz.aes256gcm');
 const startedAt=new Date().toISOString();
 try{
  await fsp.writeFile(config,`uri: ${JSON.stringify(u.toString())}\n`,{flag:'wx'});
  const child=spawn(executable,[`--config=${config}`,'--archive','--gzip','--oplog'],{windowsHide:true,stdio:['ignore','pipe','pipe']});
  const exit=once(child,'close');
  const log=fs.createWriteStream(path.join(run,'mongodump.log'),{flags:'wx'});child.stderr.pipe(log);
  await encryptArchive(child.stdout,archive,key);
  const [code]=await exit;if(code!==0)throw Error(`mongodump failed (exit ${code}); encrypted artifact is incomplete and not a verified backup; inspect restricted log`);
  const recovered=await decryptArchive(archive,dpapi(await fsp.readFile(keyFile),'Unprotect'));
  if(recovered[0]!==0x1f||recovered[1]!==0x8b)throw Error('Archive is not gzip');
  const manifest={status:'ENCRYPTED_BACKUP_CREATED_RESTORE_PENDING',sourceHost:u.hostname,databases:['test','talkora'],scope:'Full authorized replica-set dump including oplog and metadata',startedAt,finishedAt:new Date().toISOString(),backupMethod:'mongodump --archive --gzip --oplog',toolVersion:spawnSync(executable,['--version'],{encoding:'utf8',windowsHide:true}).stdout.split('\n')[0].trim(),archive:path.basename(archive),encryptedSha256:createHash('sha256').update(await fsp.readFile(archive)).digest('hex'),decryptedArchiveSha256:createHash('sha256').update(recovered).digest('hex'),encryptedBytes:(await fsp.stat(archive)).size,keyRecovery:'DPAPI CurrentUser protect/unprotect verified',encryption:'AES-256-GCM; authenticated decryption verified',offHostCopy:'PENDING_USER_DESTINATION',restoreVerification:'PENDING',sourceWritesPerformed:false};
  recovered.fill(0);await fsp.writeFile(path.join(run,'manifest.json'),JSON.stringify(manifest,null,2));
  await fsp.writeFile(path.join(__dirname,'../../docs/database-audit/backup-status.json'),JSON.stringify({...manifest,restrictedBackupDirectory:run},null,2));
  console.log(JSON.stringify({status:manifest.status,restrictedBackupDirectory:run,encryptedBytes:manifest.encryptedBytes,encryptedSha256:manifest.encryptedSha256,sourceWritesPerformed:false},null,2));
 }finally{key.fill(0);await fsp.unlink(config).catch(()=>{});}
}
main().catch(e=>{console.error('Backup stopped:',String(e.message).replace(/mongodb(?:\+srv)?:\/\/[^\s]+/gi,'[redacted]'));process.exitCode=1;});
