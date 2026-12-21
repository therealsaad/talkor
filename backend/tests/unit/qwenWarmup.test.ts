import { warmQwen } from '../../src/services/qwen-warmup.service'
import { logger } from '../../src/utils/logger'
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
    const key = process.env.TALKORA_SERVICE_KEY || env.talkoraServiceKey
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


describe('warmup configuration and diagnostics', () => {
  const keys = ['TALKORA_SERVICE_KEY', 'TALKORA_CLASS1_AI_URL', 'TALKORA_QWEN_EXPECTED_MODEL'] as const
  const previous = keys.map(k => process.env[k])
  afterEach(() => {
    keys.forEach((k, i) => { const value = previous[i]; if (value === undefined) delete process.env[k]; else process.env[k] = value })
    jest.restoreAllMocks()
  })
  it('uses the same configured brain origin and current bridge credential, with an explicit development model', async () => {
    process.env.TALKORA_CLASS1_AI_URL = 'http://localhost:8003'
    process.env.TALKORA_SERVICE_KEY = 'synthetic-bridge-key-000000000000000'
    process.env.TALKORA_QWEN_EXPECTED_MODEL = 'qwen3:4b-instruct'
    const fake = jest.fn(async () => new Response(JSON.stringify({ready:true, model:'qwen3:4b-instruct', context:16384})))
    expect(await warmQwen(fake as unknown as typeof fetch)).toBe(true)
    expect(fake).toHaveBeenCalledWith('http://localhost:8003/v1/brain/warmup', expect.objectContaining({
      headers:{'X-Talkora-Service-Key':process.env.TALKORA_SERVICE_KEY},
    }))
  })
  it('distinguishes HTTP failure and model mismatch without logging credentials', async () => {
    const warn = jest.spyOn(logger, 'warn').mockImplementation(() => {})
    expect(await warmQwen(async () => new Response('', {status:401}))).toBe(false)
    expect(warn).toHaveBeenCalledWith('Qwen warmup rejected', {reason:'http_status',status:401})
    expect(await warmQwen(async () => new Response(JSON.stringify({ready:true,model:'wrong',context:16384})))).toBe(false)
    expect(warn).toHaveBeenCalledWith('Qwen warmup rejected', {reason:'runner_contract_mismatch',modelMatches:false,contextMatches:true})
  })
})
