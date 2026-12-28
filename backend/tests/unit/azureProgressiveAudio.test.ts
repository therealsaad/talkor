import { AzureVoiceProvider } from '../../src/providers/voice/AzureVoiceProvider'

const original = process.env.AZURE_SPEECH_KEY
beforeEach(() => { process.env.AZURE_SPEECH_KEY = 'test-only' })
afterEach(() => {
  jest.restoreAllMocks()
  if (original === undefined) delete process.env.AZURE_SPEECH_KEY
  else process.env.AZURE_SPEECH_KEY = original
})

test('Azure progressive speech exposes a prefix before upstream ends and cancels unread audio', async () => {
  let upstreamCancelled = false
  let signal: AbortSignal | null | undefined
  const body = new ReadableStream<Uint8Array>({
    start(controller) { controller.enqueue(new Uint8Array(300).fill(1)) },
    cancel() { upstreamCancelled = true },
  })
  jest.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    signal = init?.signal
    return new Response(body, { headers: { 'content-type': 'audio/mpeg' } })
  })
  const abort = new AbortController()
  const stream = await new AzureVoiceProvider().synthesizeStream('A short explanation.', {
    conversation: true, progressive: true, signal: abort.signal,
  })
  const reader = stream.body.getReader()
  expect(stream.provider).toBe('azure-neerja')
  expect((await reader.read()).value?.byteLength).toBe(300)
  await reader.cancel()
  expect(upstreamCancelled).toBe(true)
  abort.abort()
  expect(signal?.aborted).toBe(true)
})

test('wrong media or truncated prefix is rejected before streaming', async () => {
  const mock = jest.spyOn(globalThis, 'fetch')
  mock.mockResolvedValueOnce(new Response('not audio', { headers: { 'content-type': 'text/html' } }))
  mock.mockResolvedValueOnce(new Response(new Uint8Array(20), { headers: { 'content-type': 'audio/mpeg' } }))
  for (let i = 0; i < 2; i++) await expect(new AzureVoiceProvider().synthesizeStream('Hello.', {
    conversation: true, progressive: true,
  })).rejects.toThrow()
})

test('midstream failure rejects the remaining read rather than claiming successful completion', async () => {
  let ctrl!: ReadableStreamDefaultController<Uint8Array>
  const body = new ReadableStream<Uint8Array>({ start(controller) {
    ctrl = controller
    controller.enqueue(new Uint8Array(300))
  } })
  jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(body, { headers: { 'content-type': 'audio/mpeg' } }))
  const result = await new AzureVoiceProvider().synthesizeStream('Hello.', { conversation: true, progressive: true })
  const reader = result.body.getReader()
  expect((await reader.read()).done).toBe(false)
  ctrl.error(new Error('upstream interrupted'))
  await expect(reader.read()).rejects.toThrow('upstream interrupted')
})
