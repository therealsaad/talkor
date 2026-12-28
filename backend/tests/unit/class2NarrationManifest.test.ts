import { readFileSync } from 'node:fs'
import path from 'node:path'
import { buildClass2NarrationManifest, CLASS2_NARRATION_VOICE } from '../../src/scripts/class2-narration-manifest'

test('all twelve canonical Class 2 teacher turns use the current Priya profile and distinct private keys', () => {
  const contract = JSON.parse(readFileSync(path.resolve(__dirname, '../../../artifacts/class2-education-quality/g02-l01-contract-draft.json'), 'utf8'))
  const lines = buildClass2NarrationManifest(contract)
  expect(lines).toHaveLength(12)
  expect(new Set(lines.map(line => line.s3Key)).size).toBe(12)
  expect(lines.map(line => line.activityIds[0])).toEqual(contract.activities.map((activity: { key: string }) => activity.key))
  expect(lines[0].text.startsWith(contract.chapterIntroduction)).toBe(true)
  expect(lines.every(line => /^class-02\/level-01\/v1\/[a-z0-9-]+\.mp3$/.test(line.s3Key))).toBe(true)
  expect(CLASS2_NARRATION_VOICE.voiceId).toBe('talkora-priya-v7-female-teacher')
  for (const [index, line] of lines.entries()) {
    const activity = contract.activities[index]
    expect(line.text).toBe([index === 0 ? contract.chapterIntroduction : undefined,
      activity.teachingIntroduction, activity.listeningInput, activity.prompt].filter(Boolean).join(' '))
  }
  expect(() => buildClass2NarrationManifest({...contract, activities: []})).toThrow()
})
