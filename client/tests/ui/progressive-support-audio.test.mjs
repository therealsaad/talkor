import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import ts from 'typescript'

const source = await readFile(new URL('../../services/progressive-support-audio.ts', import.meta.url), 'utf8')
const exports = {}
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText,
  { exports, require: () => ({}), ReadableStream, TextDecoder, Uint8Array, atob })
const audio = { type: 'audio', data: Buffer.alloc(512).toString('base64') }
const viseme = { type: 'viseme', id: 4, offsetMs: 80 }
const end = { type: 'end', bytes: 512 }
const encode = items => new TextEncoder().encode(items.map(x => JSON.stringify(x) + '\n').join(''))
function stream(items) {
  const bytes = encode(items)
  return new ReadableStream({ start(c) { c.enqueue(bytes.slice(0, 5)); c.enqueue(bytes.slice(5)); c.close() } })
}
async function consume(items, onViseme = () => {}) {
  const reader = exports.decodeSupportFrames(stream(items), onViseme).getReader()
  let size = 0
  while (true) { const next = await reader.read(); if (next.done) return size; size += next.value.length }
}
test('fragmented audio frames and visemes decode only with explicit matching end', async () => {
  const seen = []
  assert.equal(await consume([viseme, audio, end], value => seen.push(value)), 512)
  assert.equal(seen[0].id, 4)
  assert.equal(seen[0].offsetMs, 80)
})
test('truncation, bad size, unknown frames and extra bytes cannot complete playback', async () => {
  for (const frames of [[audio], [audio, { ...end, bytes: 511 }], [audio, end, audio], [audio, { type: 'unknown' }, end],
    [{ ...viseme, id: 22 }, audio, end]]) await assert.rejects(consume(frames))
})
test('viseme selection follows playback clock, not arrival order, and expires stale shapes', () => {
  const events = [{ id: 7, offsetMs: 180 }, { id: 4, offsetMs: 80 }]
  assert.equal(exports.visemeAt(events, 50), null)
  assert.equal(exports.visemeAt(events, 100), 4)
  assert.equal(exports.visemeAt(events, 200), 7)
  assert.equal(exports.visemeAt(events, 900), null)
})
