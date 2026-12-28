import { assertClass2LocalSeedTarget } from '../../src/seed/class2-local-guard'

describe('Class 2 local seed isolation', () => {
  test('accepts only the explicit disposable loopback target in development', () => {
    expect(() => assertClass2LocalSeedTarget('mongodb://127.0.0.1:27018/talkora_class2_draft', 'development')).not.toThrow()
  })
  test.each([
    ['mongodb+srv://example.mongodb.net/talkora_class2_draft', 'development'],
    ['mongodb://example.com:27018/talkora_class2_draft', 'development'],
    ['mongodb://127.0.0.1:27017/talkora_class2_draft', 'development'],
    ['mongodb://127.0.0.1:27018/production', 'development'],
    ['mongodb://127.0.0.1:27018/talkora_class2_draft?replicaSet=remote', 'development'],
    ['mongodb://127.0.0.1:27018/talkora_class2_draft', 'production'],
  ])('rejects unsafe target %s (%s) before connecting', (uri, mode) => {
    expect(() => assertClass2LocalSeedTarget(uri, mode)).toThrow()
  })
})
