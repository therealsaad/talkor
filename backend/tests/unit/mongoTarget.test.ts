import { assertLegacySeedTarget, resolveMongoTarget, TALKORA_ATLAS_HOST } from '../../src/config/mongo-target'

const atlas = `mongodb+srv://synthetic:fixture@${TALKORA_ATLAS_HOST}`
const local = 'mongodb://127.0.0.1:27017/talkora-test'

describe('single production MongoDB target', () => {
  test.each(['production', 'development', 'test'])('binds the verified Atlas URI in %s', (mode) => {
    expect(resolveMongoTarget(atlas + '/test?authSource=admin', mode, 'test')).toEqual({
      databaseName: 'test', canonicalAtlas: true, explicitPath: true,
    })
    expect(resolveMongoTarget(atlas + '/?retryWrites=true', mode)).toEqual({
      databaseName: 'test', canonicalAtlas: true, explicitPath: false,
    })
  })
  test.each([
    atlas + '/talkora',
    atlas + '/test/another',
    atlas + '/test#other',
    atlas + '/test?dbName=talkora',
    'mongodb+srv://other.mongodb.net/test',
    'mongodb+srv://cluster0.hbprth3.mongodb.net/test',
    'mongodb://127.0.0.1:27017/test',
    'not-a-mongo-uri',
  ])('rejects an unsafe production target', (uri) => {
    expect(() => resolveMongoTarget(uri, 'production')).toThrow()
  })
  test('rejects incorrect Atlas target even in development and honors explicit database selection', () => {
    expect(() => resolveMongoTarget(atlas + '/talkora', 'development')).toThrow(/target mismatch/)
    expect(() => resolveMongoTarget(atlas, 'development', 'talkora')).toThrow(/conflicts/)
    expect(() => resolveMongoTarget('mongodb://localhost:27017/', 'development')).toThrow(/explicit/)
    expect(resolveMongoTarget(local, 'test')).toEqual({
      databaseName: 'talkora-test', canonicalAtlas: false, explicitPath: true,
    })
  })
  test('legacy seed cannot write any real Atlas data or run without local acknowledgement', () => {
    expect(() => assertLegacySeedTarget(atlas + '/test', 'production', true)).toThrow()
    expect(() => assertLegacySeedTarget(atlas + '/test', 'development', true)).toThrow()
    expect(() => assertLegacySeedTarget(local, 'development', false)).toThrow()
    expect(() => assertLegacySeedTarget('mongodb://127.0.0.1:27017/test', 'development', true)).toThrow()
    expect(() => assertLegacySeedTarget(local, 'development', true)).not.toThrow()
  })
  test('configuration errors omit credentials', () => {
    expect(() => resolveMongoTarget(atlas + '/talkora', 'production')).toThrow('MongoDB target mismatch: the verified Atlas cluster must use /test')
  })
})
