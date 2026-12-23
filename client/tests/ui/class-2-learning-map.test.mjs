import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8')
const [
  map,
  gradeDashboard,
  teacherDashboard,
  studentLevels,
  previewPage,
  previewGuard,
] = await Promise.all([
  read('../../features/lessons/grades/class-02/Class2LearningMap.tsx'),
  read('../../app/school/classes/grade/[grade]/grade-dashboard.tsx'),
  read('../../app/school/teacher-dashboard/page.tsx'),
  read('../../app/student/levels/page.tsx'),
  read('../../app/school/spoken-v2/story/[id]/page.tsx'),
  read('../../features/lessons/grades/class-02/Class2StaffPreviewGuard.tsx'),
])

test('Class 2 map contains only the three implemented level titles and routes', () => {
  assert.match(map, /title: 'Greetings and Manners'/)
  assert.match(map, /title: 'My Home'/)
  assert.match(map, /title: 'Toys and Play'/)
  assert.match(map, /\/school\/spoken-v2\/story\/spoken-v2-g02-l01/)
  assert.match(map, /\/school\/spoken-v2\/story\/spoken-v2-g02-l02/)
  assert.match(map, /\/school\/spoken-v2\/story\/spoken-v2-g02-l03/)
  assert.match(map, /\/student\/greetings/)
  assert.match(map, /\/student\/my-home/)
  assert.match(map, /\/student\/toys-and-play/)
  assert.doesNotMatch(map, /Level 4|level-04|g02-l04/)
})

test('Class 2 map exposes staff preview and server-authoritative student states', () => {
  assert.match(map, /mode: Mode/)
  assert.match(map, /mode === 'staff'/)
  assert.match(map, /unit\.status === 'LOCKED'/)
  assert.match(map, /unit\.status === 'UPCOMING'/)
  assert.match(map, /unit\.status === 'COMPLETED'/)
  assert.match(map, /\(unit\.progress \?\? 0\) > 0/)
  assert.match(map, /Complete the previous level first/)
})

test('principal, teacher and student surfaces reuse the shared Class 2 map', () => {
  assert.match(gradeDashboard, /Class2LearningMap mode="staff"/)
  assert.match(gradeDashboard, /grade === 2/)
  assert.match(teacherDashboard, /class2Authorized/)
  assert.match(teacherDashboard, /Class2LearningMap mode="staff"/)
  assert.match(studentLevels, /student\?\.grade === 2 && curriculum/)
  assert.match(studentLevels, /Class2LearningMap mode="student" units=\{curriculum\.units\}/)
})

test('staff preview routes retain assignment and role guards', () => {
  assert.match(previewPage, /Class2StaffPreviewGuard/)
  assert.match(previewGuard, /teacherPortalService\.getClassrooms/)
  assert.match(previewGuard, /classroom\.grade === 2/)
  assert.match(previewGuard, /role === 'SCHOOL_ADMIN'/)
  assert.match(previewGuard, /role !== 'TEACHER'/)
})
