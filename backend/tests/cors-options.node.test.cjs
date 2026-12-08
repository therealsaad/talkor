const assert = require('node:assert/strict')
const { test } = require('node:test')
const { loadTS } = require('./helpers/load-ts.cjs')

const { buildCorsOptions, PREFLIGHT_MAX_AGE_SECONDS } = loadTS('config/cors-options.ts', {
  'node:net': require('node:net'),
})

test('browsers are told to remember the preflight answer so repeat requests skip a round trip', () => {
  const options = buildCorsOptions({ clientUrl: 'https://app.example.in', isProd: true })
  assert.equal(options.maxAge, PREFLIGHT_MAX_AGE_SECONDS)
  assert.ok(options.maxAge >= 3600 && options.maxAge <= 86400)
})

test('allowed origins and credentials behave exactly as before', () => {
  const prod = buildCorsOptions({ clientUrl: 'https://app.example.in', extraClientUrls: ' https://a.example.in , https://b.example.in ', isProd: true })
  assert.deepEqual(prod.origin, ['https://app.example.in', 'https://a.example.in', 'https://b.example.in'])
  assert.equal(prod.credentials, true)
  assert.deepEqual(prod.exposedHeaders, ['X-KG-Feedback-Receipt', 'X-Class1-Feedback-Receipt', 'X-Lesson-Audio-Receipt', 'X-Request-Id', 'X-Voice-Provider'])
  const dev = buildCorsOptions({ clientUrl: 'http://localhost:3000', isProd: false })
  assert.deepEqual(dev.origin, ['http://localhost:3000', 'http://localhost:3001'], 'development permits both local frontends')
  assert.ok(!buildCorsOptions({ clientUrl: 'https://x.in', isProd: true }).origin.includes('http://localhost:3000'))
  assert.ok(!buildCorsOptions({ clientUrl: 'https://x.in', isProd: true }).origin.includes('http://localhost:3001'))
})

test('production origins must be HTTPS, non-local origins without URL paths or wildcards', () => {
  for (const clientUrl of [
    'not a URL',
    'http://app.example.in',
    'http://localhost:3000',
    'https://api.localhost',
    'https://127.0.0.1',
    'https://[::1]',
    'https://[::ffff:7f00:1]',
    'https://app.example.in/path',
    'https://app.example.in?',
    'https://*.example.in',
  ]) {
    assert.throws(
      () => buildCorsOptions({ clientUrl, isProd: true }),
      /Invalid CLIENT_URL/,
      `reject ${clientUrl}`,
    )
  }
})

test('production rejects invalid CLIENT_URLS entries instead of silently omitting them', () => {
  for (const extraClientUrls of [
    'https://valid.example.in,not a URL',
    'https://valid.example.in,http://admin.example.in',
    'https://valid.example.in,https://localhost:3001',
    'https://valid.example.in,https://127.0.0.1',
    'https://valid.example.in,https://10.0.0.8/path',
    'https://valid.example.in,',
  ]) {
    assert.throws(
      () => buildCorsOptions({ clientUrl: 'https://app.example.in', extraClientUrls, isProd: true }),
      /Invalid CLIENT_URLS/,
      `reject ${extraClientUrls}`,
    )
  }
})

test('origins are canonicalized and duplicate origins are returned only once', () => {
  const options = buildCorsOptions({
    clientUrl: 'HTTPS://App.Example.in/',
    extraClientUrls: 'https://app.example.in:443,https://admin.example.in/',
    isProd: true,
  })
  assert.deepEqual(options.origin, ['https://app.example.in', 'https://admin.example.in'])
  assert.equal(options.credentials, true)
})

test('development preflights allow both local frontends while production rejects localhost:3001', async () => {
  const express = require('express')
  const cors = require('cors')
  const request = require('supertest')
  const devApp = express()
  devApp.use(cors(buildCorsOptions({ clientUrl: 'http://localhost:3000', isProd: false })))

  for (const origin of ['http://localhost:3000', 'http://localhost:3001']) {
    const response = await request(devApp)
      .options('/api/schools/classes/schedule')
      .set('Origin', origin)
      .set('Access-Control-Request-Method', 'GET')
      .set('Access-Control-Request-Headers', 'authorization,content-type')
      .expect(204)
    assert.equal(response.headers['access-control-allow-origin'], origin)
    assert.equal(response.headers['access-control-allow-credentials'], 'true')
  }

  const prodApp = express()
  prodApp.use(cors(buildCorsOptions({ clientUrl: 'https://app.example.in', isProd: true })))
  const productionResponse = await request(prodApp)
    .options('/api/schools/classes/schedule')
    .set('Origin', 'http://localhost:3001')
    .set('Access-Control-Request-Method', 'GET')
    .expect(204)
  assert.equal(productionResponse.headers['access-control-allow-origin'], undefined)
})

test('cross-origin teacher audio exposes the Class 1 receipt required to advance', async () => {
  const express = require('express')
  const cors = require('cors')
  const request = require('supertest')
  const origin = 'https://app.example.in'
  const app = express()
  app.use(cors(buildCorsOptions({ clientUrl: origin, isProd: true })))
  app.post('/voice/synthesize', (_req, res) => {
    res.setHeader('X-Class1-Feedback-Receipt', 'signed-feedback-fixture')
    res.setHeader('X-Lesson-Audio-Receipt', 'signed-class2-feedback-fixture')
    res.setHeader('X-Voice-Provider', 'azure-neerja')
    res.type('audio/mpeg').send(Buffer.from('audio-fixture'))
  })

  const response = await request(app).post('/voice/synthesize').set('Origin', origin).expect(200)
  assert.equal(response.headers['access-control-allow-origin'], origin)
  assert.equal(response.headers['x-class1-feedback-receipt'], 'signed-feedback-fixture')
  assert.equal(response.headers['x-lesson-audio-receipt'], 'signed-class2-feedback-fixture')
  const readableHeaders = response.headers['access-control-expose-headers'].toLowerCase().split(',').map(header => header.trim())
  assert.ok(readableHeaders.includes('x-voice-provider'), 'browser must verify live Azure voice')
  assert.ok(readableHeaders.includes('x-lesson-audio-receipt'), 'Class 2 browser must be able to read its signed receipt')
  assert.ok(readableHeaders.includes('x-class1-feedback-receipt'), 'browser must be able to read the receipt before audio playback and completion ACK')
})
