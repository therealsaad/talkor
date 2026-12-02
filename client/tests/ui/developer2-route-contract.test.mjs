import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const backendRoot = new URL('../../../backend/src/', import.meta.url)
const shellUrl = new URL('../../components/school/school-shell.tsx', import.meta.url)

test('Developer 2 routes are registered in the central backend registry', async () => {
  const index = await readFile(new URL('routes/index.ts', backendRoot), 'utf8')
  for (const mount of [
    '/school/evaluation',
    '/school/learning-intelligence',
    '/school/announcements',
    '/teacher/announcements',
  ]) {
    assert.match(index, new RegExp(mount))
  }
})

test('School Admin navigation includes all three active modules', async () => {
  const shell = await readFile(shellUrl, 'utf8')
  for (const route of [
    '/school/assessment-monitoring',
    '/school/learning-intelligence',
    '/school/announcements',
  ]) {
    assert.match(shell, new RegExp(route.replace(/\//g, '\\/')))
  }
})
