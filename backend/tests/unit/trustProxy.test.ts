import { createApp } from '../../src/app'

describe('TRUST_PROXY_HOPS', () => {
  afterEach(() => { delete process.env.TRUST_PROXY_HOPS })

  it('trusts no proxy by default', () => {
    expect(createApp().get('trust proxy')).toBe(false)
  })

  it('trusts only the configured number of hops', () => {
    process.env.TRUST_PROXY_HOPS = '1'
    expect(createApp().get('trust proxy')).toBe(1)
  })
})
