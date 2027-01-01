// Demo seed commands may never target Atlas, production, or the canonical
// database, even when somebody runs them from a development laptop.
export function assertDemoSeedTarget(uri: string, nodeEnv: string) {
  const localDemo = /^mongodb:\/\/(?:127\.0\.0\.1|localhost)(?::\d{1,5})?\/(?:talkora[-_]?(?:dev|demo|test|local))(?:\?directConnection=true)?$/.test(uri)
  if (!['development', 'test'].includes(nodeEnv) || !localDemo) {
    throw new Error('Demo credential seed blocked: use a disposable loopback talkora-dev, talkora-demo, talkora-test or talkora-local database.')
  }
}
