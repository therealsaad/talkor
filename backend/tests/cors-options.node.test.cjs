const assert = require('node:assert/strict')
const { test } = require('node:test')
const { loadTS } = require('./helpers/load-ts.cjs')

const { buildCorsOptions, PREFLIGHT_MAX_AGE_SECONDS } = loadTS('config/cors-options.ts')

test('browsers are told to remember the preflight answer so repeat requests skip a round trip', () => {
  const options = buildCorsOptions({ clientUrl: 'https://app.example.in', isProd: true })
  assert.equal(options.maxAge, PREFLIGHT_MAX_AGE_SECONDS)
  assert.ok(options.maxAge >= 3600 && options.maxAge <= 86400)
})

test('allowed origins and credentials behave exactly as before', () => {
  const prod = buildCorsOptions({ clientUrl: 'https://app.example.in', extraClientUrls: ' https://a.example.in , ,https://b.example.in', isProd: true })
  assert.deepEqual(prod.origin, ['https://app.example.in', 'https://a.example.in', 'https://b.example.in'])
  assert.equal(prod.credentials, true)
  assert.deepEqual(prod.exposedHeaders, ['X-KG-Feedback-Receipt', 'X-Class1-Feedback-Receipt', 'X-Request-Id'])
  const dev = buildCorsOptions({ clientUrl: 'http://localhost:3000', isProd: false })
  assert.deepEqual(dev.origin, ['http://localhost:3000', 'http://localhost:3001'], 'development explicitly allows both local frontend ports')
  assert.ok(!buildCorsOptions({ clientUrl: 'https://x.in', isProd: true }).origin.includes('http://localhost:3000'))
  assert.ok(!buildCorsOptions({ clientUrl: 'https://x.in', isProd: true }).origin.includes('http://localhost:3001'))
})

test('development preflights allow both localhost frontend ports with credentials while production excludes them', async () => {
  const express = require('express')
  const cors = require('cors')
  const request = require('supertest')
  const devApp = express()
  devApp.use(cors(buildCorsOptions({ clientUrl: 'http://localhost:3000', isProd: false })))
  devApp.post('/api/auth/school/login', (_req, res) => res.sendStatus(200))

  for (const origin of ['http://localhost:3000', 'http://localhost:3001']) {
    const response = await request(devApp)
      .options('/api/auth/school/login')
      .set('Origin', origin)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type,authorization')
      .expect(204)
    assert.equal(response.headers['access-control-allow-origin'], origin)
    assert.equal(response.headers['access-control-allow-credentials'], 'true')
    assert.ok(response.headers['access-control-allow-methods'].includes('POST'))
  }

  const prodApp = express()
  prodApp.use(cors(buildCorsOptions({ clientUrl: 'https://app.example.in', isProd: true })))
  const blocked = await request(prodApp)
    .options('/api/auth/school/login')
    .set('Origin', 'http://localhost:3001')
    .set('Access-Control-Request-Method', 'POST')
    .expect(204)
  assert.equal(blocked.headers['access-control-allow-origin'], undefined)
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
    res.type('audio/mpeg').send(Buffer.from('audio-fixture'))
  })

  const response = await request(app).post('/voice/synthesize').set('Origin', origin).expect(200)
  assert.equal(response.headers['access-control-allow-origin'], origin)
  assert.equal(response.headers['x-class1-feedback-receipt'], 'signed-feedback-fixture')
  const readableHeaders = response.headers['access-control-expose-headers'].toLowerCase().split(',').map(header => header.trim())
  assert.ok(readableHeaders.includes('x-class1-feedback-receipt'), 'browser must be able to read the receipt before audio playback and completion ACK')
})
