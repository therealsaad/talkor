import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

test('invite teacher popup shows KG and all 10 classes without publication gating', async () => {
  const page = await readFile(new URL('../../app/school/teachers/page.tsx', import.meta.url), 'utf8')
  const css = await readFile(new URL('../../app/school/teachers/teachers.css', import.meta.url), 'utf8')
  assert.match(page, /Array\.from\(\{length:10\}/)
  assert.match(page, /KG-A/)
  assert.doesNotMatch(page, /disabled=\{!id \|\| kg\}/)
  assert.match(css, /repeat\(5,minmax\(0,1fr\)\)/)
  assert.match(css, /repeat\(2,minmax\(0,1fr\)\)/)
})
