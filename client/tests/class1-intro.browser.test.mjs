/** Real production Next + Chromium and packaged film; synthetic HTTP/accounts.
 * Never finishes/skips the intro or contacts providers/a school database.
 */
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { spawn } from 'node:child_process'
import { readFile, mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import vm from 'node:vm'
import ts from 'typescript'
import puppeteer from 'puppeteer-core'

const require = createRequire(import.meta.url)
const base = 'http://127.0.0.1:3121'
const sceneModule = { exports: {} }
vm.runInNewContext(ts.transpileModule(await readFile(new URL('../../backend/src/scripts/class1-first-day-scenes.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText, { exports: sceneModule.exports, module: sceneModule })
const scenes = sceneModule.exports.FIRST_DAY_SCENES
const lessonId = '444444444444444444444444'
const activities = scenes.map((scene, i) => ({ id: String(i + 10).repeat(12), lessonId, order: i + 1,
  activityKey: 'class1-l01-v3-' + scene.key, title: scene.title, prompt: scene.prompt,
  teacherPrompt: scene.prompt, target: scene.focus, type: 'CONVERSATION', stage: 'INTERACT',
  voiceEnabled: true, aiEnabled: true, allowMic: true, allowOptions: false, difficulty: 'easy',
  xp: 10, estimatedSeconds: 30, metadata: { conversationMode: 'OPEN', sceneKey: scene.key },
}))
let browser, server
before(async () => {
  server = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'start', '--hostname', '127.0.0.1', '-p', '3121'], { stdio: 'pipe' })
  let log = ''
  server.stdout.on('data', c => { log += c })
  server.stderr.on('data', c => { log += c })
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw Error('Next exited: ' + log)
    if (await fetch(base).then(r => r.ok).catch(() => false)) break
    if (i === 99) throw Error('Next did not start: ' + log)
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--no-proxy-server', '--autoplay-policy=no-user-gesture-required'] })
})
after(async () => { await browser?.close(); server?.kill('SIGTERM') })

const guidedDraft=JSON.parse(await readFile(new URL('../../backend/src/curriculum/spoken-v2/hello-guided-microturns-draft.json',import.meta.url),'utf8'))
const pilotSteps=guidedDraft.sessions.flatMap(session=>session.turns.map(turn=>({id:turn.id,sessionId:session.sessionId,text:turn.text,kind:turn.kind,cue:turn.cue,gesture:turn.gesture,listenAfter:turn.listenAfter,independent:session.independent})))
async function fixture({ resumed = false, failStart = false, blockAutoplay = false, publishedHello = false, oldBookmark = false, autoVoice = false, nativeFeedback = false, pilot = false, autoLanguages = false, interruptFeedbackAck = false } = {}) {
  const context = await browser.createBrowserContext()
  const page = await context.newPage()
  await page.setViewport({ width: 1366, height: 768 })
  const student = { id: '333333333333333333333333', fullName: 'Synthetic Learner', grade: 1, avatarType: 'GIRL' }
  const school = { id: '111111111111111111111111', name: 'Synthetic school', code: 'INTROQA' }
  const token = `fixture.${Buffer.from(JSON.stringify({ role: 'STUDENT', exp: Math.floor(Date.now()/1000)+3600 })).toString('base64url')}.fixture`
  let signedIn = false, starts = 0, pilotCursor=0
  const pilotAcks=[]
  let rejectedFeedbackAcks=0
  const pilotState=()=>({revision:guidedDraft.revision,cursor:pilotCursor,total:pilotSteps.length,step:pilotSteps[pilotCursor]??null,practisedSessionIds:guidedDraft.sessions.filter(s=>s.turns.every(t=>pilotSteps.findIndex(x=>x.id===t.id)<pilotCursor)).map(s=>s.sessionId)})
  const calls = [], errors = [], startRequests = [], guidedTurns = [], guidedPrompts = [], spokenLocales = []
  // A short valid silent WAV exercises actual browser playback, not a fake onended.
  const wav=Buffer.alloc(44+3200);wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(16000,24);wav.writeUInt32LE(32000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(3200,40)
  const audioBase64=wav.toString('base64')
  page.on('pageerror', error => errors.push(error.message))
  await page.evaluateOnNewDocument((blockFirstPlay,autoVoice) => {
    window.__introMicCalls = 0
    window.__introAutoplayAttempts = 0
    window.__introAutoplayMutedStates = []
    const query=navigator.permissions.query.bind(navigator.permissions)
    navigator.permissions.query=descriptor=>descriptor.name==='microphone'?Promise.resolve({state:autoVoice?'granted':'prompt'}):query(descriptor)
    window.__activeLessonTracks=0
    navigator.mediaDevices.getUserMedia = async () => {
      window.__introMicCalls++
      if(!autoVoice)throw Error('No physical microphone in this test')
      const ac=new AudioContext(),destination=ac.createMediaStreamDestination()
      await ac.resume()
      const track=destination.stream.getAudioTracks()[0],stop=track.stop.bind(track)
      window.__activeLessonTracks++
      let stopped=false
      track.stop=()=>{if(stopped)return;stopped=true;window.__activeLessonTracks--;stop();void ac.close().catch(()=>{})}
      // First attempt is silence. Later attempts use a short synthetic signal.
      if(window.__introMicCalls>1){const oscillator=ac.createOscillator(),gain=ac.createGain();gain.gain.value=.18;oscillator.connect(gain);gain.connect(destination);oscillator.start(ac.currentTime+.12);oscillator.stop(ac.currentTime+.95)}
      return destination.stream
    }
    const originalPlay = HTMLMediaElement.prototype.play
    let firstBlocked = false
    HTMLMediaElement.prototype.play = function (...args) {
      if (this.classList?.contains('class1-intro-video')) {
        window.__introAutoplayAttempts++
        window.__introAutoplayMutedStates.push(this.muted)
        if (blockFirstPlay && !firstBlocked) {
          firstBlocked = true
          return Promise.reject(new DOMException('Synthetic browser gesture restriction', 'NotAllowedError'))
        }
      }
      return originalPlay.apply(this, args)
    }
  }, blockAutoplay, autoVoice)
  await page.setRequestInterception(true)
  page.on('request', async request => {
    try {
      const u = new URL(request.url())
      if (!u.pathname.startsWith('/api/')) {
        if (u.origin === base || ['data:', 'blob:'].includes(u.protocol)) return await request.continue()
        return await request.abort()
      }
      const p = u.pathname.slice(4)
      const headers = { 'Access-Control-Allow-Origin': base, 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' }
      if (request.method() === 'OPTIONS') return await request.respond({ status: 204, headers })
      calls.push(p)
      const json = (data, status = 200) => request.respond({ status, headers, contentType: 'application/json',
        body: JSON.stringify(status < 400 ? { success: true, data } : { success: false, error: { code: 'INTRO_FIXTURE_FAILURE', message: data } }) })
      if (p === '/auth/student/pin-login') { signedIn = true; return await json({ token, student, school }) }
      if (p === '/auth/me') return await json(signedIn ? { role: 'STUDENT', student, school } : 'Sign in required', signedIn ? 200 : 401)
      // Background timing is not a voice, progression or introduction-complete request.
      // Validate the exact authenticated payload; preserve every original gate assertion.
      if (p === '/students/me/learning-time') {
        assert.equal(request.method(), 'POST')
        assert.equal(request.headers().authorization, 'Bearer ' + token)
        const body = JSON.parse(request.postData())
        assert.deepEqual(Object.keys(body), ['receipt'])
        assert.ok(body.receipt === null || typeof body.receipt === 'string')
        return await json({ receipt: 'synthetic-learning-receipt', credited: false })
      }
      if (p === '/students/me/progress') return await json({ xp: 0, stars: 0, streak: 0 })
      const helloId='666666666666666666666666'
      if (p === '/students/me/next-lesson') return await json({ grade: 1, lessonId:publishedHello&&!oldBookmark?helloId:lessonId, activityId: publishedHello?null:activities[resumed ? 2 : 0].id, complete: false })
      if(publishedHello&&(p==='/students/me/lessons/'+helloId||p==='/students/me/lessons/'+lessonId))return await json({grade:1,experienceId:'spoken-v2-g01-l01',lesson:{id:helloId,title:'Hello and Me'},activities:[],completedActivityIds:[],spokenV2Practice:{lessonId:helloId,experienceId:'spoken-v2-g01-l01',practisedSessionIds:['spoken-v2-g01-l01-s01'],nextSessionId:'spoken-v2-g01-l01-s02'}})
      if(publishedHello&&p==='/spoken-v2-student/availability')return await json({available:true,...(pilot?{guidedState:pilotState()}:{})})
      if(pilot&&p==='/spoken-v2-student/guided/prompt'){
       const body=JSON.parse(request.postData()),step=pilotSteps[pilotCursor]
       assert.equal(body.sessionId,step.id)
       guidedPrompts.push(step.id);if(autoLanguages)spokenLocales.push(body.locale)
       return await json({text:step.text,audioBase64,contentType:'audio/wav',provider:'priya-v7',listenAfter:step.listenAfter,ticket:'prompt-'+pilotCursor,...(body.locale==='hi'||body.locale==='mr'?{support:{text:body.locale==='hi'?'ध्यान से सुनो।':'नीट ऐका.',language:body.locale==='hi'?'hi-IN':'mr-IN',audioBase64,contentType:'audio/wav',provider:'azure'}}:{})})
      }
      if(pilot&&p==='/spoken-v2-student/guided/retry'){
       assert.equal(JSON.parse(request.postData()).ticket,'prompt-'+pilotCursor)
       return await json({message:'Take your time. Try again.',heard:false,retry:true,audioBase64,contentType:'audio/wav',provider:'azure',language:'en-IN'})
      }
      if(pilot&&p==='/spoken-v2-student/guided/turn'){
       assert.ok(pilotSteps[pilotCursor].listenAfter)
       guidedTurns.push(p)
       if(autoLanguages&&guidedTurns.length<=2){
        const hi=guidedTurns.length===1
        return await json({message:hi?'ज़रूर, फिर से सुनो।':'हो, पुन्हा ऐका.',heard:true,retry:true,advance:false,language:hi?'hi-IN':'mr-IN',audioBase64,contentType:'audio/wav',provider:'azure',teachingSource:'QWEN_CONVERSATION'})
       }
       return await json({message:'Well done!',heard:true,retry:false,advance:true,ticket:'accepted-'+pilotCursor,language:'en-IN',audioBase64,contentType:'audio/wav',provider:'azure',teachingSource:'QWEN_CONVERSATION'})
      }
      if(pilot&&p==='/spoken-v2-student/guided/ack'){
       const body=JSON.parse(request.postData()),step=pilotSteps[pilotCursor]
       assert.equal(body.sessionId,step.id)
       assert.equal(body.ticket,(step.listenAfter?'accepted-':'prompt-')+pilotCursor)
       if(interruptFeedbackAck&&step.listenAfter&&rejectedFeedbackAcks<2){rejectedFeedbackAcks++;return await json('Synthetic interrupted acknowledgement',503)}
       pilotAcks.push(step.id)
       pilotCursor++
       return await json(pilotState())
      }
      if(autoVoice&&p==='/spoken-v2-student/prompt'){
       const body=JSON.parse(request.postData());guidedPrompts.push(body.sessionId);spokenLocales.push(body.locale)
       return await json({text:'Listen, then say it.',audioBase64,contentType:'audio/wav',provider:'priya-v7',...(body.locale==='mr'?{support:{text:'नीट ऐका.',language:'mr-IN',audioBase64,contentType:'audio/wav',provider:'azure'}}:{})})
      }
      if(autoVoice&&p==='/spoken-v2-student/retry')return await json({message:'Take your time. Try again.',heard:false,retry:true,audioBase64,contentType:'audio/wav',provider:'azure'})
      if(autoVoice&&p==='/spoken-v2-student/turn'){
       guidedTurns.push(p);const accepted=guidedTurns.length===2
       return await json({message:nativeFeedback?(accepted?'शाब्बास!':'पुन्हा प्रयत्न करा.'):(accepted?'Well done!':'Try again.'),heard:true,retry:!accepted,advance:accepted,language:nativeFeedback?'mr-IN':'en-IN',audioBase64,contentType:'audio/wav',provider:'azure',...(accepted?{practice:{lessonId:helloId,experienceId:'spoken-v2-g01-l01',practisedSessionIds:['spoken-v2-g01-l01-s01','spoken-v2-g01-l01-s02'],nextSessionId:'spoken-v2-g01-l01-s03'}}:{})})
      }
      if (p === '/students/me/lessons/' + lessonId) return await json({ grade: 1, experienceId: 'g01-l01',
        curriculumClass: { id: '222222222222222222222222', grade: 1, name: 'Class 1', order: 1 },
        level: { id: '555555555555555555555555', title: 'My First Day', place: 'First Day Meadow', number: 1, unitNumber: 1 },
        lesson: { id: lessonId, title: 'My First Day', settings: { introVideoUrl: '/lessons/class-01/level-01/miss-julie-first-day-intro.mp4' } },
        activities, completedActivityIds: resumed ? activities.slice(0, 2).map(a => a.id) : [],
      })
      if (p === '/voice/first-day/intro/start') {
        const body = JSON.parse(request.postData())
        assert.equal(body.lessonId, lessonId)
        startRequests.push({ lessonId: body.lessonId, hasAuthorization: Boolean(request.headers().authorization), authorizationMatchesFixture: request.headers().authorization === `Bearer ${token}`, at: Date.now() })
        starts++
        return await json(failStart && starts === 1 ? 'Synthetic introduction unavailable' : { playbackId: 'a'.repeat(64), minimumSeconds: 90 }, failStart && starts === 1 ? 503 : 200)
      }
      throw Error('Unexpected request before full introduction: ' + p)
    } catch (error) {
      errors.push(error.message)
      if (!request.isInterceptResolutionHandled()) await request.abort().catch(() => {})
    }
  })
  return { page, context, calls, errors, guidedTurns, guidedPrompts, spokenLocales, pilotAcks, pilotCursor:()=>pilotCursor, starts: () => starts, startRequests: () => startRequests }
}

for (const resumed of [false, true]) {
  test(`${resumed ? 'saved-progress resume' : 'fresh PIN visit'} auto-starts the full Class 1 story with sound before speech`, { timeout: 60000 }, async () => {
    const f = await fixture({ resumed })
    try {
      await f.page.goto(base + '/login/student', { waitUntil: 'domcontentloaded' })
      await f.page.waitForSelector('input[inputmode="numeric"]')
      await f.page.type('input[inputmode="numeric"]', '00000')
      await f.page.click('form button[type="submit"]')
      await f.page.waitForFunction(() => document.querySelector('.class1-intro-video')?.currentTime > 0.3)
      assert.match(f.page.url(), new RegExp('/student/lesson/' + lessonId))
      assert.equal(f.starts(), 1)
      assert.equal(await f.page.$eval('.class1-intro-video', v => v.paused), false)
      assert.equal(await f.page.$eval('.class1-intro-video', v => v.muted), false)
      assert.equal(await f.page.$('.class1-intro-play-prompt'), null)
      assert.ok(await f.page.evaluate(() => window.__introAutoplayAttempts >= 1))
      assert.equal(await f.page.evaluate(() => window.__introMicCalls), 0)
      assert.deepEqual(f.calls.filter(p => /^\/(voice|ai|progress)\//.test(p)), ['/voice/first-day/intro/start'])
      assert.deepEqual(f.errors, [])
      if (process.env.BROWSER_EVIDENCE_DIR && resumed) {
        await mkdir(process.env.BROWSER_EVIDENCE_DIR, { recursive: true })
        await f.page.screenshot({ path: path.join(process.env.BROWSER_EVIDENCE_DIR, 'class1-resume-mandatory-intro.png') })
      }
      // Real packaged video, with zero additional start clicks. We never
      // accelerate or fake its completion, even in a synthetic browser test.
      assert.deepEqual(f.calls.filter(p => p === '/voice/first-day/intro/complete'), [])
      assert.equal(await f.page.evaluate(() => window.__introMicCalls), 0)
      assert.deepEqual(f.errors, [])
    } finally { await f.context.close() }
  })
}

test('a failed intro start offers visible retry and does not enter practice', { timeout: 60000 }, async () => {
  const f = await fixture({ resumed: true, failStart: true })
  try {
    await f.page.goto(base + '/login/student', { waitUntil: 'domcontentloaded' })
    await f.page.waitForSelector('input[inputmode="numeric"]')
    await f.page.type('input[inputmode="numeric"]', '00000')
    await f.page.click('form button[type="submit"]')
    await f.page.waitForSelector('.class1-intro-error button', { visible: true })
    assert.match(await f.page.$eval('.class1-intro-error', el => el.innerText), /could not open/)
    assert.equal(await f.page.$('.class1-intro-play-prompt'), null)
    assert.equal(await f.page.evaluate(() => window.__introAutoplayAttempts), 0, 'never play before server ticket')
    await f.page.click('.class1-intro-error button')
    await f.page.waitForFunction(() => document.querySelector('.class1-intro-video')?.currentTime > 0.3)
    assert.equal(await f.page.$('.class1-intro-play-prompt'), null)
    assert.equal(f.starts(), 2)
    assert.equal(await f.page.evaluate(() => window.__introMicCalls), 0)
    assert.deepEqual(f.errors, [])
  } finally { await f.context.close() }
})

test('a browser blocking sound-on autoplay shows one-tap recovery without skipping the story', { timeout: 60000 }, async () => {
  const f = await fixture({ blockAutoplay: true })
  try {
    await f.page.goto(base + '/login/student', { waitUntil: 'domcontentloaded' })
    await f.page.waitForSelector('input[inputmode="numeric"]')
    await f.page.type('input[inputmode="numeric"]', '00000')
    await f.page.click('form button[type="submit"]')
    await f.page.waitForSelector('.class1-intro-play-prompt button', { visible: true })
    console.log('INTRO_START_DIAGNOSTIC', JSON.stringify(f.startRequests()))
    assert.ok(f.starts() === 1, 'Expected one intro start; observed ' + f.starts() + ': ' + JSON.stringify(f.startRequests()))
    assert.equal(f.starts(), 1)
    assert.deepEqual(await f.page.evaluate(() => window.__introAutoplayMutedStates), [false, true])
    assert.equal(await f.page.$eval('.class1-intro-video', v => v.paused), false)
    assert.equal(await f.page.$eval('.class1-intro-video', v => v.muted), true)
    assert.equal(await f.page.evaluate(() => window.__introMicCalls), 0)
    assert.equal(f.calls.some(p => p.endsWith('/intro/complete')), false)

    await f.page.click('.class1-intro-play-prompt button')
    await f.page.waitForFunction(() => document.querySelector('.class1-intro-video')?.currentTime > 0.3)
    assert.deepEqual(await f.page.evaluate(() => window.__introAutoplayMutedStates), [false, true, false])
    assert.equal(await f.page.$eval('.class1-intro-video', v => v.paused), false)
    assert.equal(await f.page.$eval('.class1-intro-video', v => v.muted), false)
    assert.equal(await f.page.$('.class1-intro-play-prompt'), null)
    assert.equal(await f.page.evaluate(() => window.__introMicCalls), 0)
    assert.deepEqual(f.errors, [])
  } finally { await f.context.close() }
})

for(const oldBookmark of [false,true])test('published Hello and Me opens with existing PIN '+(oldBookmark?'and resolves legacy bookmark':'and resumes saved speaking practice'),{timeout:60000},async()=>{
 const f=await fixture({publishedHello:true,oldBookmark})
 try{
  await f.page.goto(base+'/login/student',{waitUntil:'domcontentloaded'})
  await f.page.waitForSelector('input[inputmode="numeric"]')
  await f.page.type('input[inputmode="numeric"]','00000')
  await f.page.click('form button[type="submit"]')
  await f.page.waitForFunction(()=>document.querySelector('h1')?.textContent.includes('Hello and Me'))
  assert.match(f.page.url(),/student\/lesson\/666666666666666666666666/)
  assert.equal(await f.page.$eval('[data-session-id]',el=>el.dataset.sessionId),'spoken-v2-g01-l01-s02')
  await f.page.waitForFunction(()=>{const stage=document.querySelector('[data-session-id]');const img=document.querySelector('img[src*="garden-stage-v4.webp"]');return stage?.getAttribute('data-art')==='unavailable'||(img instanceof HTMLImageElement&&img.complete&&img.naturalWidth>0)})
  assert.equal(await f.page.$eval('[data-session-id]',el=>el.dataset.art),'garden-v4')
  assert.equal(await f.page.$('img[src*="talkora-world-approved.webp"]'),null)
  assert.deepEqual(await f.page.evaluate(()=>Array.from(document.querySelectorAll('[data-session-id] button'),button=>button.textContent.trim()).filter(label=>['Listen','Speak','Act','Try'].includes(label))),[])
  assert.ok(await f.page.$('[data-automatic-pictures]'))
  assert.equal(await f.page.$('[data-automatic-pictures] button'),null)
  assert.equal(await f.page.$eval('[data-start-lesson]',el=>el.textContent.includes('Start lesson')),true)
  assert.equal(await f.page.$eval('[data-julie-phase]',el=>el.dataset.juliePhase),'idle')
  assert.equal(await f.page.$eval('[data-julie-phase]',el=>el.dataset.julieGesture),'welcome')
  await f.page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}])
  await f.page.waitForSelector('[data-julie-motion="off"]')
  assert.equal(await f.page.$('[data-julie-phase] video'),null)
  await f.page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'no-preference'}])
  await f.page.waitForSelector('[data-julie-motion="on"]')
  assert.ok(await f.page.$('[data-julie-phase] video'))
  await f.page.click('button[aria-label="Settings"]')
  assert.equal(await f.page.$('fieldset select'),null,'student speech is automatically detected, not selected')
  await f.page.click('button[aria-label="Close"]')
  await f.page.waitForFunction(()=>document.querySelector('h1')?.textContent==='Hello and Me')
  for(const [width,height] of [[1280,800],[844,390],[667,300]]){
   await f.page.setViewport({width,height})
   await f.page.waitForFunction(()=>{const stage=document.querySelector('[data-session-id]')?.getBoundingClientRect();return stage&&Math.abs(stage.width-innerWidth)<=1&&Math.abs(stage.height-innerHeight)<=1&&Math.abs(stage.x)<=1&&Math.abs(stage.y)<=1})
   assert.ok(await f.page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'immersive viewport must not overflow horizontally')
   assert.equal(await f.page.$eval('[data-rotate-hint]',el=>getComputedStyle(el).display),'none')
  }
  await f.page.setViewport({width:390,height:844})
  await f.page.waitForFunction(()=>getComputedStyle(document.querySelector('[data-rotate-hint]')).display!=='none')
  assert.ok(await f.page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'portrait must not overflow horizontally')
  await f.page.setViewport({width:844,height:390})
  await f.page.waitForFunction(()=>getComputedStyle(document.querySelector('[data-rotate-hint]')).display==='none')
  assert.ok(await f.page.$('[data-classroom-fullscreen]'))
  // Simulate browsers where arbitrary element fullscreen is denied.
  await f.page.evaluate(()=>{document.querySelector('[data-immersive=true]').requestFullscreen=()=>Promise.reject(new DOMException('Denied','NotAllowedError'))})
  await f.page.click('[data-classroom-fullscreen]')
  assert.equal(await f.page.$eval('[data-classroom-fullscreen]',el=>el.getAttribute('aria-pressed')),'false')
  assert.equal(await f.page.$('.class1-intro-video'),null)
  assert.equal(await f.page.evaluate(()=>window.__introMicCalls),0)
  assert.equal(f.starts(),0)
  assert.deepEqual(f.errors,[])
  // Student stage is not a manually advanced activity menu.
  assert.equal(await f.page.$('[data-activity="act"]'),null)
  assert.equal(await f.page.$eval('[data-lesson-activities]',el=>el.getBoundingClientRect().width),0)
  assert.equal(await f.page.evaluate(()=>window.__introMicCalls),0)
  // My Journey must open the existing authenticated class map, not the activity panel.
  await f.page.click('[data-journey-map]')
  await f.page.waitForFunction(()=>location.pathname==='/student/levels')
 }finally{await f.context.close()}
})

test('authorized hands-free lesson speaks, retries silence and wrong answers, advances and pauses without extra taps',{timeout:60000},async()=>{
 const f=await fixture({publishedHello:true,autoVoice:true})
 try{
  await f.page.goto(base+'/login/student',{waitUntil:'domcontentloaded'})
  await f.page.waitForSelector('input[inputmode="numeric"]')
  await f.page.type('input[inputmode="numeric"]','00000')
  await f.page.click('form button[type="submit"]')
  await f.page.waitForSelector('[data-session-id="spoken-v2-g01-l01-s03"][data-phase="listening"]',{timeout:45000})
  assert.deepEqual(f.guidedPrompts,['spoken-v2-g01-l01-s02','spoken-v2-g01-l01-s03'])
  assert.equal(f.calls.filter(p=>p==='/spoken-v2-student/retry').length,1)
  assert.equal(f.guidedTurns.length,2)
  assert.equal(await f.page.$('[data-automatic-pictures] button'),null)
  assert.equal(await f.page.evaluate(()=>window.__activeLessonTracks),1)
  await f.page.click('[data-pause-lesson]')
  await f.page.waitForSelector('[data-running="false"][data-phase="idle"]')
  assert.equal(await f.page.evaluate(()=>window.__activeLessonTracks),0)
  assert.equal(f.guidedTurns.length,2)
  assert.deepEqual(f.errors,[])
 }finally{await f.context.close()}
})

test('detected Marathi reply carries spoken support into the next English practice prompt',{timeout:60000},async()=>{
 const f=await fixture({publishedHello:true,autoVoice:true,nativeFeedback:true})
 try{
  await f.page.goto(base+'/login/student',{waitUntil:'domcontentloaded'})
  await f.page.waitForSelector('input[inputmode="numeric"]')
  await f.page.type('input[inputmode="numeric"]','00000')
  await f.page.click('form button[type="submit"]')
  await f.page.waitForSelector('[data-session-id="spoken-v2-g01-l01-s03"][data-phase="listening"]',{timeout:45000})
  assert.deepEqual(f.spokenLocales,['en','mr'])
  assert.equal(await f.page.evaluate(()=>window.__activeLessonTracks),1)
  await f.page.click('[data-pause-lesson]')
  await f.page.waitForSelector('[data-running="false"][data-phase="idle"]')
  assert.equal(await f.page.evaluate(()=>window.__activeLessonTracks),0)
  assert.deepEqual(f.errors,[])
 }finally{await f.context.close()}
})

test('95-step pilot plays three teacher-only steps, then resumes an interrupted practice from the server cursor',{timeout:60000},async()=>{
 const f=await fixture({publishedHello:true,autoVoice:true,pilot:true})
 try{
  await f.page.goto(base+'/login/student',{waitUntil:'domcontentloaded'})
  await f.page.waitForSelector('input[inputmode="numeric"]')
  await f.page.type('input[inputmode="numeric"]','00000')
  await f.page.click('form button[type="submit"]')
  await f.page.waitForSelector('[data-guided-step="spoken-v2-g01-l01-s01-t04"][data-phase="listening"]',{timeout:30000})
  assert.deepEqual(f.pilotAcks,pilotSteps.slice(0,3).map(s=>s.id))
  assert.equal(await f.page.evaluate(()=>window.__introMicCalls),1,'no microphone during teacher-only steps')
  assert.equal(f.pilotCursor(),3)
  assert.ok(!f.calls.includes('/spoken-v2-student/prompt'),'no legacy prompt while pilot selected')
  await f.page.click('[data-pause-lesson]')
  await f.page.waitForSelector('[data-running="false"][data-phase="idle"]')
  assert.equal(await f.page.evaluate(()=>window.__activeLessonTracks),0)
  assert.equal(f.pilotCursor(),3,'interrupted response was not acknowledged')
  await f.page.reload({waitUntil:'domcontentloaded'})
  await f.page.waitForSelector('[data-guided-step="spoken-v2-g01-l01-s01-t04"][data-phase="listening"]',{timeout:30000})
  assert.equal(f.pilotCursor(),3,'reload resumes the exact unfinished step')
  await f.page.waitForSelector('[data-guided-step="spoken-v2-g01-l01-s01-t06"][data-phase="listening"]',{timeout:30000})
  assert.deepEqual(f.pilotAcks,pilotSteps.slice(0,5).map(s=>s.id))
  await f.page.click('[data-pause-lesson]')
  await f.page.waitForSelector('[data-running="false"][data-phase="idle"]')
  assert.equal(await f.page.evaluate(()=>window.__activeLessonTracks),0)
  assert.deepEqual(f.errors,[])
 }finally{await f.context.close()}
})

test('guided classroom switches Hindi Marathi and English automatically with no resume taps',{timeout:60000},async()=>{
 const f=await fixture({publishedHello:true,autoVoice:true,pilot:true,autoLanguages:true})
 try{
  await f.page.goto(base+'/login/student',{waitUntil:'domcontentloaded'})
  await f.page.waitForSelector('input[inputmode="numeric"]')
  await f.page.type('input[inputmode="numeric"]','00000')
  await f.page.click('form button[type="submit"]')
  await f.page.waitForSelector('[data-guided-step="spoken-v2-g01-l01-s01-t04"][data-spoken-active="hi"][data-phase="listening"]',{timeout:30000})
  await f.page.waitForSelector('[data-guided-step="spoken-v2-g01-l01-s01-t04"][data-spoken-active="mr"][data-phase="listening"]',{timeout:20000})
  await f.page.waitForSelector('[data-guided-step="spoken-v2-g01-l01-s01-t06"][data-spoken-active="en"][data-phase="listening"]',{timeout:20000})
  assert.equal(f.guidedTurns.length,3)
  assert.deepEqual(f.pilotAcks,pilotSteps.slice(0,5).map(s=>s.id))
  assert.ok(f.spokenLocales.every(l=>l==='en'),'next English prompt resets spoken support')
  await f.page.click('[data-pause-lesson]')
  await f.page.waitForSelector('[data-running="false"][data-phase="idle"]')
  assert.equal(await f.page.evaluate(()=>window.__activeLessonTracks),0)
  assert.deepEqual(f.errors,[])
 }finally{await f.context.close()}
})

test('interrupted feedback acknowledgement resumes without resubmitting the speaking attempt',{timeout:60000},async()=>{
 const f=await fixture({publishedHello:true,autoVoice:true,pilot:true,interruptFeedbackAck:true})
 try{
  await f.page.goto(base+'/login/student',{waitUntil:'domcontentloaded'})
  await f.page.waitForSelector('input[inputmode="numeric"]')
  await f.page.type('input[inputmode="numeric"]','00000')
  await f.page.click('form button[type="submit"]')
  await f.page.waitForSelector('[data-guided-step="spoken-v2-g01-l01-s01-t04"][data-running="false"][data-phase="error"]',{timeout:40000})
  assert.equal(f.pilotCursor(),3)
  assert.equal(f.guidedTurns.length,1)
  assert.equal(await f.page.evaluate(()=>window.__activeLessonTracks),0)
  await f.page.click('[data-start-lesson]')
  await f.page.waitForSelector('[data-guided-step="spoken-v2-g01-l01-s01-t06"][data-phase="listening"]',{timeout:20000})
  assert.equal(f.guidedTurns.length,1)
  assert.equal(f.guidedPrompts.filter(id=>id==='spoken-v2-g01-l01-s01-t04').length,1)
  assert.deepEqual(f.pilotAcks,pilotSteps.slice(0,5).map(s=>s.id))
  await f.page.click('[data-pause-lesson]')
  await f.page.waitForSelector('[data-running="false"][data-phase="idle"]')
  assert.deepEqual(f.errors,[])
 }finally{await f.context.close()}
})

