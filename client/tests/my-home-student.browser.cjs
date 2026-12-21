// Use a fresh eligible fixture in an isolated database. This consumes its introduction.
// The calling harness supplies a real authenticated Chrome page on localhost.
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')

module.exports = async function verifyStudentHome(page, directory) {
  const origin = 'http://localhost:3001'
  const intro = 'video[aria-label="English introduction"]'
  const errors = []
  const events = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('response', response => {
    if (response.request().method() !== 'OPTIONS' && response.url().includes('/spoken-v2-student/')) {
      events.push([new URL(response.url()).pathname.split('/').pop(),response.status()])
    }
  })
  await page.evaluateOnNewDocument(() => {
    window.homeMicAttempts = 0
    navigator.mediaDevices.getUserMedia = async () => {
      window.homeMicAttempts++
      throw new DOMException('Synthetic denial','NotAllowedError')
    }
  })
  async function startFilm() {
    await page.waitForSelector(intro)
    await page.waitForFunction(() => document.querySelector('video')?.currentTime > 0 ||
      [...document.querySelectorAll('button')].some(b=>b.textContent==='Start introduction'))
    const start = await page.$('section button')
    if (start) await start.click()
    await page.waitForFunction(()=>document.querySelector('video')?.currentTime>1)
    assert.deepEqual(await page.$eval(intro,v=>[
      v.controls,v.muted,v.playbackRate,v.videoWidth,v.videoHeight,v.duration,window.homeMicAttempts,
    ]),[false,false,1,1280,720,80,0])
  }
  await page.setViewport({width:1366,height:768})
  await page.goto(origin+'/student/my-home')
  await startFilm()
  await page.reload()
  await startFilm()
  assert.deepEqual(events,[['start',200],['start',200]])
  await page.waitForFunction(()=>document.querySelector('video')?.currentTime>75,{timeout:135000})
  assert.equal(await page.evaluate(()=>window.homeMicAttempts),0)
  assert.equal(await page.$('main[data-session-id]'),null)
  assert.equal(events.length,2)
  await page.waitForSelector('main h2',{timeout:45000})
  assert.deepEqual(events[2],['finish',200])
  assert.equal(await page.$eval('main h2',el=>el.innerText),'This is my house.')
  await page.waitForFunction(()=>window.homeMicAttempts===1,{timeout:45000})
  assert.deepEqual(events.slice(3),[['availability',200],['prompt',200]])
  await page.reload()
  await page.waitForSelector('main h2')
  assert.equal(await page.$(intro),null)
  assert.equal(events.filter(([event])=>event==='finish').length,1)
  assert.equal(await page.$('header > select'),null)
  fs.mkdirSync(directory,{recursive:true})
  for(const [width,height] of [[1366,768],[768,1024],[390,844]]) {
    await page.setViewport({width,height})
    await page.evaluate(async()=>{await document.fonts.ready})
    await page.waitForFunction(()=>document.querySelector('main')?.dataset.phase==='speaking'||window.homeMicAttempts===1)
    const bounds = await page.evaluate(()=>[document.documentElement.scrollWidth,document.documentElement.scrollHeight])
    assert.equal(bounds[0],width)
    if(width===1366)assert.equal(bounds[1],height)
    await page.screenshot({path:path.join(directory,'home'+width+'.png'),fullPage:true})
  }
  assert.deepEqual(errors,[])
  console.log('PASS interruption, natural completion, confirmation, silent microphone, resume and layout')
}
