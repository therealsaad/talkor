import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

function read(relativePath) {
  return readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf8')
}

test('canonical Class 2 lesson route renders the immersive student world and contract homework', () => {
  const stage = read('../components/student/lesson/immersive-lesson-stage.tsx')
  const page = read('../app/student/lesson/[id]/page.tsx')
  const curriculum = read('../services/curriculum-service.ts')

  assert.match(stage, /Class2StudentWorld/)
  assert.match(stage, /experienceId === 'g02-l01'/)
  assert.match(page, /chapterIntroduction=\{lesson\.experienceId === 'g02-l01' \? lesson\.class2ChapterIntroduction : undefined\}/)
  assert.match(page, /localDraftAcceptance=\{lesson\.localDraftAcceptance === true\}/)
  assert.match(page, /lesson\.class2Homework\?\.length/)
  assert.match(curriculum, /class2ChapterIntroduction\?: string/)
  assert.match(curriculum, /class2Homework\?: string\[\]/)
  assert.match(curriculum, /localDraftAcceptance\?: boolean/)
})
