import { warmQwen } from '../../src/services/qwen-warmup.service'
import { env } from '../../src/config/env'

describe('Qwen login warmup', () => {
  it('sends no learner data and accepts only the expected local runner', async () => {
    const fake = jest.fn(async () => ({
      ok: true, json: async () => ({ ready: true, model: 'talkora-qwen:16k', context: 16384 }),
    } as Response))
    expect(await warmQwen(fake as unknown as typeof fetch)).toBe(true)
    expect(fake).toHaveBeenCalledWith('http://127.0.0.1:8002/v1/brain/warmup',
      expect.objectContaining({ method: 'POST', redirect: 'error' }))
    const args = fake.mock.calls as unknown as [string, RequestInit][]
    expect(args[0][1].body).toBeUndefined()
    const key = env.talkoraServiceKey.trim()
    expect(args[0][1].headers).toEqual(key ? { 'X-Talkora-Service-Key': key } : {})
  })

  it('does not report an unavailable or different model as ready', async () => {
    const wrong = async () => ({ ok: true, json: async () =>
      ({ ready: true, model: 'wrong', context: 16384 }) } as Response)
    expect(await warmQwen(wrong as typeof fetch)).toBe(false)
    const failed = async () => ({ ok: false } as Response)
    expect(await warmQwen(failed as typeof fetch)).toBe(false)
  })
})
