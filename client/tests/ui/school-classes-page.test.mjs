import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import ts from 'typescript'

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8')
const [page, styles, helperSource, shell, layout, schoolRoutes, teacherController, classPreviewPage, gradeDashboard, gradeRoute, class2Page, kgPage, schoolServiceSource, apiClientSource, allocationRoutes, allocationController, allocationService] = await Promise.all([
  read('../../app/school/classes/page.tsx'),
  read('../../app/school/classes/classes.css'),
  read('../../lib/classes-dashboard.ts'),
  read('../../components/school/school-shell.tsx'),
  read('../../app/school/layout.tsx'),
  read('../../../backend/src/routes/school.routes.ts'),
  read('../../../backend/src/controllers/teacher.controller.ts'),
  read('../../app/school/classes/[id]/page.tsx'),
  read('../../app/school/classes/grade/[grade]/grade-dashboard.tsx'),
  read('../../app/school/classes/grade/[grade]/page.tsx'),
  read('../../app/school/class-2-dashboard/page.tsx'),
  read('../../app/school/kg-management/page.tsx'),
  read('../../services/school-service.ts'),
  read('../../lib/api-client.ts'),
  read('../../../backend/src/routes/classroom-allocation.routes.ts'),
  read('../../../backend/src/controllers/classroom-allocation.controller.ts'),
  read('../../../backend/src/services/classroom-allocation.service.ts'),
])
const helperModule = await import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(helperSource, {
  compilerOptions: { module: ts.ModuleKind.ES2022 },
}).outputText).toString('base64')}`)

const originalApiUrl = process.env.NEXT_PUBLIC_API_URL
process.env.NEXT_PUBLIC_API_URL = 'http://localhost:5000/api'
const transpileModule = (source) => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
}).outputText
const apiClientUrl = `data:text/javascript;base64,${Buffer.from(transpileModule(apiClientSource)).toString('base64')}`
const schoolServiceJavascript = transpileModule(schoolServiceSource)
  .replaceAll("'@/lib/api-client'", JSON.stringify(apiClientUrl))
const schoolServiceModule = await import(`data:text/javascript;base64,${Buffer.from(schoolServiceJavascript).toString('base64')}`)
if (originalApiUrl === undefined) delete process.env.NEXT_PUBLIC_API_URL
else process.env.NEXT_PUBLIC_API_URL = originalApiUrl

async function withMockedBrowser(fetchImplementation, callback) {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const previousFetch = globalThis.fetch
  const storage = {
    getItem: (key) => key === 'talkora_token' ? 'class-page-test-token' : null,
    removeItem: () => {},
  }
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: storage, sessionStorage: storage },
  })
  globalThis.fetch = fetchImplementation
  try {
    return await callback()
  } finally {
    globalThis.fetch = previousFetch
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow)
    else delete globalThis.window
  }
}

test('school navigation keeps one Classes entry and retains KG management', () => {
  assert.equal((shell.match(/href: '\/school\/classes'/g) || []).length, 1)
  assert.match(shell, /href: '\/school\/classes', label: 'All Classes'/)
  assert.match(shell, /href: '\/school\/students', label: 'Students'/)
  assert.match(shell, /href: '\/school\/kg-management', label: 'KG'/)
  assert.doesNotMatch(shell, /label: 'Class [1-9]|label: 'Division [A-D]/)
  assert.match(layout, /pathname === '\/school\/classes'/)
})

test('All Classes has a compact KG-through-Class-10 grid with real student counts only', () => {
  assert.match(page, /title="All Classes"/)
  assert.match(page, /Array\.from\(\{ length: 10 \}, \(_, index\) => index \+ 1\)/)
  assert.match(page, /href="\/school\/kg-management"/)
  assert.match(page, /schoolService\.getKGClass\(\)/)
  assert.match(page, /Class and division configuration could not be loaded/)
  assert.match(page, /Try again/)
  assert.match(page, /classDirectorySummaryForGrade\(data\.allocation, grade\)/)
  assert.match(page, /data\.allocation\.sections\.some\(\(section\) => section\.grade === grade\)/)
  assert.match(page, /classes-dashboard__workspace/)
  assert.match(page, /classes-dashboard__class-grid/)
  assert.match(styles, /grid-template-columns: minmax\(0, 1\.55fr\) minmax\(290px, \.75fr\)/)
  assert.match(styles, /school-class-card\.is-selected/)
  assert.match(styles, /@media \(max-width: 760px\)/)
  assert.match(styles, /@media \(max-width: 540px\)/)
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)/)
  assert.doesNotMatch(page, /mockStudents|sampleStudents|fakeStudents/i)
  assert.match(page, /summary\.teachers\.length/)
})

test('class configuration uses the authenticated API route and returns the page response contract', async () => {
  assert.match(schoolServiceSource, /async getClassroomAllocation\(\): Promise<ClassroomAllocationView>\s*\{\s*return apiClient\('\/schools\/classroom-allocation'\)\s*\}/)
  assert.match(apiClientSource, /process\.env\.NEXT_PUBLIC_API_URL \|\| 'http:\/\/localhost:5000\/api'/)
  assert.match(schoolRoutes, /router\.use\('\/classroom-allocation', authenticate, requireRole\('SCHOOL_ADMIN'\), classroomAllocationRoutes\)/)
  assert.match(allocationRoutes, /router\.get\('\/', ClassroomAllocationController\.overview\)/)
  assert.match(allocationController, /const \{ schoolId \} = identity\(req\)/)
  assert.match(allocationController, /ClassroomAllocationService\.overview\(schoolId\)/)
  assert.match(allocationService, /SchoolClassDivision\.find\(\{\s*schoolId:\s*schoolObjectId/)

  const classDivisions = Array.from({ length: 10 }, (_, index) =>
    ['A', 'B', 'C', 'D'].map((division) => ({ grade: index + 1, division })),
  ).flat()
  const responseData = {
    classDivisions,
    classes: Array.from({ length: 10 }, (_, index) => ({
      id: `class-${index + 1}`,
      grade: index + 1,
      name: `Class ${index + 1}`,
      sections: [],
    })),
    sections: [],
    teachers: [],
    history: [],
    note: 'KG-A is allocated separately.',
  }
  let observedRequest

  const allocation = await withMockedBrowser(async (url, options) => {
    observedRequest = { url, options }
    return new Response(JSON.stringify({ success: true, data: responseData }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }, () => schoolServiceModule.schoolService.getClassroomAllocation())

  assert.equal(observedRequest.url, 'http://localhost:5000/api/schools/classroom-allocation')
  assert.equal(observedRequest.options.method, undefined)
  assert.equal(observedRequest.options.headers['Content-Type'], 'application/json')
  assert.equal(observedRequest.options.headers.Authorization, 'Bearer class-page-test-token')
  assert.deepEqual(allocation, responseData)
  assert.deepEqual(helperModule.configuredDivisionsForGrade(allocation, 1), ['A', 'B', 'C', 'D'])
  assert.deepEqual(allocation.classes.map((klass) => klass.grade), Array.from({ length: 10 }, (_, index) => index + 1))
})

test('a genuine class-configuration API failure remains an ApiError for the page error and retry state', async () => {
  await withMockedBrowser(async () => new Response(JSON.stringify({
    success: false,
    error: { code: 'NOT_FOUND', message: 'Route not found' },
  }), {
    status: 404,
    headers: { 'content-type': 'application/json' },
  }), async () => {
    await assert.rejects(
      schoolServiceModule.schoolService.getClassroomAllocation(),
      (error) => error.name === 'ApiError' && error.status === 404 && error.message === 'Route not found',
    )
  })
  assert.match(page, /catch\(\(cause: unknown\) => \{[\s\S]*?setError\('Class and division configuration could not be loaded/)
  assert.match(page, /onClick=\{\(\) => setReload\(\(value\) => value \+ 1\)\}/)
})

test('class selection animates configured divisions and opens the exact dashboard', () => {
  assert.match(page, /onClick=\{\(\) => chooseClass\(grade\)\}/)
  assert.match(page, /function chooseClass\(grade: number\)[\s\S]*?setSelectedDivision\(''\)/)
  assert.match(page, /aria-pressed=\{selected\}/)
  assert.match(page, /configuredDivisions\.map\(\(division\)/)
  assert.doesNotMatch(page, /CLASS_DIVISIONS\.map\(\(division\)/)
  assert.match(page, /divisionSummaryForGrade\(data\.allocation, selectedGrade, division\)/)
  assert.match(page, /Only divisions configured for this class are shown/)
  assert.match(page, /Division configuration is unavailable/)
  assert.doesNotMatch(page, /No divisions are configured/)
  assert.match(page, /aria-pressed=\{selected\}/)
  assert.match(page, /View Class/)
  assert.match(page, /disabled=\{!activeDivision\}/)
  assert.match(page, /router\.push\(`\/school\/classes\/grade\/\$\{selectedGrade\}\?division=\$\{activeDivision\}`\)/)
  assert.match(page, /Division configuration is unavailable/)
  assert.match(page, /Try again/)
  assert.match(styles, /animation: classes-panel-enter 260ms ease-out both/)
  assert.match(styles, /@keyframes classes-panel-enter/)
  assert.match(gradeRoute, /initialDivision=\{division\}/)
  assert.match(gradeRoute, /if \(divisionValue !== undefined && !isDivision\) notFound\(\)/)
  assert.match(gradeRoute, /Array\.isArray\(divisionParam\) && divisionParam\.length !== 1/)
  assert.doesNotMatch(gradeRoute, /grade === 2\).*redirect/)
  assert.match(class2Page, /redirect\(`\/school\/classes\/grade\/2/)
})

