import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import ts from 'typescript'

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8')
const [
  map,
  gradeDashboard,
  teacherDashboard,
  studentLevels,
  previewPage,
  previewGuard,
  staffGuard,
  previewRegistry,
  levelMap,
  kgLayout,
] = await Promise.all([
  read('../../features/lessons/grades/class-02/Class2LearningMap.tsx'),
  read('../../app/school/classes/grade/[grade]/grade-dashboard.tsx'),
  read('../../app/school/teacher-dashboard/page.tsx'),
  read('../../app/student/levels/page.tsx'),
  read('../../app/school/spoken-v2/story/[id]/page.tsx'),
  read('../../features/lessons/grades/class-02/Class2StaffPreviewGuard.tsx'),
  read('../../features/lessons/StaffCurriculumPreviewGuard.tsx'),
  read('../../features/lessons/grade-preview-registry.ts'),
  read('../../features/lessons/GradeCurriculumLevels.tsx'),
  read('../../app/school/kg-preview/layout.tsx'),
])
const registryJavascript = ts.transpileModule(previewRegistry, {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
}).outputText
const registry = await import(`data:text/javascript;base64,${Buffer.from(registryJavascript).toString('base64')}`)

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
  assert.match(map, /Complete Previous Level/)
  assert.match(map, /mode=replay/)
  assert.match(map, /'Replay Lesson'/)
  assert.match(map, /'Continue Learning'/)
  assert.match(map, /return 'Current'/)
})

test('Class 2 lesson experiences expose the shared map and pass completed replays through isolated endpoints', async () => {
  const [greetings, home, toys, voice, studentRoutes, progress, homePractice] = await Promise.all([
    read('../../features/lessons/grades/class-02/level-01/GreetingsPreview.tsx'),
    read('../../features/lessons/grades/class-02/ClassTwoLesson.tsx'),
    read('../../app/student/toys-and-play/page.tsx'),
    read('../../features/lessons/use-story-voice.ts'),
    read('../../../backend/src/routes/spoken-v2-student.routes.ts'),
    read('../../../backend/src/models/Progress.ts'),
    read('../../../backend/src/services/class-two-practice.ts'),
  ])
  assert.match(greetings, /href="\/student\/levels">Learning Map/)
  assert.match(greetings, /replay&&last&&correct/)
  assert.match(home, /href="\/student\/levels">Learning Map/)
  assert.match(home, /replay&&last&&phase==='feedback'/)
  assert.match(toys, /\/spoken-v2-student\/replay\/toys\//)
  assert.match(voice, /studentEndpoint\+\(replay\?'/)
  assert.match(studentRoutes, /replayRouter\.post\('\/greetings\/start'/)
  assert.match(studentRoutes, /replayRouter\.post\('\/'\+name\+'\/start'/)
  assert.match(progress, /homeReplay:/)
  assert.match(progress, /toysReplay:/)
  assert.match(progress, /greetingsReplay:/)
  assert.match(homePractice, /replayOnly\s*\? \['completed'\]/)
  assert.match(homePractice, /if\(!replayOnly&&state\?\.watched/)
})

test('shared grade dashboards show ordered levels and grade-specific staff previews', () => {
  assert.match(gradeDashboard, /GradeCurriculumLevels grade=\{grade\} division=\{division\}/)
  assert.match(gradeDashboard, /StaffCurriculumPreviewGuard grade=\{grade\} division=\{division\}/)
  assert.match(levelMap, /const levelCount = grade === 0 \? 6 : 10/)
  assert.match(levelMap, /Not available for preview/)
  assert.match(kgLayout, /StaffCurriculumPreviewGuard grade=\{0\}/)
  assert.equal(registry.STAFF_PREVIEW_LEVELS.filter((level) => level.grade === 0).length, 6)
  assert.equal(registry.STAFF_PREVIEW_LEVELS.filter((level) => level.grade === 1).length, 2)
  assert.equal(registry.STAFF_PREVIEW_LEVELS.filter((level) => level.grade === 2).length, 3)
  assert.equal(registry.STAFF_PREVIEW_LEVELS.filter((level) => level.grade === 4).length, 2)
  assert.equal(registry.getStaffPreviewLevel(1, 1).href, '/school/spoken-v2/story/spoken-v2-g01-l01')
  assert.equal(registry.getStaffPreviewLevel(2, 1).href, '/school/spoken-v2/story/spoken-v2-g02-l01')
  assert.equal(registry.getStaffPreviewLevel(4, 1).href, '/school/spoken-v2/story/spoken-v2-g04-l01')
  assert.equal(registry.getStaffPreviewLevel(3, 1), undefined)
  assert.equal(registry.getStaffPreviewLevel(4, 2).href, '/school/spoken-v2/story/spoken-v2-g04-l02')
  assert.equal(registry.getStaffPreviewLevel(4, 3), undefined)
})

test('principal, teacher and student surfaces retain their grade-specific learning routes', () => {
  assert.match(teacherDashboard, /class2Authorized/)
  assert.match(teacherDashboard, /Open curriculum previews/)
  assert.match(teacherDashboard, /\/school\/classes\/grade\/\$\{group\.grade\}/)
  assert.match(teacherDashboard, /Class2LearningMap mode="staff"/)
  assert.match(teacherDashboard, /role === 'SCHOOL_ADMIN'/)
  assert.match(studentLevels, /student\?\.grade === 2 && curriculum/)
  assert.match(studentLevels, /Class2LearningMap mode="student" units=\{curriculum\.units\}/)
})

test('staff preview routes check grade, division and role before opening lessons', () => {
  assert.match(previewPage, /Class2StaffPreviewGuard/)
  assert.match(previewPage, /getStaffPreviewByStoryId\(id\)/)
  assert.match(previewPage, /StaffCurriculumPreviewGuard grade=\{preview\.grade\} division=\{division\}/)
  assert.match(previewGuard, /StaffCurriculumPreviewGuard grade=\{2\} division=\{division\}/)
  assert.match(staffGuard, /teacherPortalService\.getClassrooms/)
  assert.match(staffGuard, /classroom\.grade === grade/)
  assert.match(staffGuard, /classroom\.division === division/)
  assert.match(staffGuard, /role === 'SCHOOL_ADMIN'/)
  assert.match(staffGuard, /role !== 'TEACHER'/)
})
