import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import ts from 'typescript'

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8')
const [page, styles, helperSource, shell, layout, schoolRoutes, teacherController, classPreviewPage, gradeDashboard, gradeRoute, class2Page] = await Promise.all([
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
])
const helperModule = await import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(helperSource, {
  compilerOptions: { module: ts.ModuleKind.ES2022 },
}).outputText).toString('base64')}`)

test('principal sidebar has one direct All Classes link and keeps Students and KG separate', () => {
  assert.equal((shell.match(/href: '\/school\/classes'/g) || []).length, 1)
  assert.match(shell, /href: '\/school\/classes', label: 'All Classes'/)
  assert.match(shell, /href: '\/school\/students', label: 'Students'/)
  assert.match(shell, /href: '\/school\/kg-management', label: 'KG'/)
  assert.doesNotMatch(shell, /classesOpen|educator-nav-group|educator-nav-subgroup|href="\/school\/class-2-dashboard"|label: 'Class [1-9]|label: 'Division [A-D]/)
  assert.match(shell, /item\.href === '\/school\/classes' && path\.startsWith\('\/school\/class-2-dashboard'\)/)
  assert.match(layout, /pathname === '\/school\/classes'/)
})

test('All Classes shows KG and all ten class cards together with live summaries', () => {
  assert.match(page, /title="All Classes"/)
  assert.match(page, /CLASS_GRADES\.map\(\(grade\)/)
  assert.match(page, /Array\.from\(\{ length: 10 \}, \(_, index\) => index \+ 1\)/)
  assert.match(page, /11 classrooms · KG through Class 10/)
  assert.match(page, /Select Class/)
  assert.match(page, /href="\/school\/kg-management"/)
  assert.match(page, /schoolService\.getKGClass\(\)/)
  assert.match(page, /classDirectorySummaryForGrade\(data\.allocation, grade\)/)
  assert.match(page, /summary\.activeStudentCount/)
  assert.match(page, /summary\.teachers\.length/)
  assert.match(page, /classes-dashboard__class-grid/)
  assert.match(styles, /\.classes-dashboard__class-grid \{ display: grid/)
  assert.match(styles, /@media \(max-width: 760px\)/)
  assert.match(styles, /@media \(max-width: 540px\)/)
  assert.match(styles, /\.classes-dashboard__check-row \{[\s\S]*?flex-direction: column/)
  assert.doesNotMatch(page, /mockStudents|sampleStudents|fakeStudents/i)
  assert.doesNotMatch(page, /schoolService\.(?:listStudents|getLearningProgressOverview|listTeachers|getClassActivities|getSchoolAttendanceOverview|getClassSchedule)\(/)
})

test('class selection is selection-only and routes to the exact existing class dashboard', () => {
  assert.match(page, /curriculumService\.getClasses\(\)/)
  assert.match(page, /klass\.grade >= 1 && klass\.grade <= 10/)
  assert.match(page, /onClick=\{\(\) => chooseClass\(grade\)\}/)
  assert.match(page, /function chooseClass\(grade: number\)[\s\S]*?setSelectedDivision\(''\)/)
  assert.match(page, /aria-pressed=\{selected\}/)
  assert.doesNotMatch(page, /<select/)
  assert.match(page, /CLASS_DIVISIONS\.map\(\(division\)/)
  assert.match(page, /divisionSummaryForGrade\(data\.allocation, selectedGrade, division\)/)
  assert.match(page, /Not configured/)
  assert.match(page, /aria-pressed=\{selected\}/)
  assert.match(page, /Check Dashboard/)
  assert.match(page, /disabled=\{!selectedDivision\}/)
  assert.match(page, /router\.push\(`\/school\/classes\/grade\/\$\{selectedGrade\}\?division=\$\{selectedDivision\}`\)/)
  assert.match(page, /Select a different class above at any time; changing class resets the division/)
  assert.match(page, /Configure class allocations/)
  assert.match(page, /role="status"/)
  assert.match(styles, /\.classes-dashboard__division-list button\.is-selected/)
  assert.match(styles, /\.classes-dashboard__class-grid \.school-class-card\.is-selected/)
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)/)
  assert.match(gradeRoute, /if \(grade === 2\) redirect\(`\/school\/class-2-dashboard/)
  assert.match(gradeRoute, /initialDivision=\{division\}/)
  assert.match(gradeDashboard, /listStudents\(\{ grade, division: division \|\| undefined/)
  assert.match(gradeDashboard, /<Link className="grade-dashboard__back" href="\/school\/classes"/)
  assert.match(class2Page, /<Link className="class2-back-link" href="\/school\/classes"/)
})