test('configured divisions derive from school allocation and unassigned students stay separate', () => {
  const allocation = {
    classDivisions: Array.from({ length: 10 }, (_, index) =>
      ['A', 'B', 'C', 'D'].map((division) => ({ grade: index + 1, division })),
    ).flat(),
    sections: [
      { grade: 1, division: 'B', activeStudentCount: 2 },
      { grade: 1, division: 'A', activeStudentCount: 3 },
      { grade: 1, division: null, activeStudentCount: 4 },
      { grade: 2, division: 'D', activeStudentCount: 1 },
    ],
    teachers: [{
      id: 'teacher-1',
      name: 'Teacher One',
      assignedClasses: [
        { grade: 1, division: 'C' },
        { grade: 1, division: 'A' },
        { grade: 2, division: 'A' },
      ],
    }, {
      id: 'teacher-2',
      name: 'Teacher Two',
      assignedClasses: [{ grade: 1, division: null }],
    }],
  }

  assert.deepEqual(helperModule.configuredDivisionsForGrade(allocation, 1), ['A', 'B', 'C', 'D'])
  assert.deepEqual(helperModule.classDirectorySummaryForGrade(allocation, 1), {
    activeStudentCount: 9,
    configuredDivisions: ['A', 'B', 'C', 'D'],
    teachers: allocation.teachers,
  })
  assert.equal(helperModule.divisionSummaryForGrade(allocation, 1, 'A').activeStudentCount, 3)
  assert.equal(helperModule.divisionSummaryForGrade(allocation, 1, 'A').teachers.length, 2)
  assert.equal(helperModule.divisionSummaryForGrade(allocation, 1, 'D').activeStudentCount, 0)
  assert.equal(helperModule.divisionSummaryForGrade(allocation, 1, 'D').teachers.length, 1)
  assert.deepEqual(helperModule.divisionSummaryForGrade(allocation, 3, 'D'), {
    activeStudentCount: 0,
    teachers: [],
    isConfigured: true,
  })
  assert.deepEqual(helperModule.configuredDivisionsForGrade({ ...allocation, classDivisions: [] }, 1), [])
  assert.equal(helperModule.resolveConfiguredDivision('B', ['A', 'B']), 'B')
  assert.equal(helperModule.resolveConfiguredDivision('D', ['A', 'B']), '')
  assert.equal(helperModule.unassignedStudentCountForGrade(allocation, 1), 4)
  assert.equal(helperModule.configuredDivisionsForGrade(allocation, 2).includes('D'), true)
  assert.equal(allocation.classDivisions.length, 40)
  assert.doesNotMatch(helperSource, /division:\s*'A'|defaultDivision/)
})

