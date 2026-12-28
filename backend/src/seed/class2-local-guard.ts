export function assertClass2LocalSeedTarget(uri: string | undefined, mode: string | undefined): void {
  if (mode !== 'development' || uri !== 'mongodb://127.0.0.1:27018/talkora_class2_draft') {
    throw new Error('Class 2 seeding requires development and the exact disposable 127.0.0.1:27018/talkora_class2_draft target')
  }
}
