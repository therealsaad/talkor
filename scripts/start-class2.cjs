// Windows Class 2 visual review only
const {spawn,execFileSync}=require('node:child_process')
const path=require('node:path'),fs=require('node:fs')
const root=path.resolve(__dirname,'..')
// Set C2_MONGO_DBPATH to an existing review database directory in backend/.env.
// If necessary, set C2_MONGOD to the absolute path of the installed MongoDB binary.
const uri='mongodb://127.0.0.1:27018/talkora_c2_visual_review'
const log=path.join(root,'artifacts/class2-local-runtime')
const wait=()=>new Promise(r=>setTimeout(r,1000))
function owner(port,expected){
 const cmd='$ErrorActionPreference="Stop";foreach($p in (Get-NetTCPConnection -State Listen | Where-Object LocalPort -eq '+port+')){$id=$p.OwningProcess;$s="";for($i=0;$i -lt 3;$i++){$a=Get-CimInstance Win32_Process -Filter "ProcessId=$id";$s+=" "+$a.CommandLine;if($a.Name -ne "node.exe"){break};$id=$a.ParentProcessId};Write-Output ("listener"+$s)}'
 const lines=execFileSync('powershell.exe',['-NoProfile','-Command',cmd],{encoding:'utf8'}).trim()
 if(!lines)return false
 if(lines.split(/\r?\n/).some(l=>port===27018
   ? !/mongod[^\\]*\.exe/i.test(l) || (l.match(/--dbpath[= ]+(?:"([^"]+)"|(\S+))/i)?.slice(1).find(Boolean)||'').toLowerCase()!==expected.toLowerCase()
   : !l.includes(expected)))throw Error('Unknown owner on port '+port)
 return true
}
async function start(port,expected,cwd,exe,args,probe){
 let child
 if(!owner(port,expected)){
 const fd=fs.openSync(path.join(log,port+'.log'),'a')
 const p=child=spawn(exe,args,{cwd,windowsHide:true,detached:true,stdio:['ignore',fd,fd]})
 p.unref()
 fs.closeSync(fd)
 }
 for(let i=0;i<75;i++){
 if(child && child.exitCode!==null)throw Error('Service exited on '+port+' inspect '+log)
 let ready=false
 try{ready=await probe()}catch{}
 if(ready){
  if(!owner(port,expected))throw Error('Service stopped on '+port)
  console.log('Ready',port)
  return
 }
 await wait()
 }
 throw Error('Timeout on '+port+' inspect '+log)
}
async function run(){
 if(process.platform!=='win32')throw Error('Windows only')
 fs.mkdirSync(log,{recursive:true})
 const config=require('../backend/node_modules/dotenv').parse(fs.readFileSync(root+'/backend/.env'))
 const db=config.C2_MONGO_DBPATH
 if(!db||!path.isAbsolute(db)||!fs.existsSync(path.join(db,'WiredTiger')))throw Error('Set C2_MONGO_DBPATH in backend/.env to existing review storage')
 if(config.MONGODB_URI!==uri||!config.JWT_SECRET||!config.C2_REVIEW_STUDENT_ID||!config.C2_REVIEW_SCHOOL_ID)throw Error('Check local backend/.env database, JWT and review IDs')
 Object.assign(process.env,{NODE_ENV:'development',MONGODB_URI:uri,C2_REVIEW_STUDENT_ID:config.C2_REVIEW_STUDENT_ID,C2_REVIEW_SCHOOL_ID:config.C2_REVIEW_SCHOOL_ID,TALKORA_SPOKEN_V2_STAFF_VOICE_ENABLED:config.TALKORA_SPOKEN_V2_STAFF_VOICE_ENABLED||'false',PORT:'5000',CLIENT_URL:'http://localhost:3001',NEXT_PUBLIC_API_URL:'http://localhost:5000/api'})
 const m=require('../backend/node_modules/mongoose')
 await start(27018,db,root,config.C2_MONGOD||process.env.USERPROFILE+'\\.cache\\mongodb-binaries\\mongod-x64-win32-7.0.14.exe',['--bind_ip','127.0.0.1','--port','27018','--dbpath',db],async()=>{
 await m.connect(uri,{serverSelectionTimeoutMS:1200})
 try{return (await m.connection.db.admin().ping()).ok}finally{await m.disconnect()}
 })
 const api=root+'\\backend',web=root+'\\client'
 await start(5000,api+'\\',api,process.execPath,[api+'\\node_modules\\tsx\\dist\\cli.mjs','src/server.ts'],async()=>(await (await fetch('http://127.0.0.1:5000/health/ready',{signal:AbortSignal.timeout(3000)})).json()).ready)
 await start(3001,web+'\\',web,process.execPath,[web+'\\node_modules\\next\\dist\\bin\\next','dev','-H','127.0.0.1','-p','3001'],async()=>(await fetch('http://127.0.0.1:3001/login/student',{signal:AbortSignal.timeout(20000)})).ok)
}
// The Windows pipe is released automatically if startup is interrupted.
const lock=require('node:net').createServer(socket=>socket.destroy())
lock.on('error',e=>{
 console.error(e.code==='EADDRINUSE'?'Class 2 startup already running':e.message)
 process.exitCode=1
})
lock.listen('\\\\.\\pipe\\talkora-c2-optimized-start',()=>{
 run().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>lock.close())
})
