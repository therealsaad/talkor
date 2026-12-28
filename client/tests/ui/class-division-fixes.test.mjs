import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import ts from 'typescript'

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8')
const [layout, classPreview, studio, attendance, planner, attendanceMonitoring, attendanceSchema, allocation, selectionSource, reportCsvDownload, reportsPage, gradeDashboard, classesCss] =
  await Promise.all([
    read('../../app/school/layout.tsx'),
    read('../../app/school/classes/[id]/page.tsx'),
    read('../../app/school/classroom-studio/page.tsx'),
    read('../../app/school/classroom-attendance/page.tsx'),
    read('../../app/school/teaching-planner/page.tsx'),
    read('../../app/school/attendance-monitoring/page.tsx'),
    read('../../../backend/src/schemas/school-attendance-monitoring.schema.ts'),
    read('../../app/school/classroom-allocation/page.tsx'),
    read('../../lib/classroom-selection.ts'),
    read('../../components/school/report-csv-download.tsx'),
    read('../../app/school/reports/page.tsx'),
    read('../../app/school/classes/grade/[grade]/grade-dashboard.tsx'),
    read('../../app/school/classes/classes.css'),
  ])
const selectionModule = await import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(selectionSource, {
  compilerOptions: { module: ts.ModuleKind.ES2022 },
}).outputText).toString('base64')}`)

test('teacher access remains available on existing class preview routes', () => {
  assert.doesNotMatch(layout, /gradeDashboardRoute/)
  assert.match(gradeDashboard, /StaffCurriculumPreviewGuard grade=\{grade\} division=\{division\}/)
  assert.doesNotMatch(layout, /pathname\.startsWith\('\/school\/classes\/'\)/)
  assert.match(classPreview, /CurriculumExplorerPage classId=\{id\}/)
})

test('classroom selection keys uniquely encode class, division, and section', () => {
  const identities = [
    { classId: 'class-1', division: 'A', sectionName: '4A' },
    { classId: 'class-1', division: 'A', sectionName: '4B' },
    { classId: 'class-1', division: 'B', sectionName: '4A' },
  ]
  const keys = identities.map(selectionModule.classroomSelectionKey)
  assert.equal(new Set(keys).size, identities.length)
  assert.deepEqual(selectionModule.parseClassroomSelectionKey(keys[1]), identities[1])
  assert.match(studio, /classroomSelectionKey\(classroom\)/)
  assert.match(attendance, /classroomSelectionKey\(classroom\)/)
  assert.match(planner, /classroomSelectionKey\(classroom\)/)
  assert.match(planner, /parseClassroomSelectionKey\(classFilter\)/)
})

test('attendance monitoring disables broad-grade division filters and resets dependent sections', () => {
  assert.match(attendanceMonitoring, /disabled=\{!grade \|\| Number\(grade\) <= 0\}/)
  assert.match(attendanceMonitoring, /setGrade\(event\.target\.value\); setDivision\(''\); setClassId\(''\); setSectionName\(''\)/)
  assert.match(attendanceMonitoring, /setDivision\(event\.target\.value\); setSectionName\(''\)/)
  assert.match(attendanceSchema, /!value\.division \|\| \(value\.grade !== undefined && value\.grade > 0\)/)
})

test('class dashboard sends date-only attendance filters and datetime schedule filters', () => {
  assert.match(gradeDashboard, /getClassSchedule\(\{[\s\S]*?from: now\.toISOString\(\),\s*to: scheduleEnd\.toISOString\(\)/)
  assert.match(gradeDashboard, /getSchoolAttendanceOverview\(\{[\s\S]*?from: attendanceStart\.toISOString\(\)\.slice\(0, 10\),\s*to: now\.toISOString\(\)\.slice\(0, 10\)/)
  assert.match(attendanceSchema, /const dateOnly = z\.string\(\)\.regex\(\/\^\\d\{4\}-\\d\{2\}-\\d\{2\}\$\//)
})

test('classroom allocation recalculates conflicts when the selected division changes', () => {
  assert.match(allocation, /\}, \[classId, data, division, sectionName, teacherId\]\)/)
})

test('roster groups retain distinct division identities in rows and React keys', () => {
  const groups = [
    { grade: 3, className: '3A', division: 'A' },
    { grade: 3, className: '3A', division: 'B' },
  ]
  const keys = groups.map((section) =>
    `${section.grade}-${section.className || 'unsectioned'}-${section.division || 'unassigned'}`,
  )

  assert.equal(new Set(keys).size, groups.length)
  assert.match(allocation, /key=\{`\$\{section\.grade\}-\$\{section\.className \|\| 'unsectioned'\}-\$\{section\.division \|\| 'unassigned'\}`\}/)
  assert.match(allocation, /<th>Section \/ division<\/th>/)
  assert.match(allocation, /section\.className \|\| 'Unsectioned'\}\{section\.division \? ` · Division \$\{section\.division\}` : ''\}/)
})

test('classes dashboard keeps premium motion responsive and keyboard-accessible styling', () => {
  assert.match(classesCss, /\.school-class-card\.is-selected/)
  assert.match(classesCss, /classes-card-enter/)
  assert.match(classesCss, /classes-dashboard__division-list button\.is-selected/)
  assert.match(classesCss, /:focus-visible/)
  assert.match(classesCss, /@media \(max-width: 1100px\)/)
  assert.match(classesCss, /@media \(max-width: 760px\)/)
  assert.match(classesCss, /@media \(max-width: 540px\)/)
  assert.match(classesCss, /@media \(prefers-reduced-motion: reduce\)/)
  assert.doesNotMatch(classesCss, /transition:\s*all\b/)
})

test('paginated report export receives selected grade and division and sends them in its query', () => {
  assert.match(reportsPage, /<ReportCsvDownload grade=\{selectedGrade\} division=\{division \|\| undefined\} \/>/)
  assert.match(reportCsvDownload, /if \(grade !== undefined\) query\.set\('grade', String\(grade\)\)/)
  assert.match(reportCsvDownload, /if \(division\) query\.set\('division', division\)/)
  assert.match(reportCsvDownload, /\}, \[grade, division\]\)/)
})
