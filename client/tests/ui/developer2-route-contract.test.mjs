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

test('School Admin navigation and route guard include all six modules', async () => {
  const [shell, layout] = await Promise.all([
    readFile(shellUrl, 'utf8'),
    readFile(new URL('../../app/school/layout.tsx', import.meta.url), 'utf8'),
  ])
  const adminOnlyGuard = layout.slice(
    layout.indexOf('const teacherOnAdminOnlyRoute'),
    layout.indexOf('const roleDashboardMismatch'),
  )

  for (const route of [
    '/school/academic-planner',
    '/school/classroom-allocation',
    '/school/curriculum-monitoring',
    '/school/assessment-monitoring',
    '/school/learning-intelligence',
    '/school/announcements',
  ]) {
    assert.ok(shell.includes(route), `${route} should be in School Admin navigation`)
    assert.ok(adminOnlyGuard.includes(`pathname.startsWith('${route}')`), `${route} should be guarded for School Admins`)
  }
})
