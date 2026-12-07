import { buildPriyaCurriculumManifest } from '../../src/scripts/priya-curriculum-manifest'
import { CLASS2_NARRATION_VOICE } from '../../src/scripts/class2-narration-manifest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const input = { grade: 0, level: 1, version: 'v2', source: 'authored-curriculum',
  language: 'en-IN', lines: [{ id: 'intro', text: 'An original teaching line.', activityIds: ['intro'] }] }

test.each(Array.from({ length: 110 }, (_, i) => [Math.floor(i / 10), i % 10 + 1]))(
  'grade %i level %i has Priya-only versioned authoring identity', (grade, level) => {
    const pack = buildPriyaCurriculumManifest({ ...input, grade, level })
    expect(pack.lines[0].voicePreset).toBe(CLASS2_NARRATION_VOICE.id)
    expect(pack.lines[0].kind).toBe('curriculum_static')
    expect(pack.lines[0].s3Key).toBe(grade === 0 ? `kg/level-${level}/miss-julie/v2/intro.mp3`
      : `class-${String(grade).padStart(2, '0')}/level-${String(level).padStart(2, '0')}/v2/intro.mp3`)
  })

test.each([{ grade: 11 }, { level: 0 }, { source: 'qwen' }, { language: 'hi-IN' },
  { provider: 'azure' }, { version: '../v2' }, { lines: [...input.lines, ...input.lines] },
  { lines: [{ ...input.lines[0], id: '../secret' }] }])('rejects invalid or non-Priya authoring inputs %j', patch => {
  expect(() => buildPriyaCurriculumManifest({ ...input, ...patch })).toThrow()
})

test('legacy Azure batch is report only; no new Azure prerecorded S3 writes', () => {
  const read = (file: string) => readFileSync(resolve(__dirname, '../../src', file), 'utf8')
  expect(read('services/kg-azure-narration.service.ts')).not.toContain('S3Service.putAudio')
  expect(read('scripts/prewarm-kg-azure-audio.ts')).toContain('Azure prerecorded batches are retired')
  expect(read('scripts/generate-class1-first-day-voices.ts')).not.toContain('AzureVoiceProvider')
  expect(read('scripts/upload-class1-first-day-voices.ts')).toContain("line.source !== 'python-8001'")
})
