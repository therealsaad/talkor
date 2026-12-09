import { framedAzureAudio } from '../../src/providers/voice/azure-framed-audio'

async function read(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader()
  const frames: any[] = []
  try {
    while (true) {
      const next = await reader.read()
      if (next.done) return frames
      frames.push(JSON.parse(Buffer.from(next.value).toString()))
    }
  } finally { reader.releaseLock() }
}

test('SDK audio and real viseme offsets arrive before completion', async () => {
  let finish!: (result: Buffer) => void
  const rest = jest.fn()
  const body = framedAzureAudio({
    sdk: events => { events.onViseme(4, 80); events.onAudio(new Uint8Array(512)); return new Promise(resolve => { finish = resolve }) },
    rest,
  })
  const reader = body.getReader()
  expect(JSON.parse(Buffer.from((await reader.read()).value!).toString())).toEqual({ type: 'viseme', id: 4, offsetMs: 80 })
  expect(JSON.parse(Buffer.from((await reader.read()).value!).toString()).type).toBe('audio')
  finish(Buffer.alloc(512))
  expect(JSON.parse(Buffer.from((await reader.read()).value!).toString())).toEqual({ type: 'end', bytes: 512 })
  expect((await reader.read()).done).toBe(true)
  expect(rest).not.toHaveBeenCalled()
})
test('REST fallback is allowed before any SDK frame but never after partial speech', async () => {
  const rest = jest.fn(async () => new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new Uint8Array(512)); c.close() } }))
  expect((await read(framedAzureAudio({ sdk: async () => null, rest }))).map(x => x.type)).toEqual(['audio', 'end'])
  await expect(read(framedAzureAudio({ sdk: async events => { events.onAudio(new Uint8Array(512)); return null }, rest }))).rejects.toThrow()
  expect(rest).toHaveBeenCalledTimes(1)
})
test('aborted or empty provider does not send a success end marker', async () => {
  const abort = new AbortController()
  abort.abort()
  const rest = jest.fn(async () => new ReadableStream<Uint8Array>({ start(c) { c.close() } }))
  await expect(read(framedAzureAudio({ signal: abort.signal, rest }))).rejects.toThrow()
  expect(rest).not.toHaveBeenCalled()
  await expect(read(framedAzureAudio({ rest }))).rejects.toThrow()
})
