import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8')
const [page, styles, studentPage, insights, insightsStyles, service, shell, layout, schoolRoutes, teacherController, classPreviewPage] = await Promise.all([
  read('../../app/school/classes/page.tsx'),
  read('../../app/school/classes/classes.css'),
  read('../../app/school/students/student-management-page.tsx'),
  read('../../components/school/class-management-insights.tsx'),
  read('../../components/school/class-management-insights.css'),
  read('../../services/school-service.ts'),
  read('../../components/school/school-shell.tsx'),
  read('../../app/school/layout.tsx'),
  read('../../../backend/src/routes/school.routes.ts'),
  read('../../../backend/src/controllers/teacher.controller.ts'),
  read('../../app/school/classes/[id]/page.tsx'),
])

test('All Classes overview uses live counts, assignments, analytics, and grade-scoped activity APIs', () => {
  assert.match(page, /curriculumService\.getClasses\(\)/)
  assert.match(page, /schoolService\.getClassRosterSummary\(\)/)
  assert.match(page, /schoolService\.getLearningProgressOverview\(\)/)
  assert.match(page, /schoolService\.getAnalytics\(\)/)
  assert.match(page, /schoolService\.listTeachers\(\)/)
  assert.match(page, /schoolService\.listTeachers\(\{ grade: 0 \}\)/)
  assert.match(page, /getClassActivities\(klass\.grade\)/)
  assert.match(page, /const CLASS_SELECTOR_GRADES = Array\.from\(\{ length: 11 \}, \(_, grade\) => grade\)/)
  assert.match(page, /CLASS_SELECTOR_GRADES\.map\(\(grade\)/)
  assert.match(page, /gradeLabel\(grade\)/)
  assert.match(page, /selectedGrade === 'all' \|\| klass\.grade === selectedGrade/)
  assert.match(page, /data\.rosterSummary\.totalStudents/)
  assert.match(page, /uniqueVerifiedLevelCompletions/)
  assert.match(page, /avgAccuracy/)
  assert.match(page, /assignedTeachersFor\(teacher, klass\.grade\)/)
  assert.match(page, /function classHref\(grade: number\)/)
  assert.match(page, /grade === 0\) return '\/school\/kg-management'/)
  assert.match(page, /grade === 2\) return '\/school\/class-2-dashboard'/)
  assert.match(page, /\/school\/students\?grade=\$\{grade\}/)
  assert.match(page, /href=\{`\/school\/classes\/\$\{encodeURIComponent\(klass\.id\)\}`\}/)
  assert.match(classPreviewPage, /CurriculumExplorerPage classId=\{id\}/)
  assert.doesNotMatch(page, /mockClasses|sampleClasses|fakeClasses|mockStudents|fakeStudents/i)
})

test('All Classes selector, search, empty/error states, and honest attendance availability are present', () => {
  assert.match(page, /aria-label="Select class"/)
  assert.match(page, /option value="all">All Classes/)
  assert.match(page, /aria-label="Search classes"/)
  assert.match(page, /selectedGrade === 'all'/)
  assert.match(page, /No matching classes/)
  assert.match(page, /data\.classes\.length === 0/)
  assert.match(page, /role="alert"/)
  assert.match(page, /Try again/)
  assert.match(page, /Attendance not tracked/)
  assert.match(page, /data\.rosterSummary\.classes\.find/)
  assert.match(page, /Class reports/)
  assert.match(page, /View class/)
})

test('Individual roster views lock the selected grade and fetch class-scoped information', () => {
  assert.match(studentPage, /initialGradeFilter/)
  assert.match(studentPage, /gradeFilterLocked/)
  assert.match(studentPage, /schoolService\.listStudents\(\{[\s\S]*?grade: gradeFilter/)
  assert.match(studentPage, /schoolService\.listTeachers\(\{ grade: initialGradeFilter \}\)/)
  assert.match(studentPage, /grade: gradeFilter, className: gradeFilter === 0 \? 'KG-A'/)
  assert.match(studentPage, /<ClassManagementInsights key=\{gradeFilter\} grade=\{gradeFilter\} \/>/)
  assert.match(studentPage, /grade: initialGradeFilter \?\? editGrade/)
  assert.match(insights, /getLearningProgressOverview\(\{ grade \}\)/)
  assert.match(insights, /getAnalytics\(\{ grade \}\)/)
  assert.match(insights, /listTeachers\(\{ grade \}\)/)
  assert.match(insights, /getClassActivities\(grade\)/)
  assert.match(insights, /\/school\/reports\?grade=\$\{grade\}/)
  assert.match(insights, /Attendance is not available/)
  assert.match(insightsStyles, /@media \(max-width: 760px\)/)
  assert.match(insightsStyles, /@media \(max-width: 480px\)/)
})

test('Classes navigation preserves all existing destinations and highlights the active roster grade', () => {
  assert.match(shell, /useSearchParams/)
  assert.match(shell, /href="\/school\/classes"/)
  assert.match(shell, /href="\/school\/students\?grade=1"/)
  assert.match(shell, /href="\/school\/class-2-dashboard"/)
  assert.match(shell, /Array\.from\(\{ length: 8 \}, \(_, index\) => index \+ 3\)/)
  assert.match(shell, /href=\{`\/school\/students\?grade=\$\{grade\}`\}/)
  assert.match(shell, /classRosterRoute && selectedRosterGrade === 1/)
  assert.match(shell, /classRosterRoute && selectedRosterGrade === grade/)
  assert.match(shell, /classRosterRoute && selectedRosterGrade === 2/)
  assert.match(shell, /if \(classesActive\) setClassesOpen\(true\)/)
  assert.match(shell, /kgActive \? 'active' : ''/)
  assert.equal((shell.match(/href="\/school\/kg-management"/g) || []).length, 1)
  assert.match(shell, /href="\/school\/kg-management" className=\{kgActive \? 'active' : ''\}[\s\S]*?>\s*KG\s*<\/Link>/)
  assert.doesNotMatch(shell, /KG Management|educator-nav-subgroup/)
  assert.doesNotMatch(page, /KG Management/)
  assert.match(layout, /pathname === '\/school\/classes'/)
  assert.match(schoolRoutes, /router\.get\('\/classes\/summary', authenticate, requireRole\('SCHOOL_ADMIN'\)/)
  assert.match(schoolRoutes, /router\.get\('\/classes\/activities', authenticate, requireRole\('SCHOOL_ADMIN', 'TEACHER'\)/)
  assert.match(teacherController, /assignedClasses: grade === undefined \? assignments : assignments\.filter/)
})

test('All Classes dashboard and responsive navigation honor small viewports and reduced motion', () => {
  assert.match(styles, /grid-template-columns: repeat\(auto-fit/)
  assert.match(styles, /@media \(max-width: 640px\)/)
  assert.match(styles, /@media \(max-width: 380px\)/)
  assert.match(styles, /\.school-classes__filters label:first-child \{ min-width: 0;/)
  assert.match(styles, /@media \(max-width: 640px\)[\s\S]*?\.school-classes__filters \{ width: 100%;/)
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)/)
  assert.match(styles, /school-class-card__actions a:focus-visible/)
  assert.match(service, /async getClassRosterSummary\(\)/)
  assert.match(service, /async getClassActivities\(grade\?: number\)/)
})
