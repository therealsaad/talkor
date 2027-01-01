import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

const page = await readFile(new URL('../../app/school/students/page.tsx', import.meta.url), 'utf8')
const component = await readFile(new URL('../../app/school/students/student-management-page.tsx', import.meta.url), 'utf8')
const styles = await readFile(new URL('../../app/school/students/students.css', import.meta.url), 'utf8')
const schoolService = await readFile(new URL('../../services/school-service.ts', import.meta.url), 'utf8')

test('Students screen preserves existing server filter and live paginated data flow', () => {
  assert.match(page, /initialGradeFilter=\{Number\.isInteger\(grade\)[\s\S]*?grade : undefined\}/)
  assert.match(component, /schoolService\.listStudents\(\{[\s\S]*?search: submittedSearch \|\| undefined,[\s\S]*?grade: gradeFilter,[\s\S]*?page,[\s\S]*?limit: pageSize/)
  assert.match(component, /setStudents\(data\.students\)/)
  assert.match(component, /setTotal\(data\.total\)/)
  assert.match(component, /onSubmit=\{handleSearchSubmit\}/)
  assert.match(component, /aria-label="Filter by grade"/)
  assert.match(component, /setPage\(\(value\) => value \+ 1\)/)
  assert.match(component, /setPage\(\(value\) => value - 1\)/)
})

test('Class-specific roster keeps the requested grade locked and labels the class context', () => {
  assert.match(page, /initialGradeFilter=\{Number\.isInteger\(grade\)[\s\S]*?grade : undefined\}/)
  assert.match(component, /const gradeFilterLocked = initialGradeFilter !== undefined/)
  assert.match(component, /grade: gradeFilter,[\s\S]*?className: gradeFilter === 0 \? 'KG-A' : undefined/)
  assert.match(component, /schoolService\.listTeachers\(\{ grade: initialGradeFilter \}\)/)
  assert.match(component, /<ClassManagementInsights key=\{gradeFilter\} grade=\{gradeFilter\} \/>/)
  assert.match(component, /school-students__class-context/)
  assert.match(component, /ACTIVE CLASS/)
  assert.match(component, /disabled=\{gradeFilterLocked\}/)
  assert.match(component, /grade: initialGradeFilter \?\? grade/)
})

test('student status filters and summary counts use live server data', () => {
  assert.match(component, /status: statusFilter \|\| undefined/)
  assert.match(component, /aria-label="Filter by student status"/)
  assert.match(component, /status: 'active'[\s\S]*?status: 'inactive'/)
  assert.match(component, /studentStats\.active \+ studentStats\.inactive/)
  assert.match(component, /setStatusFilter\(nextStatus === 'active' \|\| nextStatus === 'inactive' \? nextStatus : ''\)/)
  assert.match(component, /function clearFilters\(\)[\s\S]*?setStatusFilter\(''\)[\s\S]*?setPage\(1\)/)
  assert.match(schoolService, /status\?: 'active' \| 'inactive'/)
  assert.match(schoolService, /if \(params\?\.status\) \{\s*query\.set\('status', params\.status\)\s*\}/)
})

test('student sorting uses the existing server sort query while retaining grade filtering', () => {
  assert.match(component, /sort: sortOrder/)
  assert.match(component, /aria-label="Sort students by"/)
  assert.match(component, /setSortOrder\(nextSortOrder\)/)
  assert.match(schoolService, /sort\?: StudentListSort/)
  assert.match(schoolService, /query\.set\('sort', params\.sort\)/)
  assert.match(component, /grade: gradeFilter,[\s\S]*?sort: sortOrder/)
})

test('student report, edit, PIN, and role-gated pilot actions remain wired', () => {
  assert.match(component, /href=\{`\/school\/students\/\$\{student\.id\}`\}/)
  assert.match(component, /setEditingStudent\(student\)/)
  assert.match(component, /handleResetCode\(student\.id, student\.fullName\)/)
  assert.match(component, /if \(resetInFlight\.current \|\| !confirm\(`Replace \$\{name\}'s PIN\? The old PIN and active sessions will stop working\..*?`\)\) return/)
  assert.match(component, /role === 'SCHOOL_ADMIN' && student\.grade === 0/)
  assert.match(component, /toggleKGAlphabetPilot\(student\)/)
  assert.match(component, /if \(!confirm\(`Deactivate student profile for \$\{name\}\?`\)\) return/)
})

test('students list retains real fields, visible loading/error/empty states, and actions', () => {
  assert.match(component, /student\.fullName/)
  assert.match(component, /student\.rollNumber/)
  assert.match(component, /student\.avatarType/)
  assert.match(component, /student\.progress\?\.attemptCount \? student\.progress\.accuracy : undefined/)
  assert.match(component, /student\.status/)
  assert.match(component, /role="status" aria-busy="true"/)
  assert.match(component, /role="alert"/)
  assert.match(component, /No students found matching your criteria/)
  assert.match(component, /View students|Report/)
  assert.match(component, /Preview KG Level 1/)
  assert.match(component, /Enroll student/)
})

test('students presentation follows the Classes visual system and remains responsive/accessibile', () => {
  assert.match(styles, /--student-accent: #6654c7/)
  assert.match(styles, /border-radius: 18px/)
  assert.match(styles, /school-page-enter|student-page-enter/)
  assert.match(styles, /school-student-table tbody tr:hover/)
  assert.match(styles, /:focus-visible/)
  assert.match(styles, /@media \(max-width: 960px\)/)
  assert.match(styles, /@media \(max-width: 560px\)/)
  assert.match(styles, /overflow-x: auto/)
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)/)
  assert.match(component, /scope="col"/)
  assert.match(component, /aria-labelledby="student-edit-title"/)
  assert.match(styles, /\.school-student-enrollment-form/)
  assert.match(styles, /\.school-student-credential-dialog/)
  assert.match(styles, /student-hero-drift/)
  assert.match(styles, /student-dialog-enter/)
  assert.match(styles, /\.school-student-sort-filter/)
})
