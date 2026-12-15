import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')

test('role dashboard destinations separate school admins, teachers, and students', () => {
  const auth = read('../components/auth/auth-provider.tsx')
  const schoolLogin = read('../app/login/school/page.tsx')
  const teacherLogin = read('../app/login/teacher/page.tsx')
  const layout = read('../app/school/layout.tsx')
  assert.match(auth, /case 'SCHOOL_ADMIN':\s+return '\/school\/dashboard'/)
  assert.match(auth, /case 'TEACHER':\s+return '\/school\/teacher-dashboard'/)
  assert.match(auth, /case 'STUDENT':\s+return '\/student\/continue'/)
  assert.match(schoolLogin, /router\.replace\(homeForRole\(session\.role\)\)/)
  assert.match(teacherLogin, /router\.replace\(homeForRole\(session\.role\)\)/)
  assert.match(layout, /role === 'TEACHER' && pathname === '\/school\/dashboard'/)
  assert.match(layout, /homeForRole\(role\)/)
})

test('teacher landing page uses assigned roster APIs and exposes no administration navigation', () => {
  const dashboard = read('../app/school/teacher-dashboard/page.tsx')
  const shell = read('../components/school/school-shell.tsx')
  const students = read('../app/school/students/student-management-page.tsx')
  assert.match(dashboard, /schoolService\.getKGTeacherDashboard\(\)/)
  assert.match(dashboard, /\[1, 2, 3, 4, 5, 6\]/)
  assert.match(dashboard, /\/school\/kg-preview\/level-\$\{level\}/)
  assert.match(dashboard, /schoolService\.listStudents\(\{ limit: 100, page: 1 \}\)/)
  assert.match(dashboard, /KG-A class assignment is pending school-admin confirmation/)
  assert.match(shell, /const visibleNav = isTeacher\s*\?\s*\[/)
  assert.match(shell, /My Students/)
  assert.doesNotMatch(shell.match(/const visibleNav = isTeacher[\s\S]*?: navItems/)?.[0] || '', /Teachers|KG-A Teacher/)
  assert.match(students, /role === 'SCHOOL_ADMIN' \? <button/)
})

test('principal dashboard exposes the same staff-only KG preview links', () => {
  const dashboard = read('../app/school/dashboard/page.tsx')
  assert.match(dashboard, /!isTeacher && <section/)
  assert.match(dashboard, /\[1, 2, 3, 4, 5, 6\]/)
  assert.match(dashboard, /\/school\/kg-preview\/level-\$\{level\}/)
  assert.match(dashboard, /do not release lessons to students/)
})
