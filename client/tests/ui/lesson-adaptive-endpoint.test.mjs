import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import { test } from 'node:test'
import ts from 'typescript'

async function load(path, globals = {}) {
  const source = await readFile(new URL(path, import.meta.url), 'utf8')
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
  const exports = {}
  vm.runInNewContext(code, { exports, ...globals }, { filename: path })
  return exports
}
const adaptive = await load('../../lib/lesson-adaptive-endpoint.ts')
const silence = await load('../../lib/silence-policy.ts')
const base = { enabled: true, experienceId: 'g01-l01', activityKey: 'class1-l01-v4-speaking', activityType: 'SPEAKING',
  conversation: false, voiceChoice: false, recovering: false }
const profile = patch => adaptive.lessonAdaptiveEndpoint({ ...base, ...patch })
const plain = value => JSON.parse(JSON.stringify(value))

test('opt-in profiles preserve open speech, full poem, recovery and all unrelated levels', () => {
  assert.deepEqual(plain(profile({})), { silenceAfterSpeechMs: 900, quickSpeechMs: 700, hesitationMs: 450 })
  assert.deepEqual(plain(profile({ activityKey: 'class1-l01-v4-poem-pair-1', conversation: true })), {
    silenceAfterSpeechMs: 1500, quickSpeechMs: 1800, hesitationMs: 600,
  })
  for (const patch of [
    { enabled: false }, { voiceChoice: true }, { recovering: true }, { conversation: true },
    { activityKey: 'class1-l01-v4-poem-full' }, { activityKey: 'class1-l01-v4-poem-pair-9' },
    { activityType: 'LISTENING' }, { experienceId: 'kg1' }, { activityKey: 'class1-l02-v1-speaking' },
    { activityKey: 'class2-l01-v1-speaking' }, { experienceId: 'g02-l01' },
  ]) assert.equal(profile(patch), undefined, JSON.stringify(patch))
  assert.ok(profile({ experienceId: 'g02-l01', activityKey: 'class2-l01-v1-speaking' }))
})

async function simulate({ options = {}, windows, maximum = 6500, baseline = 1350 }) {
  let now = 0, tick, stops = []
  let closed = false
  class Context {
    state = 'running'
    createMediaStreamSource() { return { connect() {}, disconnect() {} } }
    createAnalyser() { return { fftSize: 1024, getFloatTimeDomainData(samples) {
      samples.fill(windows.some(([start, end]) => now >= start && now < end) ? 0.10 : 0.001)
    } } }
    close() { closed = true; return Promise.resolve() }
  }
  const watcher = await load('../../lib/voice-activity.ts', {
    window: { AudioContext: Context, setInterval(fn) { tick = fn; return 1 }, clearInterval() {} },
    performance: { now: () => now },
    require: name => {
      if (name === '@/lib/silence-policy') return silence
      if (name === '@/lib/lesson-adaptive-endpoint') return adaptive
      throw Error('Unexpected module: ' + name)
    },
  })
  const cleanup = watcher.watchVoiceActivity({}, info => stops.push(info), {
    silenceMs: baseline, minimumSpeechMs: 420, noSpeechTimeoutMs: 8000,
    speechThreshold: 0.012, ...options,
  })
  for (now = 100; now <= maximum; now += 100) tick()
  cleanup()
  assert.equal(closed, true)
  assert.ok(stops.length <= 1)
  return stops[0]
}

test('sustained controlled answer saves endpoint waiting on a synthetic clock', async () => {
  const windows = [[100, 1300]]
  const original = await simulate({ windows })
  const optimized = await simulate({ windows, options: profile({}) })
  assert.equal(original.lastVoiceAt, optimized.lastVoiceAt)
  assert.equal(original.stoppedAt - optimized.stoppedAt, 400)
  assert.ok(optimized.stoppedAt - optimized.lastVoiceAt > 900)
})

test('short speech retains baseline; confirmed internal pause disables faster ending', async () => {
  for (const windows of [[[100, 500]], [[100, 1100], [1700, 3000]]]) {
    const original = await simulate({ windows })
    const optimized = await simulate({ windows, options: profile({}) })
    assert.equal(optimized.stoppedAt, original.stoppedAt)
  }
})

test('a poem pair retains extra space after an internal pause, and shorter poem turns keep baseline', async () => {
  const options = profile({ activityKey: 'class1-l01-v4-poem-pair-1' })
  for (const windows of [[[100, 1400]], [[100, 1900], [2700, 4100]]]) {
    const original = await simulate({ windows, baseline: 1900 })
    const optimized = await simulate({ windows, baseline: 1900, options })
    assert.equal(optimized.stoppedAt, original.stoppedAt)
  }
  const windows = [[100, 2700]]
  const original = await simulate({ windows, baseline: 1900 })
  const optimized = await simulate({ windows, baseline: 1900, options })
  assert.equal(original.stoppedAt - optimized.stoppedAt, 400)
})

test('voice returning at the shorter boundary is confirmed before endpoint', async () => {
  const result = await simulate({ windows: [[100, 1200], [2100, 2900]], options: profile({}) })
  assert.equal(result.lastVoiceAt, 2800)
  assert.ok(result.stoppedAt >= 4200)
})

test('no voice retains existing timeout and never becomes a successful speech observation', async () => {
  const result = await simulate({ windows: [], options: profile({}), maximum: 8500 })
  assert.equal(result.heardVoice, false)
  assert.equal(result.stoppedAt, 8100)
})
