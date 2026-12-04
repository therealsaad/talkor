import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import puppeteer from 'puppeteer-core'

const require = createRequire(import.meta.url)
const { MongoClient, ObjectId } = require('../../backend/node_modules/mongodb')
const base = 'http://127.0.0.1:3000'
const api = 'http://127.0.0.1:5000/api'
const output = new URL('../../artifacts/class2-local-runtime/', import.meta.url)
const contract = JSON.parse(readFileSync(new URL('../../artifacts/class2-education-quality/g02-l01-contract-draft.json', import.meta.url)))

test('real PIN login, twelve canonical activities, retry, recovery, homework and draft isolation', { timeout: 180000 }, async () => {
  assert.equal(process.env.CLASS2_LOCAL_BROWSER_ACCEPTANCE, 'true', 'Explicit local acceptance opt-in required')
  const dbClient = await MongoClient.connect('mongodb://127.0.0.1:27018/talkora_class2_draft')
  const db = dbClient.db()
  assert.equal(db.databaseName, 'talkora_class2_draft')
  const studentId = new ObjectId('c20000000000000000000001')
  // Only this disposable synthetic student's rehearsal state is reset.
  await db.collection('voicesessions').deleteMany({ studentId })
  await db.collection('conversations').deleteMany({ studentId })
  await db.collection('homepractices').deleteMany({ studentId, unitKey: 'CLASS2_L01_HOLIDAYS' })
  mkdirSync(output, { recursive: true })
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true, args: ['--no-sandbox', '--no-proxy-server'] })
  const errors = [], visited = [], apiWrites = [], homePracticeResponses = []
  try {
    const page = await browser.newPage()
    page.on('pageerror', error => errors.push(error.message))
    page.on('request', request => {
      const url = new URL(request.url())
      if (url.port === '5000' && url.pathname.startsWith('/api/') &&
          ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method())) {
        apiWrites.push(`${request.method()} ${url.pathname}`)
      }
    })
    page.on('response', async response => {
      if (response.url().includes('/progress/home-practice/class2-holidays')) {
        homePracticeResponses.push({ status: response.status(), url: response.url(), body: await response.text().catch(() => '') })
      }
    })
    await page.setViewport({ width: 1440, height: 900 })
    await page.goto(`${base}/login/student`, { waitUntil: 'networkidle2' })
    await page.type('#lab-student-pin', '22001')
    await page.click('button[type=submit]')
    await page.waitForSelector('[data-class2-student-world]', { timeout: 45000 })
    assert.match(page.url(), /\/student\/lesson\/[a-f0-9]{24}$/)
    const lessonUrl = page.url()
    const waitReady = async key => {
      try {
        await page.waitForFunction(key => document.querySelector('[data-class2-student-world]')?.getAttribute('data-activity-key') === key &&
          document.querySelector('#class2-local-answer') && !document.querySelector('#class2-local-answer').disabled, {}, key)
      } catch (error) {
        console.error('activity recovery diagnostics', JSON.stringify(await page.evaluate(() => ({
          url: location.href,
          activity: document.querySelector('[data-class2-student-world]')?.getAttribute('data-activity-key'),
          inputDisabled: document.querySelector('#class2-local-answer')?.disabled,
          body: document.body.innerText.slice(-800),
        })).then(details => ({ expected: key, ...details }))))
        throw error
      }
      await page.waitForFunction(() => !document.body.innerText.includes('Opening Postcard Garden...'))
    }
    const answer = async text => {
      await page.type('#class2-local-answer', text)
      const response = page.waitForResponse(r => /\/voice\/sessions\/[^/]+\/transcript$/.test(r.url()) && r.request().method() === 'POST')
      await page.click('[data-class2-student-world] button[type=submit]')
      const result = await response
      assert.equal(result.status(), 200)
      return (await result.json()).data
    }
    for (const [index, activity] of contract.activities.entries()) {
      await waitReady(activity.key)
      visited.push(activity.key)
      if (index === 0) {
        assert.ok((await page.evaluate(() => document.body.innerText)).includes(contract.chapterIntroduction))
        assert.notEqual(await page.$eval('[data-class2-student-world] h1', e => getComputedStyle(e).color), 'rgb(255, 255, 255)', 'Speech bubble must have dark, readable text')
        for (const [name, width, height] of [['desktop', 1440, 900], ['mobile-landscape', 844, 390], ['mobile-portrait', 390, 844]]) {
          await page.setViewport({ width, height })
          const layout = await page.evaluate(() => {
            const footer = document.querySelector('[data-class2-student-world] footer')?.getBoundingClientRect()
            return { width: innerWidth, height: innerHeight, scroll: document.documentElement.scrollWidth,
              footerTop: footer?.top, footerBottom: footer?.bottom }
          })
          assert.ok(layout.scroll <= layout.width + 1, `${name}: horizontal overflow ${JSON.stringify(layout)}`)
          assert.ok(layout.footerTop >= 0 && layout.footerBottom <= layout.height + 1,
            `${name}: lesson controls are clipped vertically ${JSON.stringify(layout)}`)
          await page.screenshot({ path: new URL(`${name}.png`, output).pathname.replace(/^\/(\w:)/, '$1'), fullPage: true })
        }
        await page.setViewport({ width: 1440, height: 900 })
      }
      if (index === 2) {
        const retry = await answer('a completely different answer')
        assert.equal(retry.aiResponse.activityComplete, false)
        await page.waitForFunction(() => !document.querySelector('#class2-local-answer').disabled)
        assert.equal(await page.$('button::-p-text(Continue)'), null)
        await page.select('#class2-local-language', 'hi-IN')
        const hindi = await answer('मुझे समझाओ')
        assert.equal(hindi.aiResponse.activityComplete, false)
        assert.match(hindi.aiResponse.message, /[\u0900-\u097f]/)
        await page.waitForFunction(() => !document.querySelector('#class2-local-answer').disabled)
        await page.select('#class2-local-language', 'mr-IN')
        const marathi = await answer('मला समजावून सांगा')
        assert.equal(marathi.aiResponse.activityComplete, false)
        assert.match(marathi.aiResponse.message, /[\u0900-\u097f]/)
        await page.waitForFunction(() => !document.querySelector('#class2-local-answer').disabled)
        await page.select('#class2-local-language', 'en-IN')
      }
      const result = await answer(activity.key.endsWith('independent-feeling') ? 'I feel happy today.' : activity.expectedAnswers[0])
      assert.equal(result.aiResponse.activityComplete, true, activity.key)
      assert.equal(result.xpAwarded, 0)
      if (activity.key.endsWith('independent-feeling')) {
        assert.equal(result.metadata.class2EvidenceKind, undefined)
        assert.equal(result.metadata.class2DraftPracticeOnly, true)
      }
      if (index === 3) {
        await page.reload({ waitUntil: 'networkidle2' })
      } else {
        try {
          await page.waitForFunction(() => [...document.querySelectorAll('button')].some(b => b.textContent === 'Continue' && !b.disabled), { timeout: 5000 })
        } catch (error) {
          console.error('activity completion diagnostics', index, JSON.stringify(await page.evaluate(() => ({
            experience: document.querySelector('.talkora-lesson')?.getAttribute('data-experience'),
            activity: document.querySelector('[data-class2-student-world]')?.getAttribute('data-activity-key'),
            body: document.body.innerText.slice(-700),
          }))))
          throw error
        }
        await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent === 'Continue')?.click())
        const nextActivity = contract.activities[index + 1]
        if (nextActivity) {
          await page.waitForFunction(key =>
            document.querySelector('[data-class2-student-world]')?.getAttribute('data-activity-key') === key &&
            document.querySelector('.talkora-lesson')?.getAttribute('data-experience') === 'julie_preparing', {}, nextActivity.key)
          assert.equal(await page.$eval('#class2-local-answer', field => field.disabled), true,
            'Do not accept an answer while Miss Julie is preparing the next activity')
        }
      }
    }
    await page.waitForFunction(() => document.body.innerText.includes('Homework:'))
    const finalText = await page.evaluate(() => document.body.innerText)
    for (const homework of contract.homework) assert.ok(finalText.includes(homework), homework)
    await page.waitForFunction(() => {
      const lesson = document.querySelector('.talkora-lesson')
      const fields = [...document.querySelectorAll('[data-class2-homework] textarea')]
      const ready = lesson?.getAttribute('data-experience') === 'lesson_complete' &&
        fields.length === 3 && fields.every(field => !field.disabled)
      if (!ready) {
        delete window.__class2HomeworkVisibleSince
        return false
      }
      window.__class2HomeworkVisibleSince ||= Date.now()
      return Date.now() - window.__class2HomeworkVisibleSince >= 750
    }, { timeout: 5000 })
    const homeworkFields = await page.$$eval('[data-class2-homework] textarea', fields => fields.map(field => field.id))
    assert.deepEqual(homeworkFields, ['class2-homework-0', 'class2-homework-1', 'class2-homework-2'])
    for (const [index, text] of ['I visited a garden.', 'holiday, glad, uniform, class teacher, everything', 'I brought a new book.'].entries()) {
      try {
        await page.type(`#class2-homework-${index}`, text)
      } catch (error) {
        console.error('homework input failure', index, JSON.stringify(await page.evaluate(() => ({
          url: location.href,
          homework: document.querySelector('[data-class2-homework]')?.innerText,
          body: document.body.innerText.slice(-1000),
          ids: [...document.querySelectorAll('[data-class2-homework] textarea')].map(field => field.id),
        })).then(details => ({ ...details, homePracticeResponses }))))
        throw error
      }
    }
    await page.waitForFunction(() => !document.querySelector('[data-class2-homework] button[type=submit]').disabled)
    await page.click('[data-class2-homework] button[type=submit]')
    await page.waitForFunction(() => document.querySelector('[data-class2-homework]')?.textContent.includes('Your practice is saved'))
    await page.screenshot({ path: new URL('homework.png', output).pathname.replace(/^\/(\w:)/, '$1'), fullPage: true })
    await page.reload({ waitUntil: 'networkidle2' })
    await page.waitForFunction(() => document.body.innerText.includes('Homework:'))
    await page.waitForFunction(() => document.querySelector('[data-class2-homework]')?.textContent.includes('Your practice is saved'))
    assert.deepEqual(visited, contract.activities.map(a => a.key))
    assert.deepEqual(errors, [])
    assert.ok(apiWrites.includes('PUT /api/progress/home-practice/class2-holidays'))
    assert.equal(apiWrites.some(write => /\/progress\/activities\/.+\/(?:attempts|complete-local)$/.test(write)), false)
    assert.equal(await db.collection('activityattempts').countDocuments({ studentId }), 0)
    assert.equal(await db.collection('studentprogresses').countDocuments({ studentId }), 0)
    const deniedLogin = await fetch(`${api}/auth/student/pin-login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: '22002' }) }).then(r => r.json())
    const denied = await fetch(`${api}/students/me/lessons/${lessonUrl.split('/').pop()}`, { headers: { Authorization: `Bearer ${deniedLogin.data.token}` } })
    assert.equal(denied.status, 403)
    writeFileSync(new URL('browser-results.json', output), JSON.stringify({ visited, errors, apiWrites, lessonUrl, screenshots: ['desktop.png', 'mobile-landscape.png', 'mobile-portrait.png', 'homework.png'] }, null, 2))
  } finally { await browser.close(); await dbClient.close() }
})
