import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import ts from 'typescript'

const source = await readFile(new URL('../../services/progressive-azure-audio.ts', import.meta.url), 'utf8')
const tick = () => new Promise(resolve => setImmediate(resolve))
function fixture() {
  let media, bodyController, cancelled = false, current = true, speaking = false
  class Source extends EventTarget {
    appendBuffer(bytes) { assert.ok(bytes.byteLength); queueMicrotask(() => this.dispatchEvent(new Event('updateend'))) }
  }
  class Media extends EventTarget {
    static isTypeSupported(type) { return type === 'audio/mpeg' }
    constructor() { super(); media = this }
    addSourceBuffer() { return new Source() }
    endOfStream() { this.ended = true }
  }
  class Audio extends EventTarget {
    value = ''; paused = true; volume = 1; muted = false
    get src() { return this.value }
    set src(value) { this.value = value; queueMicrotask(() => media.dispatchEvent(new Event('sourceopen'))) }
    play() { this.paused = false; return Promise.resolve() }
    pause() { this.paused = true }
    removeAttribute() { this.value = '' }
  }
  const exports = {}
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
    exports, MediaSource: Media, AbortController, Uint8Array, setTimeout, clearTimeout,
    URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} },
  })
  const audio = new Audio(), abort = new AbortController()
  const body = new ReadableStream({ start(controller) { bodyController = controller },
    cancel() { cancelled = true } })
  const playing = exports.playProgressiveAzure({ audio, body, signal: abort.signal,
    isCurrent: () => current, onSpeaking: () => { speaking = true } })
  return { audio, abort, playing, get media() { return media }, get cancelled() { return cancelled },
    get speaking() { return speaking }, enqueue: () => bodyController.enqueue(new Uint8Array(300)),
    close: () => bodyController.close(), stale: () => { current = false }, supports: exports.supportsProgressiveAzure }
}

test('first bytes can play before Azure closes; only a complete end counts as spoken', async () => {
  const f = fixture()
  assert.equal(f.supports('audio/mpeg'), true)
  assert.equal(f.supports('audio/wav'), false)
  f.enqueue(); await tick()
  assert.equal(f.speaking, true)
  assert.equal(f.media.ended, undefined)
  f.close(); await tick()
  assert.equal(f.media.ended, true)
  f.audio.dispatchEvent(new Event('ended'))
  assert.equal(await f.playing, 'spoken')
})

for (const outcome of ['abort', 'early-ended', 'stale']) test(outcome + ' cannot claim spoken progress', async () => {
  const f = fixture()
  f.enqueue(); await tick()
  if (outcome === 'abort') f.abort.abort()
  else if (outcome === 'stale') { f.stale(); f.close() }
  else f.audio.dispatchEvent(new Event('ended'))
  assert.equal(await f.playing, 'unavailable')
  assert.equal(f.audio.paused, true)
})
