import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { spokenTeachingRegistry } from '../../src/curriculum/spoken-v2/teaching-registry'

const read = (path: string) => readFileSync(resolve(__dirname, '../../..', path))
const digest = (path: string) => createHash('sha256').update(read(path)).digest('hex')

it.each([1, 2, 3])('binds the disabled Class 2 review dossier to level %i', level => {
  const key = 'g02-l0' + level
  const draft = JSON.parse(read('docs/class2-release-review/' + key + '.json').toString())
  const unit = spokenTeachingRegistry.getUnit('spoken-v2-' + key)!
  expect(draft).toMatchObject({
    grade: 2, level, status: 'draft', availability: 'UPCOMING', approval: null,
    prerequisite: level === 1 ? null : 'spoken-v2-g02-l0' + (level - 1),
    reviewStatus: 'draft', sourceStatus: 'unverified', sessions: unit.prompts.length,
    settings: { experienceId: unit.levelId, spokenV2Release: unit.releaseId,
      narrationRevision: unit.publishedRevision, studentPlayable: false },
  })
  expect(digest(draft.intro)).toBe(draft.introSha256)
  expect(createHash('sha256').update(read(draft.source).toString().replace(/\r\n/g, '\n')).digest('hex')).toBe(draft.sourceSha256)
  const cards: {turns?: unknown[]}[] = JSON.parse(read(draft.source).toString())
  expect(cards).toHaveLength(draft.sessions)
  expect(cards.reduce((sum, card) => sum + (card.turns?.length ?? 1), 0)).toBe(draft.turns)
})
