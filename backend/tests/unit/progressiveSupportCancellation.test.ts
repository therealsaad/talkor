import { AzureVoiceProvider } from '../../src/providers/voice/AzureVoiceProvider'
import { prepareProgressiveSupport, takeProgressiveSupport, cancelProgressiveSupport } from '../../src/services/progressive-support-handoff'

const scope = { studentId: 'a', schoolId: 'school', authVisitHash: 'visit', sessionId: 'turn',
  activityId: 'activity', text: 'Glad means happy.', language: 'en-IN' }

function fixture() {
  const signals: AbortSignal[] = []
  const spy = jest.spyOn(AzureVoiceProvider.prototype, 'openSupportStream').mockImplementation((_text, _language, signal) => {
    signals.push(signal!)
    return { provider: 'azure-neerja', contentType: 'application/x-ndjson',
      body: new ReadableStream<Uint8Array>({ start(c) {
        c.enqueue(new Uint8Array([1]))
        signal?.addEventListener('abort', () => { try { c.error(new Error('aborted')) } catch { /* closed */ } }, { once: true })
      } }) }
  })
  return { signals, spy }
}

afterEach(() => {
  cancelProgressiveSupport('a', 'turn')
  jest.restoreAllMocks()
})

test('authenticated cancellation reaches a claimed progressive stream and prevents successful EOF', async () => {
  const { signals, spy } = fixture()
  expect(prepareProgressiveSupport(scope)).toBe(true)
  const stream = takeProgressiveSupport(scope)
  const reader = stream.body.getReader()
  expect((await reader.read()).value).toEqual(new Uint8Array([1]))
  expect(() => takeProgressiveSupport(scope)).toThrow()
  cancelProgressiveSupport('other', 'turn')
  cancelProgressiveSupport('a', 'other')
  expect(signals[0].aborted).toBe(false)
  cancelProgressiveSupport('a', 'turn')
  expect(signals[0].aborted).toBe(true)
  await expect(reader.read()).rejects.toThrow()
  expect(spy).toHaveBeenCalledTimes(1)
  reader.releaseLock()
})

test('disconnect aborts synthesis even when no early prefetch was available', async () => {
  const { signals } = fixture()
  const abort = new AbortController()
  const stream = takeProgressiveSupport(scope, abort.signal)
  const reader = stream.body.getReader()
  abort.abort()
  await expect(reader.read()).rejects.toThrow()
  expect(signals[0].aborted).toBe(true)
  reader.releaseLock()
})

test('cancel drops an unclaimed early handoff', () => {
  const { signals } = fixture()
  expect(prepareProgressiveSupport(scope)).toBe(true)
  cancelProgressiveSupport('a', 'turn')
  expect(signals[0].aborted).toBe(true)
})
