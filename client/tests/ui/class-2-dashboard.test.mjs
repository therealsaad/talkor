import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8')
const [legacyRoute, gradeDashboard, gradeRoute, layout, shell, kgPage, kgStyles, schoolService] = await Promise.all([
  read('../../app/school/class-2-dashboard/page.tsx'),
  read('../../app/school/classes/grade/[grade]/grade-dashboard.tsx'),
  read('../../app/school/classes/grade/[grade]/page.tsx'),
  read('../../app/school/layout.tsx'),
  read('../../components/school/school-shell.tsx'),
  read('../../app/school/kg-management/page.tsx'),
  read('../../app/school/kg-management/kg-management.css'),
  read('../../services/school-service.ts'),
])
const dashboardStyles = await read('../../app/school/classes/grade/[grade]/grade-dashboard.css')

test('legacy Class 2 URLs preserve valid divisions and open the shared class dashboard', () => {
  assert.match(legacyRoute, /redirect\(`\/school\/classes\/grade\/2/)
  assert.match(legacyRoute, /divisionValue === 'A'[\s\S]*divisionValue === 'D'/)
  assert.match(gradeRoute, /initialDivision=\{division\}/)
  assert.doesNotMatch(gradeRoute, /grade === 2.*redirect/)
})

test('shared class dashboard uses live filtered APIs and exposes a full roster', () => {
  assert.match(gradeDashboard, /listStudents\(\{[\s\S]*?grade,[\s\S]*?division,[\s\S]*?status: 'active'/)
  assert.match(gradeDashboard, /getLearningProgressOverview\(query\)/)
  assert.match(gradeDashboard, /getClassActivities\(grade, division\)/)
  assert.match(gradeDashboard, /getClassSchedule\(/)
  assert.match(gradeDashboard, /getSchoolAttendanceOverview\(/)
  assert.match(gradeDashboard, /studentCode \|\| student\.id/)
  assert.match(gradeDashboard, /rosterPage/)
  assert.match(gradeDashboard, /assignedTeachersFor\(teacher, grade, division\)/)
  assert.match(gradeDashboard, /recentCompletions/)
  assert.match(gradeDashboard, /Attendance summary/)
  assert.match(schoolService, /async listTeachers\(params\?: \{ grade\?: number \}\): Promise<TeacherListItem\[\]>/)
})

test('school navigation contains one classes item and administrator route checks stay in place', () => {
  assert.equal((shell.match(/href: '\/school\/classes'/g) || []).length, 1)
  assert.match(shell, /href: '\/school\/classes', label: 'All Classes'/)
  assert.match(shell, /item\.href === '\/school\/classes' && path\.startsWith\('\/school\/class-2-dashboard'\)/)
  assert.match(shell, /href: '\/school\/kg-management', label: 'KG'/)
  assert.match(layout, /pathname\.startsWith\('\/school\/class-2-dashboard'\)/)
  assert.match(layout, /role === 'TEACHER' && \(/)
  assert.match(layout, /pathname === '\/school\/classes'/)
})

test('KG management retains its live roster, teacher assignment, migration and audit tools', () => {
  assert.match(kgPage, /<SchoolShell title="KG Class"/)
  assert.match(kgPage, /getKGClass\(\)/)
  assert.match(kgPage, /KG-A assignment/)
  assert.match(kgPage, /KG-A roster/)
  assert.match(kgPage, /Invite a dedicated KG teacher/)
  assert.match(kgPage, /previewKGARosterMigration/)
  assert.match(kgPage, /assignKGTeacher/)
  assert.match(kgPage, /reconcileKGAAuditEvents/)
  assert.match(kgPage, /inviteKGTeacher/)
  assert.match(kgPage, /role="alert"/)
  assert.match(kgPage, /role="status"/)
  assert.match(kgStyles, /@media \(max-width: 700px\)/)
  assert.match(kgStyles, /overflow-x: auto/)
})

test('shared class dashboard supports responsive tables and reduced motion', () => {
  assert.match(dashboardStyles, /overflow-x: auto/)
  assert.match(dashboardStyles, /@media \(max-width: 900px\)/)
  assert.match(dashboardStyles, /@media \(max-width: 650px\)/)
  assert.match(dashboardStyles, /@media \(max-width: 420px\)/)
  assert.match(dashboardStyles, /@media \(prefers-reduced-motion: reduce\)/)
  assert.match(dashboardStyles, /:focus-visible/)
})
