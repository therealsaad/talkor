// Requires a real, already authenticated staff tab on localhost. Only voice
// traffic is stubbed in this separate tab. Never call paid providers in this test.
const assert = require('node:assert/strict')
const puppeteer = require('puppeteer-core')
const path = require('node:path')
const fs = require('node:fs')
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
const out = path.resolve(__dirname,'../node_modules/review-local')
const home = process.argv.includes('--my-home')
const url = 'http://localhost:3001/school/spoken-v2/story/spoken-v2-g02-l0'+(home?'2':'1')
function wav() {
  const buffer=Buffer.alloc(8044)
  buffer.write('RIFF'); buffer.writeUInt32LE(buffer.length-8,4); buffer.write('WAVEfmt ',8)
  buffer.writeUInt32LE(16,16); buffer.writeUInt16LE(1,20); buffer.writeUInt16LE(1,22)
  buffer.writeUInt32LE(8000,24); buffer.writeUInt32LE(16000,28)
  buffer.writeUInt16LE(2,32); buffer.writeUInt16LE(16,34)
  buffer.write('data',36); buffer.writeUInt32LE(8000,40)
  return {provider:'azure',contentType:'audio/wav',audioBase64:buffer.toString('base64')}
}

async function run(){
  const port=Number(fs.readFileSync(path.join(out,'browser/DevToolsActivePort'),'utf8').split('\n')[0])
  const browser=await puppeteer.connect({browserURL:'http://127.0.0.1:'+port,defaultViewport:null})
  const page=await browser.newPage()
  try{
    if(home) page.on('pageerror',error=>console.error(error.message))
    await page.setViewport({width:1366,height:850})
    await page.evaluateOnNewDocument(()=>{
      window.testCapture={tries:0,streams:[],mode:'denied'}
      navigator.mediaDevices.getUserMedia=async()=>{
        const t=window.testCapture
        t.tries++
        if(t.mode==='denied')throw new DOMException('Test permission denial','NotAllowedError')
        const ctx=new AudioContext(), dest=ctx.createMediaStreamDestination()
        const tone=ctx.createOscillator(),gain=ctx.createGain()
        tone.connect(gain).connect(dest)
        gain.gain.value=t.mode==='silence'?0:.23
        tone.start(ctx.currentTime+.18);tone.stop(ctx.currentTime+1.25)
        t.streams.push(dest.stream)
        setTimeout(()=>ctx.close(),3000)
        return dest.stream
      }
    })
    let result='wrong',turns=0,locale
    await page.setRequestInterception(true)
    page.on('request',async req=>{
      const u=new URL(req.url())
      if(!u.pathname.includes('/spoken-v2-staff-voice/'))return req.continue()
      const headers={'Access-Control-Allow-Origin':'http://localhost:3001','Access-Control-Allow-Credentials':'true','Access-Control-Allow-Headers':'authorization,content-type','Access-Control-Allow-Methods':'GET,POST,OPTIONS'}
      if(req.method()==='OPTIONS')return req.respond({status:204,headers})
      let data={available:true}
      if(u.pathname.endsWith('/prompt')) locale=JSON.parse(req.postData()).locale
      if(u.pathname.endsWith('/prompt')) data={...wav(),ticket:'test-only',text:home?'House. This is my house.':'You enter your classroom in the morning. What will you say to your teacher?'}
      if(u.pathname.endsWith('/turn')){
        turns++
        if(result==='fail')return req.respond({status:503,headers,contentType:'application/json',body:'{"success":false}'})
        const advance=result==='correct'
        data={...wav(),advance,retry:!advance,heard:true,message:advance?'Perfect! Well done!':home?'Try the whole sentence.':'Almost! It is morning, so try saying good morning.'}
      }
      return req.respond({status:200,headers,contentType:'application/json',body:JSON.stringify({success:true,data})})
    })
    await page.goto(url)
    if(home){
      await require('./my-home.browser.cjs')(page,{
        result:value=>{result=value},turns:()=>turns,locale:()=>locale,
      })
      return
    }
    await page.waitForSelector('video[controls]',{timeout:8000})
    await page.waitForFunction(()=>document.querySelector('video')?.readyState>=2)
    const video=await page.evaluate(async()=>{
      const v=document.querySelector('video')
      v.muted=true
      await v.play()
      await new Promise(resolve=>setTimeout(resolve,600))
      v.pause()
      const pausedAt=v.currentTime
      await new Promise(resolve=>setTimeout(resolve,300))
      const paused=v.paused && v.currentTime===pausedAt
      const seeked=new Promise(resolve=>v.addEventListener('seeked',resolve,{once:true}))
      v.currentTime=v.duration/2
      await seeked
      const middle=v.currentTime
      await v.play()
      await new Promise(resolve=>setTimeout(resolve,600))
      const resumed=v.currentTime>middle
      v.currentTime=v.duration-.8
      return {duration:v.duration,pausedAt,paused,middle,resumed}
    })
    assert.ok(Math.abs(video.duration-90)<.2)
    assert.ok(video.pausedAt>0 && video.paused)
    assert.ok(Math.abs(video.middle-45)<.2 && video.resumed)
    await page.waitForSelector('select[aria-label]',{timeout:6000})
    assert.equal(await page.evaluate(()=>window.testCapture.tries),0)
    await page.evaluate(()=>{const mark=document.createElement('div');mark.textContent='UI TEST · SYNTHETIC INPUT · MOCK VOICE';mark.style.cssText='position:fixed;bottom:0;left:0;background:#38245d;color:white;padding:6px 12px;z-index:99999';document.body.append(mark)})
    const phase=name=>page.waitForSelector('[data-phase="'+name+'"]',{timeout:11000})
    const tap=async()=>{const btn=await page.waitForSelector('[data-phase] > button:not(:disabled)',{timeout:5000});await btn.click()}
    const setMode=name=>page.evaluate(mode=>window.testCapture.mode=mode,name)
    const shot=name=>page.screenshot({path:path.join(out,'flow-'+name+'-mock.png')})
    assert.deepEqual(await page.$$eval('ol li',els=>els.map(el=>el.lastChild.textContent)),["Good morning, Ma'am!","Good afternoon, Ma'am!"])
    await tap();await phase('error')
    assert.match(await page.$eval('[role=status]',el=>el.innerText),/microphone/)
    await setMode('speech')
    await tap();await phase('listening');await wait(700);await shot('listening')
    await phase('retry');await wait(250);await shot('retry')
    assert.equal(await page.$eval('select[aria-label]',e=>e.value),'0')
    result='fail'
    await tap();await phase('error')
    assert.equal(turns,2)
    await setMode('silence');await tap();await phase('retry')
    assert.equal(turns,2)
    await setMode('speech');result='correct'
    await tap();await phase('listening')
    await page.select('header select','hi');await wait(500)
    assert.ok(await page.evaluate(()=>window.testCapture.streams.every(s=>!s.active)))
    assert.equal(await page.$eval('select[aria-label]',e=>e.value),'0')
    await page.select('header select','mr');await wait(200);await page.select('header select','en')
    await tap();await phase('speaking');await page.select('select[aria-label]','3');await wait(750)
    assert.equal(turns,2)
    await page.select('select[aria-label]','0');await tap();await phase('feedback')
    await wait(220);await shot('correct')
    assert.match(await page.$eval('h2',e=>e.innerText),/morning/)
    await page.waitForFunction(()=>document.querySelector('h2')?.innerText.includes('after lunch'),{timeout:4000})
    assert.equal(turns,3)
    await page.select('select[aria-label]','15')
    assert.equal(await page.$$eval('[aria-pressed]',els=>els.length),0)
    console.log('PASS video ended, permission denial, wrong answer, retry, provider error, silence, cancellation, language, playback, advancement, assessment isolation')
  }catch(error){if(home) console.error(await page.evaluate(()=>[document.querySelector('main')?.dataset.phase, document.querySelector('[role=status]')?.textContent,window.testCapture?.tries,document.hidden]));throw error}finally{await page.close();browser.disconnect()}
}
run().catch(e=>{console.error(e.name,e.message.slice(0,150));process.exitCode=1})
