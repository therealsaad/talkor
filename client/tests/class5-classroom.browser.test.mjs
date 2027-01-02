/** Render the actual production Next classroom using isolated, intercepted HTTP.
 * No school database, live learner, or provider is accessed. Silent test WAVs
 * exercise real media playback; these are NOT speech/provider certification.
 */
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { readFile, mkdir } from 'node:fs/promises'
import puppeteer from 'puppeteer-core'

const require = createRequire(import.meta.url)
const base = 'http://127.0.0.1:3125'
const data = JSON.parse(await readFile(new URL('../../backend/src/curriculum/spoken-v2/describing-people.json', import.meta.url),'utf8'))
const practice = JSON.parse(await readFile(new URL('../../backend/src/curriculum/spoken-v2/describing-people-practice-steps.json', import.meta.url),'utf8'))
const school = { id: '111111111111111111111111', name: 'Synthetic Class 5 school', code: 'CLASS5QA' }
const student = { id:'333333333333333333333333',fullName:'Synthetic Learner',grade:5,avatarType:'GIRL' }
const teacher = { id:'222222222222222222222222',name:'Synthetic Teacher',email:'teacher@example.test' }
const budget = {silenceAfterSpeechMs:1800,noSpeechTimeoutMs:9000,maxDurationMs:12000}
const wav = Buffer.alloc(44+16000)
wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(16000,24);wav.writeUInt32LE(32000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(16000,40)
const audio={audioBase64:wav.toString('base64'),contentType:'audio/wav',provider:'isolated-fixture'}
let browser, server
before(async()=>{
  server=spawn(process.execPath,[require.resolve('next/dist/bin/next'),'start','--hostname','127.0.0.1','-p','3125'],{stdio:'pipe'})
  let log=''
  server.stdout.on('data',c=>log+=c);server.stderr.on('data',c=>log+=c)
  for(let i=0;i<100;i++){
    if(server.exitCode!==null)throw Error('Next exited: '+log)
    if(await fetch(base).then(r=>r.ok).catch(()=>false))break
    if(i===99)throw Error('Next did not start: '+log)
    await new Promise(r=>setTimeout(r,150))
  }
  browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--no-proxy-server','--autoplay-policy=no-user-gesture-required']})
})
after(async()=>{await browser?.close();server?.kill('SIGTERM')})

async function fixture(role, assignedGrade=5){
  const context=await browser.createBrowserContext()
  const page=await context.newPage()
  const errors=[], acknowledgements=[], calls=[]
  let signedIn=false,cursor=0,stage=0,finalAt=0
  const token='fixture.'+Buffer.from(JSON.stringify({role,exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')+'.fixture'
  const saved=()=>({levelId:data.levelId,cursor,total:16,complete:false,replayMode:false,replayCount:0,sessionId:data.sessions[cursor].id})
  page.on('pageerror',e=>errors.push(e.message))
  await page.setViewport({width:1366,height:768})
  await page.evaluateOnNewDocument(()=>{
    const query=navigator.permissions.query.bind(navigator.permissions)
    navigator.permissions.query=descriptor=>descriptor.name==='microphone'?Promise.resolve({state:'prompt'}):query(descriptor)
    navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('Synthetic mic denied','NotAllowedError')}
  })
  await page.setRequestInterception(true)
  page.on('request',async request=>{
    try{
      const url=new URL(request.url())
      const p=url.pathname.replace(/^\/qa-api(?=\/)/,'/api')
      if(!p.startsWith('/api/')){
        if(url.origin===base||['blob:','data:'].includes(url.protocol))return await request.continue()
        return await request.abort()
      }
      const headers={'Access-Control-Allow-Origin':base,'Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Allow-Methods':'GET,POST,OPTIONS'}
      if(request.method()==='OPTIONS')return await request.respond({status:204,headers})
      calls.push(p)
      const json=(payload,status=200)=>request.respond({status,headers,contentType:'application/json',body:JSON.stringify(status<400?{success:true,data:payload}:{success:false,error:{code:'CLASS5_FIXTURE',message:payload}})})
      if(p==='/api/auth/student/pin-login'||p==='/api/auth/teacher/login'){signedIn=true;return await json({token,student,teacher,school})}
      if(p==='/api/auth/me')return await json(signedIn?{role,student,teacher,school}:'Sign in required',signedIn?200:401)
      if(p==='/api/teacher/classroom-studio/classrooms')return await json([{classId:'class-'+assignedGrade,grade:assignedGrade,className:'Class '+assignedGrade,division:'A',sectionOptions:[]}])
      if(p==='/api/teacher/teaching-planner/calendar')return await json({range:{from:'2027-01-01',to:'2027-01-15',periodId:null},classrooms:[],plans:[],events:[],milestones:[],periods:[]})
      if(p==='/api/teacher/resource-library')return await json({items:[],total:0,page:1,limit:4})
      if(p==='/api/teacher/classroom-studio/sessions')return await json([])
      if(p==='/api/students')return await json({students:[],total:0,page:1,limit:100})
      if(p==='/api/schools/overview')return await json({newlyAddedStudentCount:0})
      if(p==='/api/analytics/overview')return await json({classBreakdown:[],measuredLearningTime:{seconds:0}})
      if(p==='/api/students/me/progress')return await json({xp:0,stars:0,streak:0})
      if(p==='/api/students/me/learning-time')return await json({receipt:'fixture',credited:false})
      if(p==='/api/students/me/next-lesson')return await json({grade:5,lessonId:null,activityId:null,complete:false})
      if(p.includes('/describing-people')){
        if(!signedIn) return await json('Unauthorized',401)
        if(p.endsWith('/start')||p.endsWith('/describing-people'))return await json(saved())
        if(p.endsWith('/prompt')){
          stage=0
          const req=JSON.parse(request.postData())
          assert.equal(req.sessionId,data.sessions[cursor].id)
          return await json({...audio,text:practice[String(cursor+1)][0].prompt[req.locale],stage:0,ticket:'fixture-initial-'+cursor,listenAfter:true,listeningBudget:budget})
        }
        if(p.endsWith('/accessible-turn')){
          const req=JSON.parse(request.postData())
          assert.equal(req.sessionId,data.sessions[cursor].id)
          assert.equal(req.ticket,'fixture-initial-'+cursor)
          if(stage>0)assert.equal(req.teacherContext,'fixture-stage-'+stage)
          if(stage<2){
            stage++
            return await json({...audio,message:stage===1?practice[String(cursor+1)][1].prompt.en:data.sessions[cursor].teacherPrompt.en,
              stage,transcript:req.transcript,heard:true,retry:true,advance:false,verdict:'practice-complete',teacherContext:'fixture-stage-'+stage,failedAttempts:0,inputMode:'text-accessible',listeningBudget:budget})
          }
          finalAt=Date.now()
          return await json({...audio,message:'Well done! You gave a complete description.',stage:2,transcript:req.transcript,retry:false,advance:true,verdict:'correct',ackTicket:'fixture-final',inputMode:'text-accessible'})
        }
        if(p.endsWith('/ack')){
          assert.equal(role,'STUDENT')
          assert.equal(stage,2)
          assert.equal(JSON.parse(request.postData()).ticket,'fixture-final')
          acknowledgements.push(Date.now()-finalAt)
          cursor++;stage=0
          return await json(saved())
        }
        throw Error('Unexpected classroom request: '+p)
      }
      // Only unrelated fixture navigation/dashboard reads; never contact a real service.
      return await json([])
    }catch(e){errors.push(e.message);if(!request.isInterceptResolutionHandled()) await request.abort().catch(()=>{})}
  })
  const login=async({expectClassroom=true}={})=>{
    await page.goto(base+'/login/'+(role==='STUDENT'?'student':'teacher'),{waitUntil:'networkidle0'})
    if(role==='STUDENT')await page.type('input[inputmode="numeric"]','12345')
    else{await page.type('#teacher-school-code',school.code);await page.type('input[type="email"]',teacher.email);await page.type('input[type="password"]','fixture-only-password')}
    await page.click('form button[type="submit"]')
    await page.waitForFunction(()=>location.pathname.startsWith('/student/')||location.pathname.startsWith('/school/'))
    await page.goto(base+(role==='STUDENT'?'/student/describing-people':'/school/spoken-v2/story/spoken-v2-g05-l01'),{waitUntil:'networkidle0'})
    if(expectClassroom) {
      try { await page.waitForSelector('[data-lesson-id="spoken-v2-g05-l01"]',{timeout:12000}) }
      catch(error){console.error('Class 5 fixture context:',JSON.stringify({url:page.url(),body:await page.$eval('body',el=>el.innerText.slice(0,1000)),errors,calls:calls.slice(-12)}));throw error}
    }
  }
  return {page,context,login,errors,acknowledgements}
}
const waitText=(page,text)=>page.waitForFunction(text=>document.body.innerText.includes(text),{},text)
async function assertLayout(page,width,height,role){
  await page.setViewport({width,height})
  await page.waitForFunction(()=>[...document.querySelectorAll('[data-lesson-id] img')].filter(i=>i.getClientRects().length&&i.getBoundingClientRect().width>0).every(i=>i.complete&&i.naturalWidth>0))
  const result=await page.evaluate(()=>{
    const room=document.querySelector('[data-lesson-id="spoken-v2-g05-l01"]')
    const mic=room.querySelector('section[aria-label="Speaking controls"]')
    const actors=[...room.querySelectorAll('[data-character]')]
    const dialog=room.querySelector('[aria-live="polite"]')
    const rect=mic.getBoundingClientRect()
    const names = [...room.querySelectorAll('[class*="julieNameplate"],[class*="charNameBadge"]')]
    const namesVisible = names.length===3 && names.every(name=>{const bounds=name.getBoundingClientRect();return bounds.bottom<=rect.top+2 && bounds.top>=0 && bounds.height>0})
    return {overflow:room.scrollWidth-room.clientWidth,micHeight:rect.height,micBottom:rect.bottom,viewport:innerHeight,
      dialogTop:dialog.getBoundingClientRect().top,namesVisible,actorCount:actors.length,micButtonVisible:!!mic.querySelector('button[data-mic-state]')?.getClientRects().length}
  })
  assert.ok(result.overflow<=2,JSON.stringify(result))
  assert.ok(result.micBottom<=height+2,JSON.stringify(result))
  assert.ok(result.micHeight<height*.5,JSON.stringify(result))
  assert.equal(result.actorCount,2);assert.ok(result.micButtonVisible)
  assert.ok(result.dialogTop>=0)
  assert.ok(result.namesVisible,'All three cast nameplates must be visible above the microphone: '+JSON.stringify(result))
  if(role){
    await mkdir('class5-browser-evidence',{recursive:true})
    await page.screenshot({path:'class5-browser-evidence/'+role+'-'+width+'x'+height+'.png'})
  }
}
test('student classroom fits desktop, portrait and landscape, and saves only after all three typed stages and real playback',async()=>{
  const f=await fixture('STUDENT')
  try{
    await f.login()
    await waitText(f.page,'Explore 1/3')
    await assertLayout(f.page,1366,768,'student')
    await assertLayout(f.page,390,844,'student')
    await assertLayout(f.page,844,390,'student')
    await f.page.setViewport({width:1366,height:768})
    assert.equal(await f.page.$('[aria-label="Jump to session"]'),null)
    await f.page.click('button[data-mic-state="paused"]')
    await f.page.waitForSelector('button[aria-label="Type answer for accessibility"]:not([disabled])')
    await f.page.click('button[aria-label="Type answer for accessibility"]')
    for(const [i,answer] of ['helpful','Riya and Kabir are friends.','Kabir is helpful.'].entries()){
      await f.page.waitForSelector('#c5-accessible-input:not([disabled])')
      await f.page.type('#c5-accessible-input',answer)
      await f.page.click('button[aria-label="Submit typed answer"]')
      if(i<2){
        await waitText(f.page,i===0?'Practise 2/3':'Speak 3/3')
        assert.deepEqual(f.acknowledgements,[])
      }
    }
    await waitText(f.page,'1 / 16 practised')
    assert.equal(f.acknowledgements.length,1)
    assert.ok(f.acknowledgements[0]>=400,'Final acknowledgement must wait for playback')
    assert.deepEqual(f.errors,[])
  }finally{await f.context.close()}
})
test('assigned teacher sees the same classroom artwork, dialogue and mic controls, but can select a preview session',async()=>{
  const f=await fixture('TEACHER')
  try{
    await f.login()
    await waitText(f.page,'Explore 1/3')
    await assertLayout(f.page,1366,768,'teacher')
    await assertLayout(f.page,390,844,'teacher')
    assert.ok(await f.page.$('[aria-label="Jump to session"]'))
    assert.deepEqual(f.acknowledgements,[])
    assert.deepEqual(f.errors,[])
  }finally{await f.context.close()}
})

test('a teacher without a Class 5 assignment remains denied',async()=>{
  const f=await fixture('TEACHER',4)
  try{
    await f.login({expectClassroom:false})
    await waitText(f.page,'This class preview is not assigned to your account')
    assert.equal(await f.page.$('[data-lesson-id="spoken-v2-g05-l01"]'),null)
    assert.deepEqual(f.acknowledgements,[])
  }finally{await f.context.close()}
})