test('division choices come from school allocation and stale or unassigned divisions stay unselected', () => {
  const allocation = {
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

  assert.deepEqual(helperModule.configuredDivisionsForGrade(allocation, 1), ['A', 'B', 'C'])
  assert.deepEqual(helperModule.classDirectorySummaryForGrade(allocation, 1), {
    activeStudentCount: 9,
    configuredDivisions: ['A', 'B', 'C'],
    teachers: allocation.teachers,
  })
  assert.equal(helperModule.divisionSummaryForGrade(allocation, 1, 'A').activeStudentCount, 3)
  assert.equal(helperModule.divisionSummaryForGrade(allocation, 1, 'A').teachers.length, 2)
  assert.equal(helperModule.divisionSummaryForGrade(allocation, 1, 'D').activeStudentCount, 0)
  assert.equal(helperModule.divisionSummaryForGrade(allocation, 1, 'D').teachers.length, 1)
  assert.deepEqual(helperModule.divisionSummaryForGrade(allocation, 3, 'D'), {
    activeStudentCount: 0,
    teachers: [],
    isConfigured: false,
  })
  assert.equal(helperModule.resolveConfiguredDivision('B', ['A', 'B']), 'B')
  assert.equal(helperModule.resolveConfiguredDivision('D', ['A', 'B']), '')
  assert.equal(helperModule.unassignedStudentCountForGrade(allocation, 1), 4)
  assert.equal(helperModule.configuredDivisionsForGrade(allocation, 2).includes('D'), true)
  assert.doesNotMatch(helperSource, /division:\s*'A'|defaultDivision/)
})

test('existing class dashboards keep roster and teacher filtering for the selected division', () => {
  assert.match(gradeDashboard, /listStudents\(\{ grade, division: division \|\| undefined, status: 'active'/)
  assert.match(gradeDashboard, /getLearningProgressOverview\(\{ grade, division: division \|\| undefined \}\)/)
  assert.match(gradeDashboard, /listTeachers\(\{ grade \}\)/)
  assert.match(gradeDashboard, /assignment\.grade === grade && \(!division \|\| !assignment\.division \|\| assignment\.division === division\)/)
  assert.match(gradeDashboard, /getClassActivities\(grade, division \|\| undefined\)/)
  assert.match(gradeDashboard, /getClassSchedule\(\{[\s\S]*?grade,[\s\S]*?division: division \|\| undefined/)
  assert.match(gradeDashboard, /\/school\/reports\?grade=\$\{grade\}\$\{division \? `&division=\$\{division\}` : ''\}/)
  assert.match(gradeDashboard, /\/school\/students\?grade=\$\{grade\}\$\{division \? `&division=\$\{division\}` : ''\}/)
  assert.match(class2Page, /loadClass2Students\(division \|\| undefined\)/)
  assert.match(class2Page, /schoolService\.getLearningProgressOverview\(\{ grade: 2, division: division \|\| undefined \}\)/)
})

test('student management, teacher preview and existing Class 2 and KG experiences remain protected', () => {
  assert.match(page, /href="\/school\/kg-management" aria-label="Select KG and open KG Management"/)
  assert.match(gradeRoute, /if \(grade === 0\) redirect\('\/school\/kg-management'\)/)
  assert.match(gradeRoute, /if \(grade === 2\) redirect\(`\/school\/class-2-dashboard\$\{division \? `\?division=\$\{division\}` : ''\}`\)/)
  assert.match(classPreviewPage, /CurriculumExplorerPage classId=\{id\}/)
  assert.match(layout, /pathname\.startsWith\('\/school\/class-2-dashboard'\)/)
  assert.match(layout, /const gradeDashboardRoute = \/\^\\\/school\\\/classes\\\/grade\\\/\\d\+\$\/\.test\(pathname\)/)
  assert.match(layout, /pathname\.startsWith\('\/school\/kg-management'\)/)
  assert.match(schoolRoutes, /router\.get\('\/classes\/schedule', authenticate, requireRole\('SCHOOL_ADMIN'\)/)
  assert.match(schoolRoutes, /router\.use\('\/classroom-allocation', authenticate, requireRole\('SCHOOL_ADMIN'\)/)
  assert.match(schoolRoutes, /router\.use\('\/attendance-monitoring', authenticate, requireRole\('SCHOOL_ADMIN'\)/)
  assert.match(teacherController, /assignedClasses: grade === undefined \? assignments : assignments\.filter/)
  assert.match(page, /schoolService\.getClassroomAllocation\(\)/)
})