test('class dashboard uses live division-filtered roster, assignment, activity and academic APIs', () => {
  assert.match(gradeDashboard, /listStudents\(\{[\s\S]*?grade,[\s\S]*?division,[\s\S]*?status: 'active'/)
  assert.match(gradeDashboard, /getLearningProgressOverview\(query\)/)
  assert.match(gradeDashboard, /listTeachers\(\{ grade \}\)/)
  assert.match(gradeDashboard, /assignment\.grade === grade && \(!division \|\| !assignment\.division \|\| assignment\.division === division\)/)
  assert.match(gradeDashboard, /getClassActivities\(grade, division\)/)
  assert.match(gradeDashboard, /getClassSchedule\(\{[\s\S]*?from: now\.toISOString\(\)/)
  assert.match(gradeDashboard, /getSchoolAttendanceOverview\(\{[\s\S]*?from: attendanceStart\.toISOString\(\)/)
  assert.match(gradeDashboard, /aria-label="Class dashboard sections"/)
  assert.match(gradeDashboard, /Student ID/)
  assert.match(gradeDashboard, /grade-dashboard__table-wrap/)
  assert.match(gradeDashboard, /aria-label="Next students"/)
  assert.match(gradeDashboard, /Back to All Classes/)
  assert.match(gradeDashboard, /aria-label="Class dashboard sections"/)
  assert.match(gradeDashboard, /Assigned teachers/)
  assert.match(gradeDashboard, /Attendance summary/)
  assert.match(gradeDashboard, /Timetable & teaching plans/)
  assert.match(gradeDashboard, /Curriculum & subjects/)
  assert.doesNotMatch(gradeDashboard, /mockStudents|sampleStudents|fakeStudents/i)
})

test('KG management and school-only API permissions remain unchanged', () => {
  assert.match(page, /aria-label="Open KG Management"/)
  assert.match(kgPage, /<SchoolShell title="KG Class"/)
  assert.match(kgPage, /getKGClass\(\)/)
  assert.match(kgPage, /KG-A assignment/)
  assert.match(kgPage, /KG-A roster/)
  assert.match(kgPage, /schoolService\.previewKGARosterMigration/)
  assert.match(kgPage, /schoolService\.assignKGTeacher/)
  assert.match(kgPage, /schoolService\.inviteKGTeacher/)
  assert.match(gradeRoute, /if \(grade === 0\) redirect\('\/school\/kg-management'\)/)
  assert.match(schoolRoutes, /router\.get\('\/classes\/schedule', authenticate, requireRole\('SCHOOL_ADMIN'/)
  assert.match(schoolRoutes, /router\.use\('\/classroom-allocation', authenticate, requireRole\('SCHOOL_ADMIN'\)/)
  assert.match(schoolRoutes, /router\.use\('\/attendance-monitoring', authenticate, requireRole\('SCHOOL_ADMIN'\)/)
  assert.match(teacherController, /assignedClasses: grade === undefined \? assignments : assignments\.filter/)
  assert.match(layout, /pathname\.startsWith\('\/school\/class-2-dashboard'\)/)
})
