const fs=require('node:fs'),fsp=require('node:fs/promises');
const {pipeline}=require('node:stream/promises');
const {randomBytes,createCipheriv,createDecipheriv}=require('node:crypto');
const {spawnSync}=require('node:child_process');
const MAGIC=Buffer.from('TALKORA-BACKUP-1\n');
async function encryptArchive(input,file,key){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
 await fsp.writeFile(file,Buffer.concat([MAGIC,iv]),{flag:'wx'});
 await pipeline(input,cipher,fs.createWriteStream(file,{flags:'a'}));
 await fsp.appendFile(file,cipher.getAuthTag());
}
async function decryptArchive(file,key){
 const data=await fsp.readFile(file);
 if(data.length<MAGIC.length+28||!data.subarray(0,MAGIC.length).equals(MAGIC))throw Error('Invalid encrypted backup header');
 const decipher=createDecipheriv('aes-256-gcm',key,data.subarray(MAGIC.length,MAGIC.length+12));
 decipher.setAuthTag(data.subarray(-16));
 return Buffer.concat([decipher.update(data.subarray(MAGIC.length+12,-16)),decipher.final()]);
}
function dpapi(value,operation){
 if(!['Protect','Unprotect'].includes(operation))throw Error('Unsupported DPAPI operation');
 const script=`Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String([Console]::In.ReadToEnd()); $r=[System.Security.Cryptography.ProtectedData]::${operation}($b,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($r))`;
 const r=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{input:value.toString('base64'),encoding:'utf8',windowsHide:true});
 if(r.status!==0||!r.stdout)throw Error('Windows DPAPI key protection failed');
 return Buffer.from(r.stdout.trim(),'base64');
}
module.exports={encryptArchive,decryptArchive,dpapi};
