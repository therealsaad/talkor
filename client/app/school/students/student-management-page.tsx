'use client'

import React, { useEffect, useRef, useState, FormEvent } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { Activity, ArrowRight, BookOpen, ChevronLeft, ChevronRight, FileText, GraduationCap, KeyRound, Pencil, Plus, RotateCcw, Search, UserCheck, UserX, UsersRound } from 'lucide-react'
import { SchoolShell } from '@/components/school/school-shell'
import { schoolService, type StudentListItem, type StudentListSort, type TeacherListItem } from '@/services/school-service'
import { AvatarTypePicker } from '@/components/school/avatar-type-picker'
import { learnerAvatar } from '@/config/talkora-assets'
import { useAuth } from '@/components/auth/auth-provider'
import { curriculumService } from '@/services/curriculum-service'
import { ClassManagementInsights } from '@/components/school/class-management-insights'
import { teacherMatchesStudentClass } from '@/lib/student-teacher-assignment'
import './students.css'

type KgCurriculumCheck = { state: 'idle' | 'checking' | 'published' | 'unpublished' | 'error'; classId?: string }
const studentSortOrders = new Set<string>([
  'fullName', '-fullName', 'grade', '-grade', 'rollNumber', '-rollNumber', 'createdAt', '-createdAt',
])

function isStudentSortOrder(value: string): value is StudentListSort {
  return studentSortOrders.has(value)
}

export function StudentManagementPage({ initialAddOpen = false, initialEditStudentId, initialGradeFilter, initialDivisionFilter }: { initialAddOpen?: boolean; initialEditStudentId?: string; initialGradeFilter?: number; initialDivisionFilter?: 'A' | 'B' | 'C' | 'D' } = {}) {
  const { role } = useAuth()
  const [students, setStudents] = useState<StudentListItem[]>([])
  const [teachers, setTeachers] = useState<TeacherListItem[]>([])
  const [teachersLoaded, setTeachersLoaded] = useState(false)
  const [teacherError, setTeacherError] = useState('')
  const [loading, setLoading] = useState(true)
  const [studentsError, setStudentsError] = useState('')
  const [search, setSearch] = useState('')
  const [submittedSearch, setSubmittedSearch] = useState('')
  const [gradeFilter, setGradeFilter] = useState<number | undefined>(initialGradeFilter)
  const gradeFilterLocked = initialGradeFilter !== undefined
  const [divisionFilter, setDivisionFilter] = useState<'A' | 'B' | 'C' | 'D' | ''>(initialDivisionFilter || '')
  const divisionFilterLocked = initialDivisionFilter !== undefined
  const [statusFilter, setStatusFilter] = useState<'' | 'active' | 'inactive'>('')
  const [sortOrder, setSortOrder] = useState<StudentListSort>('fullName')
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const pageSize = 20
  const [studentStats, setStudentStats] = useState<{ active?: number; inactive?: number }>({})
  const [statisticsLoading, setStatisticsLoading] = useState(true)
  const [statisticsError, setStatisticsError] = useState('')

  // Add student modal
  const [isAddOpen, setIsAddOpen] = useState(initialAddOpen)
  const [fullName, setFullName] = useState('')
  const [rollNumber, setRollNumber] = useState('')
  const [grade, setGrade] = useState(initialGradeFilter ?? 4)
  const [kgAlphabetPilotEnabled, setKgAlphabetPilotEnabled] = useState(false)
  const [pilotUpdating, setPilotUpdating] = useState<string | null>(null)
  const pilotUpdateInFlight = useRef(false)
  const [className, setClassName] = useState(initialGradeFilter === 0 ? 'KG-A' : '')
  const [division, setDivision] = useState<'A' | 'B' | 'C' | 'D' | ''>(initialDivisionFilter || '')
  const [avatarType, setAvatarType] = useState<'BOY' | 'GIRL'>('BOY')
  const [teacherId, setTeacherId] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [addError, setAddError] = useState('')
  const [assignmentWarning, setAssignmentWarning] = useState('')
  const resetInFlight = useRef(false)
  const [resetting, setResetting] = useState(false)
  const [createdCredential, setCreatedCredential] = useState<{ name: string; code: string } | null>(null)
  const [kgPrimary, setKgPrimary] = useState<TeacherListItem | 'checking' | 'missing' | 'error'>('checking')
  const [kgRefresh, setKgRefresh] = useState(0)
  const [kgCurriculumCheck, setKgCurriculumCheck] = useState<KgCurriculumCheck>({ state: 'idle' })

  // Edit student state
  const [editingStudent, setEditingStudent] = useState<StudentListItem | null>(null)
  const [editName, setEditName] = useState('')
  const [editRoll, setEditRoll] = useState('')
  const [editGrade, setEditGrade] = useState(4)
  const [editClass, setEditClass] = useState('')
  const [editDivision, setEditDivision] = useState<'A' | 'B' | 'C' | 'D' | ''>('')
  const [editAvatarType, setEditAvatarType] = useState<'BOY' | 'GIRL'>('BOY')
  const [editTeacherId, setEditTeacherId] = useState('')

  useEffect(() => {
    if (role !== 'SCHOOL_ADMIN') return
    let active = true
    void schoolService.listTeachers({ grade: initialGradeFilter }).then((list) => {
      if (!active) return
      const available = list.filter((teacher) => teacher.status === 'active' && teacher.teacherScope === 'SCHOOL')
      setTeachers(available)
      setTeacherId((current) => available.some((teacher) => teacher.id === current) ? current : '')
      setTeachersLoaded(true)
      setTeacherError('')
    }).catch(() => {
      if (!active) return
      setTeacherError('Teachers could not load. Reload the page before assigning a student.')
      setTeachersLoaded(true)
    })
    return () => { active = false }
  }, [role, initialGradeFilter])

  useEffect(() => {
    setGradeFilter(initialGradeFilter)
    if (initialGradeFilter !== undefined) {
      setGrade(initialGradeFilter)
      setClassName(initialGradeFilter === 0 ? 'KG-A' : '')
    }
    setDivisionFilter(initialDivisionFilter || '')
    setDivision(initialDivisionFilter || '')
    setTeacherId('')
    setPage(1)
  }, [initialGradeFilter, initialDivisionFilter])

  useEffect(() => {
    if (!isAddOpen || grade !== 0 || role !== 'SCHOOL_ADMIN') {
      setKgPrimary('checking')
      return
    }
    let active = true
    setKgPrimary('checking')
    void schoolService.listTeachers({grade:0}).then(list => {
      if (active) setKgPrimary(list.find(t => t.teacherScope === 'KG_A' && t.status === 'active') || 'missing')
    }).catch(() => { if (active) setKgPrimary('error') })
    return () => { active = false }
  }, [grade, isAddOpen, role, kgRefresh])

  useEffect(() => {
    if (!isAddOpen || grade !== 0) {
      setKgCurriculumCheck({ state: 'idle' })
      return
    }

    let active = true
    setKgCurriculumCheck({ state: 'checking' })
    void curriculumService.getClasses()
      .then(async (classes) => {
        const kgClass = classes.find((item) => item.grade === 0)
        if (!kgClass) {
          if (active) setKgCurriculumCheck({ state: 'unpublished' })
          return
        }
        const levels = await curriculumService.getLevels(kgClass.id)
        const hasPublishedLevel = levels.some((level) => level.availability === 'PUBLISHED')
        if (active) setKgCurriculumCheck({ state: hasPublishedLevel ? 'published' : 'unpublished', classId: kgClass.id })
      })
      .catch(() => {
        if (active) setKgCurriculumCheck({ state: 'error' })
      })
    return () => { active = false }
  }, [isAddOpen, grade])

  useEffect(() => {
    if (!initialEditStudentId) return
    let active = true
    void schoolService.getStudent(initialEditStudentId).then((student) => {
      if (!active) return
      setEditingStudent(student)
      setEditName(student.fullName)
      setEditRoll(student.rollNumber)
      setEditGrade(student.grade)
      setEditClass(student.className || '')
      setEditDivision(student.division || '')
      setEditAvatarType(student.avatarType)
      setEditTeacherId(student.teacherId || '')
    }).catch((error) => { if (active) setAddError(error instanceof Error ? error.message : 'Student could not be loaded.') })
    return () => { active = false }
  }, [initialEditStudentId])

  const listRequest = useRef(0)
  const statsRequest = useRef(0)
  const [editError, setEditError] = useState('')
  async function fetchStudents() {
    const request = ++listRequest.current
    try {
      setLoading(true)
      setStudentsError('')
      const data = await schoolService.listStudents({
        search: submittedSearch || undefined,
        grade: gradeFilter,
        className: gradeFilter === 0 ? 'KG-A' : undefined,
        division: divisionFilter || undefined,
        status: statusFilter || undefined,
        sort: sortOrder,
        page,
        limit: pageSize,
      })
      if (request !== listRequest.current) return
      setStudents(data.students)
      setTotal(data.total)
    } catch (err) {
      if (request !== listRequest.current) return
      setStudentsError('Students could not be loaded. Please try again.')
    } finally {
      if (request === listRequest.current) setLoading(false)
    }
  }

  useEffect(() => {
    fetchStudents()
  }, [divisionFilter, gradeFilter, page, submittedSearch, sortOrder, statusFilter])

  async function fetchStatistics() {
    const request = ++statsRequest.current
    setStatisticsLoading(true)
    setStatisticsError('')
    const [active, inactive] = await Promise.allSettled([
      schoolService.listStudents({ grade: gradeFilter, className: gradeFilter === 0 ? 'KG-A' : undefined, division: divisionFilter || undefined, status: 'active', page: 1, limit: 1 }),
      schoolService.listStudents({ grade: gradeFilter, className: gradeFilter === 0 ? 'KG-A' : undefined, division: divisionFilter || undefined, status: 'inactive', page: 1, limit: 1 }),
    ])
    if (request !== statsRequest.current) return
    if (active.status === 'fulfilled') {
      setStudentStats((current) => ({ ...current, active: active.value.total }))
    } else {
      console.error('Failed to load active student count', active.reason)
    }
    if (inactive.status === 'fulfilled') {
      setStudentStats((current) => ({ ...current, inactive: inactive.value.total }))
    } else {
      console.error('Failed to load inactive student count', inactive.reason)
    }
    if (active.status === 'rejected' || inactive.status === 'rejected') {
      setStatisticsError('Some student statistics could not be loaded.')
    }
    setStatisticsLoading(false)
  }

  useEffect(() => {
    void fetchStatistics()
  }, [divisionFilter, gradeFilter])

  function handleSearchSubmit(e: FormEvent) {
    e.preventDefault()
    setPage(1)
    setSubmittedSearch(search)
  }

  const hasActiveFilters = Boolean(search.trim() || submittedSearch || gradeFilter !== undefined || divisionFilter || statusFilter || sortOrder !== 'fullName')
  const compatibleAddTeachers = teachers.filter((teacher) =>
    teacherMatchesStudentClass(teacher, initialGradeFilter ?? grade, division || undefined),
  )
  const compatibleEditTeachers = teachers.filter((teacher) =>
    teacherMatchesStudentClass(teacher, initialGradeFilter ?? editGrade, editDivision || undefined),
  )
  const editTeacherMismatch = teachersLoaded && Boolean(
    editTeacherId && !compatibleEditTeachers.some((teacher) => teacher.id === editTeacherId),
  )
  const totalProfiles = studentStats.active !== undefined && studentStats.inactive !== undefined
    ? studentStats.active + studentStats.inactive
    : '—'
  function clearFilters() {
    setSearch('')
    setSubmittedSearch('')
    setGradeFilter(initialGradeFilter)
    setDivisionFilter(initialDivisionFilter || '')
    setStatusFilter('')
    setSortOrder('fullName')
    setPage(1)
  }

  async function handleAddStudent(e: FormEvent) {
    e.preventDefault()
    if (submitting || (grade === 0 && typeof kgPrimary === 'string')) return
    setAddError('')
    setSubmitting(true)

    try {
      const created = await schoolService.createStudent({
        fullName,
        rollNumber,
        grade: initialGradeFilter ?? grade,
        kgAlphabetPilotEnabled: (initialGradeFilter ?? grade) === 0 && kgAlphabetPilotEnabled,
        className: grade === 0 ? 'KG-A' : className.trim(),
        division: (initialGradeFilter ?? grade) > 0 ? division || undefined : undefined,
        teacherId: role === 'SCHOOL_ADMIN' && (initialGradeFilter ?? grade) !== 0 ? teacherId || undefined : undefined,
        avatarType,
      })
      setAssignmentWarning(created.assignmentWarning || '')
      setIsAddOpen(false)
      setTeacherId('')
      setCreatedCredential({ name: fullName, code: created.studentCode })
      setFullName('')
      setRollNumber('')
      setKgAlphabetPilotEnabled(false)
      await Promise.all([fetchStudents(), fetchStatistics()])
    } catch (err: any) {
      setAddError(err.message || 'Failed to create student. Please check the details.')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleUpdateStudent(e: FormEvent) {
    e.preventDefault()
    if (!editingStudent || submitting) return
    setEditError('')
    setSubmitting(true)

    try {
      await schoolService.updateStudent(editingStudent.id, {
        fullName: editName,
        rollNumber: editRoll,
        grade: initialGradeFilter ?? editGrade,
        className: editClass,
        division: editGrade > 0 ? editDivision || null : null,
        teacherId: role === 'SCHOOL_ADMIN' && editingStudent.grade !== 0 && editGrade !== 0
          ? editTeacherId || null
          : undefined,
        avatarType: editAvatarType,
      })
      setEditingStudent(null)
      await Promise.all([fetchStudents(), fetchStatistics()])
    } catch (err: any) {
      setEditError(err.message || 'Failed to update student.')
    } finally {
      setSubmitting(false)
    }
  }

  async function toggleKGAlphabetPilot(student: StudentListItem) {
    if (pilotUpdateInFlight.current || pilotUpdating || role !== 'SCHOOL_ADMIN' || student.grade !== 0) return
    const enabled = !student.kgAlphabetPilotEnabled
    if (!window.confirm(`${enabled ? 'Enable' : 'Disable'} ABCD Level 1 pilot for ${student.fullName}?`)) return
    pilotUpdateInFlight.current = true
    setPilotUpdating(student.id)
    try {
      const saved = await schoolService.setKGAlphabetPilot(student.id, enabled)
      if (saved.studentId !== student.id || saved.enabled !== enabled) {
        throw new Error('The server did not confirm the requested ABCD pilot state. The displayed state was not changed.')
      }
      setStudents((rows) => rows.map((row) => row.id === student.id ? { ...row, kgAlphabetPilotEnabled: saved.enabled } : row))
      await fetchStudents()
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Could not update KG pilot access')
    } finally {
      pilotUpdateInFlight.current = false
      setPilotUpdating(null)
    }
  }

  async function toggleKGLevel6Release(student: StudentListItem) {
    if (pilotUpdateInFlight.current || pilotUpdating || role !== 'SCHOOL_ADMIN' || student.grade !== 0) return
    const enabled = !student.kgLevel6ReleaseApproved
    if (!window.confirm(`${enabled ? 'Approve' : 'Revoke'} KG Level 6 student release for ${student.fullName}?`)) return
    pilotUpdateInFlight.current = true
    setPilotUpdating(student.id)
    try {
      const saved = await schoolService.setKGLevel6Release(student.id, enabled)
      if (saved.studentId !== student.id || saved.enabled !== enabled) {
        throw new Error('The server did not confirm the requested KG Level 6 release state.')
      }
      setStudents((rows) => rows.map((row) => row.id === student.id ? { ...row, kgLevel6ReleaseApproved: saved.enabled } : row))
      await fetchStudents()
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Could not update KG Level 6 release')
    } finally {
      pilotUpdateInFlight.current = false
      setPilotUpdating(null)
    }
  }

  async function handleResetCode(id: string, name: string) {
    if (resetInFlight.current || !confirm(`Replace ${name}'s PIN? The old PIN and active sessions will stop working. Ask a school administrator to recover a known PIN in Account settings first.`)) return
    resetInFlight.current = true
    setResetting(true)
    setCreatedCredential(null)
    try {
      const res = await schoolService.resetCode(id)
      setCreatedCredential({ name, code: res.studentCode })
      fetchStudents()
    } catch (err: any) {
      alert(err.message || 'Failed to reset code.')
    } finally {
      resetInFlight.current = false
      setResetting(false)
    }
  }

  async function handleDeactivate(id: string, name: string) {
    if (!confirm(`Deactivate student profile for ${name}?`)) return
    try {
      await schoolService.deactivateStudent(id)
      await Promise.all([fetchStudents(), fetchStatistics()])
    } catch (err: any) {
      alert(err.message || 'Failed to deactivate student.')
    }
  }

  return (
    <SchoolShell
      title={role === 'TEACHER'
        ? 'My Students'
        : gradeFilter !== undefined ? `${gradeFilter === 0 ? 'KG' : `Class ${gradeFilter}`} Management` : 'Students'}
      subtitle={gradeFilter !== undefined
        ? `Manage students and verified learning activity for ${gradeFilter === 0 ? 'KG' : `Class ${gradeFilter}`} only.`
        : role === 'TEACHER' ? 'View the students assigned to your classes and their learning records.' : 'View, enroll, edit, and monitor students across all grades.'}
    >
      <main className="school-students" aria-label="Student management">
        {assignmentWarning ? <div role="alert" style={{ marginBottom: 16, padding: 14, borderRadius: 12, background: '#fff7ed', color: '#9a3412' }}>
          {assignmentWarning} This student was created but was not assigned to a KG-A teacher. Contact your administrator before the learner starts class.
        </div> : null}
        <section className="school-students__intro">
          <div className="school-students__intro-icon" aria-hidden="true"><UsersRound size={24} /></div>
          <div className="school-students__intro-content">
            <span className="school-students__eyebrow">STUDENT DIRECTORY</span>
            <h2>{gradeFilter !== undefined ? `${gradeFilter === 0 ? 'KG' : `Class ${gradeFilter}`} Student Directory` : 'Students'}</h2>
            <p>{gradeFilter !== undefined
              ? 'This roster and its learning insights are restricted to the selected class.'
              : 'Manage enrollment, student profiles, and learning access across your school.'}</p>
          </div>
          {gradeFilter !== undefined ? (
            <div className="school-students__class-context" aria-label={`Selected class: ${gradeFilter === 0 ? 'KG' : `Class ${gradeFilter}`}`}>
              <span>ACTIVE CLASS</span>
              <strong>{gradeFilter === 0 ? 'KG' : `Class ${gradeFilter}`}</strong>
              <small>Class-scoped roster</small>
            </div>
          ) : null}
        </section>

        {gradeFilter !== undefined && role === 'SCHOOL_ADMIN' ? (
          <ClassManagementInsights key={gradeFilter} grade={gradeFilter} />
        ) : null}

        <section className="school-student-stats" aria-label="Student statistics" aria-busy={statisticsLoading}>
          <article className="school-student-stat school-student-stat--total">
            <span className="school-student-stat__icon" aria-hidden="true"><UsersRound size={19} /></span>
            <div><small>Total students</small><strong>{statisticsLoading ? '—' : totalProfiles}</strong><span>{gradeFilter !== undefined ? 'In this class' : 'Across your roster'}</span></div>
          </article>
          <article className="school-student-stat school-student-stat--active">
            <span className="school-student-stat__icon" aria-hidden="true"><UserCheck size={19} /></span>
            <div><small>Active profiles</small><strong>{statisticsLoading ? '—' : studentStats.active ?? '—'}</strong><span>Currently enabled accounts</span></div>
          </article>
          <article className="school-student-stat school-student-stat--inactive">
            <span className="school-student-stat__icon" aria-hidden="true"><UserX size={19} /></span>
            <div><small>Inactive profiles</small><strong>{statisticsLoading ? '—' : studentStats.inactive ?? '—'}</strong><span>Deactivated accounts</span></div>
          </article>
          {statisticsError ? (
            <p className="school-student-stats-error" role="status">
              {statisticsError} <button type="button" onClick={() => void fetchStatistics()}>Retry</button>
            </p>
          ) : null}
        </section>

        {role === 'SCHOOL_ADMIN' && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', margin: '0 0 12px' }}>
            <Link href="/school/students/pin-recovery" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: '#4338ca', fontWeight: 700 }}>
              <KeyRound size={18} /> PIN recovery queue
            </Link>
          </div>
        )}

        <div className="school-student-toolbar">
          <form className="school-student-search" onSubmit={handleSearchSubmit}>
            <label className="school-student-search-field">
              <Search size={18} aria-hidden="true" />
              <input
                className="school-student-search-input"
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by student name or roll number..."
                aria-label="Search by student name or roll number"
              />
            </label>
            {gradeFilterLocked ? (
              <span className="school-student-grade-filter is-filtered" aria-label="Class filter locked">
                {gradeFilter === 0 ? 'Kindergarten (KG)' : `Class ${gradeFilter}`}
              </span>
            ) : (
              <select
                className={`school-student-grade-filter${gradeFilter !== undefined ? ' is-filtered' : ''}`}
                value={gradeFilter ?? ''}
                onChange={(e) => { setGradeFilter(e.target.value ? Number(e.target.value) : undefined); setDivisionFilter(''); setPage(1) }}
                aria-label="Filter by grade"
              >
                <option value="">All Grades</option>
                {Array.from({ length: 11 }, (_, i) => i).map((g) => (
                  <option key={g} value={g}>
                    {g === 0 ? 'Kindergarten (KG)' : `Class ${g}`}
                  </option>
                ))}
              </select>
            )}
            {gradeFilter !== undefined && gradeFilter > 0 ? (
              divisionFilterLocked ? (
                <span className="school-student-grade-filter is-filtered" aria-label="Division filter locked">
                  Division {divisionFilter}
                </span>
              ) : (
                <select
                  className={`school-student-grade-filter${divisionFilter ? ' is-filtered' : ''}`}
                  value={divisionFilter}
                  onChange={(event) => {
                    const value = event.target.value
                    setDivisionFilter(value === 'A' || value === 'B' || value === 'C' || value === 'D' ? value : '')
                    setPage(1)
                  }}
                  aria-label="Filter by division"
                >
                  <option value="">All divisions</option>
                  {['A', 'B', 'C', 'D'].map((value) => <option key={value} value={value}>Division {value}</option>)}
                </select>
              )
            ) : null}
            <select
              className={`school-student-status-filter${statusFilter ? ' is-filtered' : ''}`}
              value={statusFilter}
              onChange={(e) => {
                const nextStatus = e.target.value
                setStatusFilter(nextStatus === 'active' || nextStatus === 'inactive' ? nextStatus : '')
                setPage(1)
              }}
              aria-label="Filter by student status"
            >
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
            <select
              className={`school-student-sort-filter${sortOrder !== 'fullName' ? ' is-filtered' : ''}`}
              value={sortOrder}
              onChange={(e) => {
                const nextSortOrder = e.target.value
                if (isStudentSortOrder(nextSortOrder)) {
                  setSortOrder(nextSortOrder)
                  setPage(1)
                }
              }}
              aria-label="Sort students by"
            >
              <option value="fullName">Name (A–Z)</option>
              <option value="-fullName">Name (Z–A)</option>
              <option value="grade">Class (low–high)</option>
              <option value="-grade">Class (high–low)</option>
              <option value="rollNumber">Roll number (low–high)</option>
              <option value="-rollNumber">Roll number (high–low)</option>
              <option value="createdAt">Recently added</option>
              <option value="-createdAt">Oldest added</option>
            </select>
            <button className="school-student-search-submit" type="submit">
              <Search size={15} aria-hidden="true" /> Search
            </button>
            {hasActiveFilters ? (
              <button className="school-student-clear-filters" type="button" onClick={clearFilters}>
                <RotateCcw size={14} aria-hidden="true" /> Clear filters
              </button>
            ) : null}
          </form>

          <div className="school-student-toolbar__actions">
            {role === 'SCHOOL_ADMIN' ? <Link className="school-student-preview-link" href="/school/kg-preview/level-1">
              <BookOpen size={16} aria-hidden="true" /> Preview KG Level 1
            </Link> : null}
            {role === 'SCHOOL_ADMIN' ? <button
              className="school-student-enroll-button"
              type="button"
              onClick={() => {
                setAddError('')
                setTeacherId('')
                if (gradeFilter !== undefined) {
                  setGrade(gradeFilter)
                  setClassName(gradeFilter === 0 ? 'KG-A' : '')
                  setDivision(divisionFilter)
                }
                setIsAddOpen(true)
              }}
            >
              <Plus size={17} aria-hidden="true" /> Enroll student
            </button> : null}
          </div>
        </div>

      <section className="school-student-table-panel" aria-label="Students">
        <div className="school-student-table-header">
          <div className="school-student-table-heading">
            <span className="school-student-table-icon" aria-hidden="true"><GraduationCap size={19} /></span>
            <div>
              <strong>{total} {total === 1 ? 'student' : 'students'}</strong>
              <small>{gradeFilter === undefined ? 'Student directory' : `${gradeFilter === 0 ? 'KG' : `Class ${gradeFilter}`} student directory`}</small>
            </div>
          </div>
          {students.length > 0 && !loading ? <small className="school-student-page-summary">Showing {students.length} on this page</small> : null}
        </div>

        {loading ? (
          <div className="school-student-empty" role="status" aria-busy="true">Loading students…</div>
        ) : studentsError ? (
          <div className="school-student-empty school-student-empty--error" role="alert">
            <strong>We couldn’t load the student list</strong>
            <span>{studentsError}</span>
            <button type="button" onClick={() => void fetchStudents()}>Try again</button>
          </div>
        ) : students.length === 0 ? (
          <div className="school-student-empty" role="status">
            <span className="school-student-empty__icon" aria-hidden="true"><UsersRound size={25} /></span>
            <strong>{hasActiveFilters ? 'No students found matching your criteria' : 'No students enrolled yet'}</strong>
            <span>{hasActiveFilters ? 'Try adjusting your search or filters.' : 'Enroll a student to start building your school roster.'}</span>
            {hasActiveFilters ? (
              <button type="button" className="school-student-empty__action" onClick={clearFilters}>Clear filters</button>
            ) : (
              <button type="button" className="school-student-empty__action" onClick={() => setIsAddOpen(true)}>Enroll student</button>
            )}
          </div>
        ) : (
          <div className="school-student-table-scroll">
            <table className="school-student-table">
              <thead>
                <tr>
                  <th scope="col">Student</th>
                  <th scope="col">Class / Section</th>
                  <th scope="col">Character</th>
                  <th scope="col">Accuracy</th>
                  <th scope="col">Levels</th>
                  <th scope="col">Status</th>
                  <th scope="col" className="school-student-actions-heading">Actions</th>
                </tr>
              </thead>
              <tbody>
                {students.map((student) => {
                  const acc = student.progress?.attemptCount ? student.progress.accuracy : undefined
                  return (
                    <tr key={student.id}>
                      <td className="school-student-identity-cell" data-label="Student">
                        <div className="school-student-identity">
                          <div className="school-student-avatar">
                            <Image src={learnerAvatar(student.avatarType || 'BOY')} alt="" fill sizes="42px" />
                          </div>
                          <div className="school-student-identity-copy">
                            <Link className="school-student-name" href={`/school/students/${student.id}`}>
                              {student.fullName}
                            </Link>
                            <small>Roll No. {student.rollNumber}</small>
                          </div>
                        </div>
                      </td>

                      <td className="school-student-class-cell" data-label="Class / Section">
                        {student.grade === 0 ? 'KG' : `Class ${student.grade}`} {student.division ? `· Division ${student.division}` : student.grade > 0 ? '· Division unassigned' : ''} {student.className ? `(${student.className})` : ''}
                      </td>

                      <td data-label="Character">
                        <span className="school-student-character"><span aria-hidden="true">{student.avatarType === 'GIRL' ? 'G' : 'B'}</span>{student.avatarType === 'GIRL' ? 'Girl' : 'Boy'}</span>
                      </td>

                      <td data-label="Accuracy">
                        <strong className={`school-student-accuracy${acc === undefined ? ' is-unavailable' : acc >= 75 ? ' is-strong' : ' is-developing'}`}>
                          {acc === undefined ? 'No attempts' : `${acc}%`}
                        </strong>
                      </td>

                      <td data-label="Levels">
                        <span className="school-student-levels">
                          {student.progress?.completedLevels ?? 0}<span aria-hidden="true"> / </span>{student.progress?.totalLevels || '—'}
                        </span>
                      </td>

                      <td data-label="Status">
                        <span className={`school-student-status ${student.status === 'active' ? 'is-active' : 'is-inactive'}`}>
                          <span aria-hidden="true" />{student.status}
                        </span>
                      </td>

                      <td className="school-student-actions-cell" data-label="Actions">
                        <div className="school-student-row-actions">
                          <Link className="school-student-action school-student-action--report" href={`/school/students/${student.id}`}>
                            <FileText size={13} aria-hidden="true" /> Report
                          </Link>

                          {role === 'SCHOOL_ADMIN' && student.grade === 0 ? <button
                            type="button" disabled={pilotUpdating === student.id}
                            onClick={() => void toggleKGAlphabetPilot(student)}
                            title="Approve this student for the separate ABCD pilot"
                            className={`school-student-action ${student.kgAlphabetPilotEnabled ? 'school-student-action--enabled' : 'school-student-action--pilot'}`}>
                              <Activity size={13} aria-hidden="true" />
                            {pilotUpdating === student.id ? 'Saving…' : student.kgAlphabetPilotEnabled ? 'ABCD enabled ✓' : 'Enable ABCD'}
                          </button> : null}
                          {role === 'SCHOOL_ADMIN' && student.grade === 0 ? <button
                            type="button"
                            disabled={pilotUpdating === student.id}
                            onClick={() => void toggleKGLevel6Release(student)}
                            title="Approve or revoke the separate KG Level 6 student release"
                            className={`school-student-action ${student.kgLevel6ReleaseApproved ? 'school-student-action--enabled' : 'school-student-action--pilot'}`}>
                            <Activity size={13} aria-hidden="true" />
                            {pilotUpdating === student.id
                              ? 'Saving…'
                              : student.kgLevel6ReleaseApproved
                                ? 'Level 6 released ✓'
                                : 'Approve Level 6'}
                          </button> : null}
                          {role === 'SCHOOL_ADMIN' ? <button
                            type="button"
                            onClick={() => {
                              setEditError('')
                              setEditingStudent(student)
                              setEditName(student.fullName)
                              setEditRoll(student.rollNumber)
                              setEditGrade(student.grade)
                              setEditClass(student.className || '')
                              setEditDivision(student.division || '')
                              setEditAvatarType(student.avatarType || 'BOY')
                              setEditTeacherId(student.teacherId || '')
                            }}
                            className="school-student-action school-student-action--edit"
                          >
                            <Pencil size={13} aria-hidden="true" /> Edit
                          </button> : null}

                          <button
                            type="button"
                            disabled={resetting}
                            onClick={() => handleResetCode(student.id, student.fullName)}
                            title="Issue a new 5-digit student PIN"
                            className="school-student-action school-student-action--pin"
                          >
                            <KeyRound size={13} aria-hidden="true" /> Reset PIN
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {total > pageSize && <nav className="school-student-pagination" aria-label="Student pages">
        <small>Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}</small>
        <div>
          <button type="button" disabled={page === 1} onClick={() => setPage((value) => value - 1)}><ChevronLeft size={17} /> Previous</button>
          <button type="button" disabled={page * pageSize >= total} onClick={() => setPage((value) => value + 1)}>Next <ChevronRight size={17} /></button>
        </div>
      </nav>}
      </main>

      {/* Add Student Modal */}
      {isAddOpen && role === 'SCHOOL_ADMIN' && (
        <div
          className="school-student-modal-overlay"
          onMouseDown={(event) => { if (event.target === event.currentTarget) setIsAddOpen(false) }}
        >
          <form
            className="school-student-enrollment-form"
            role="dialog"
            aria-modal="true"
            aria-labelledby="student-enrollment-title"
            onSubmit={handleAddStudent}
          >
            <header className="school-student-enrollment-header">
              <h3 id="student-enrollment-title">Enroll New Student</h3>
              <button
                type="button"
                className="school-student-enrollment-close"
                aria-label="Close enrollment form"
                onClick={() => setIsAddOpen(false)}
              >
                <span aria-hidden="true">×</span>
              </button>
            </header>

            <div className="school-student-enrollment-body">
              {addError && (
                <div role="alert" className="school-student-enrollment-error">
                  {addError}
                </div>
              )}

              <AvatarTypePicker value={avatarType} onChange={setAvatarType} />

              <div className="school-student-enrollment-fields">
                <label className="school-student-enrollment-field">
                  Full Name
                  <input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Rohan Sharma"
                  />
                </label>

                <label className="school-student-enrollment-field">
                  Roll Number
                  <input
                    required
                    value={rollNumber}
                    onChange={(e) => setRollNumber(e.target.value)}
                    placeholder="e.g. 24"
                  />
                </label>

                <label className="school-student-enrollment-field">
                  Grade (KG–10)
                  <select
                    value={grade}
                    disabled={gradeFilterLocked}
                    onChange={(e) => { const nextGrade = Number(e.target.value); setGrade(nextGrade); setDivision(''); setTeacherId(''); setClassName(nextGrade === 0 ? 'KG-A' : '') }}
                  >
                    {Array.from({ length: 11 }, (_, i) => i).map((g) => (
                      <option key={g} value={g} disabled={g === 0 && role !== 'SCHOOL_ADMIN'}>
                        {g === 0 ? 'Kindergarten (KG)' : `Class ${g}`}
                      </option>
                    ))}
                  </select>
                </label>
                {grade > 0 ? <label className="school-student-enrollment-field">
                  Division
                  <select value={division} disabled={divisionFilterLocked} onChange={(event) => {
                    const value = event.target.value
                    setTeacherId('')
                    setDivision(value === 'A' || value === 'B' || value === 'C' || value === 'D' ? value : '')
                  }}>
                    <option value="">Unassigned</option>
                    {['A', 'B', 'C', 'D'].map((value) => <option key={value} value={value}>Division {value}</option>)}
                  </select>
                  <small>Existing students stay unassigned until an administrator assigns a division.</small>
                </label> : null}

                <label className="school-student-enrollment-field">
                  Section / Class Label
                  <input
                    readOnly={grade === 0}
                    value={grade === 0 ? 'KG-A' : className}
                    onChange={(e) => setClassName(e.target.value)}
                    placeholder="e.g. 4A"
                  />
                </label>
                {grade === 0 ? <div className={`school-student-enrollment-notice ${kgCurriculumCheck.state === 'published' ? 'is-published' : ''}`} role="status" aria-live="polite">
                  {kgCurriculumCheck.state === 'checking' ? 'Checking KG curriculum availability…' : null}
                  {kgCurriculumCheck.state === 'published' ? <>Published KG curriculum found. The ABCD Level 1 pilot below still needs separate approval for the new voice-first adventure. <Link href={kgCurriculumCheck.classId ? `/school/classes/${kgCurriculumCheck.classId}` : '/school/classes'}>Preview curriculum</Link></> : null}
                  {kgCurriculumCheck.state === 'unpublished' ? <>The older KG foundation curriculum is still a draft. The new <strong>ABCD Level 1</strong> is a separate, playable pilot. Enable ABCD access below to test it with this student's PIN. <Link href="/school/kg-preview/level-1">Preview the Level 1 UI</Link>.</> : null}
                  {kgCurriculumCheck.state === 'error' ? <>The old KG curriculum status could not be checked. You can still enroll for the separate ABCD Level 1 pilot using the approval option below. <Link href="/school/kg-preview/level-1">Preview Level 1</Link>.</> : null}
                </div> : null}
                {grade === 0 && role === 'SCHOOL_ADMIN' ? <label className="school-student-enrollment-field school-student-enrollment-field--pilot school-student-enrollment-full-row">
                  <input type="checkbox" checked={kgAlphabetPilotEnabled} onChange={(event) => setKgAlphabetPilotEnabled(event.target.checked)} />
                  <span><strong>Enable ABCD Level 1 pilot for this KG student</strong><small>School-admin approval only. The student can then enter their 5-digit PIN to test the real voice lesson. This does not publish the older KG curriculum.</small></span>
                </label> : null}
                {grade === 0 && role === 'SCHOOL_ADMIN' ? <p className="school-student-enrollment-full-row school-student-enrollment-note" role="status">
                  {typeof kgPrimary !== 'string' ? <>Assigned automatically to {kgPrimary.name} (KG-A).</>
                    : kgPrimary === 'checking' ? 'Checking the KG-A primary teacher...'
                    : <>
                      {kgPrimary === 'missing' ? 'Confirm an active KG-A primary teacher before enrollment.' : 'Could not check the KG-A teacher.'}
                      {' '}<Link href="/school/kg-management" target="_blank" rel="noopener">Open KG management</Link>
                      {' '}<button type="button" onClick={() => setKgRefresh(n => n+1)}>Check again</button>
                    </>}
                </p> : null}
                {role === 'SCHOOL_ADMIN' && grade !== 0 ? <label className="school-student-enrollment-field school-student-enrollment-full-row">
                  Assigned teacher
                  <select value={teacherId} onChange={(e) => setTeacherId(e.target.value)} disabled={Boolean(teacherError)}>
                    <option value="">Unassigned</option>
                    {compatibleAddTeachers.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.name}</option>)}
                  </select>
                  <small className={teacherError ? 'is-error' : ''}>{teacherError || (compatibleAddTeachers.length ? 'Only teachers assigned to this grade and division are listed.' : 'No active teacher is assigned to this grade and division; the student can remain unassigned.')}</small>
                </label> : null}
              </div>
            </div>

            <footer className="school-student-enrollment-actions">
              <button
                type="button"
                onClick={() => setIsAddOpen(false)}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || (grade === 0 && typeof kgPrimary === 'string')}
              >
                {submitting ? 'Creating...' : 'Create Student Profile'}
              </button>
            </footer>
          </form>
        </div>
      )}

      {/* Edit Student Modal */}
      {editingStudent && role === 'SCHOOL_ADMIN' && (
        <div
          className="school-student-modal-overlay"
        >
          <form
            className="school-student-modal-form"
            role="dialog"
            aria-modal="true"
            aria-labelledby="student-edit-title"
            onSubmit={handleUpdateStudent}
          >
            <h3 id="student-edit-title" className="school-student-modal-title">Edit Student <span>{editingStudent.fullName}</span></h3>

            {editError && <p role="alert">{editError}</p>}
            <AvatarTypePicker value={editAvatarType} onChange={setEditAvatarType} />

            <div className="school-student-modal-fields">
              <label className="school-student-modal-field">
                Full Name
                <input
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                />
              </label>

              <label className="school-student-modal-field">
                Roll Number
                <input
                  required
                  value={editRoll}
                  onChange={(e) => setEditRoll(e.target.value)}
                />
              </label>

              <div className="school-student-grade-fields">
                <label className="school-student-modal-field">
                  Grade (KG–10)
                  <select
                    value={editGrade}
                    disabled={gradeFilterLocked}
                    onChange={(e) => { const nextGrade = Number(e.target.value); setEditGrade(nextGrade); setEditDivision(''); setEditClass(nextGrade === 0 ? 'KG-A' : '') }}
                  >
                    {Array.from({ length: 11 }, (_, i) => i).map((g) => (
                      <option key={g} value={g} disabled={g === 0 && role !== 'SCHOOL_ADMIN'}>
                        {g === 0 ? 'Kindergarten (KG)' : `Class ${g}`}
                      </option>
                    ))}
                  </select>
                </label>
                {editGrade > 0 ? <label className="school-student-modal-field">
                  Division
                  <select value={editDivision} onChange={(event) => {
                    const value = event.target.value
                    setEditDivision(value === 'A' || value === 'B' || value === 'C' || value === 'D' ? value : '')
                  }}>
                    <option value="">Unassigned</option>
                    {['A', 'B', 'C', 'D'].map((value) => <option key={value} value={value}>Division {value}</option>)}
                  </select>
                </label> : null}

                <label className="school-student-modal-field">
                  Section / Class Label
                  <input
                    value={editClass}
                    onChange={(e) => setEditClass(e.target.value)}
                  />
                </label>
              </div>
              {role === 'SCHOOL_ADMIN' && editingStudent.grade !== 0 && editGrade !== 0 ? <label className="school-student-modal-field">
                Assigned teacher
                <select value={editTeacherId} onChange={(e) => setEditTeacherId(e.target.value)} disabled={Boolean(teacherError)}>
                  <option value="">Unassigned</option>
                  {editTeacherMismatch ? <option value={editTeacherId}>
                    {teachers.find((teacher) => teacher.id === editTeacherId)?.name || 'Current teacher'} (assignment does not match)
                  </option> : null}
                  {compatibleEditTeachers.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.name}</option>)}
                </select>
                {editTeacherMismatch ? <small role="status">The existing assignment does not match this grade/division and is being preserved. Choose a compatible teacher or Unassigned to change it.</small> : null}
                <small className={teacherError ? 'is-error' : ''}>{teacherError || 'Only teachers assigned to this grade and division are listed.'}</small>
              </label> : editingStudent.grade === 0 ? <p role="status">
                KG-A teacher assignments are managed through <Link href="/school/kg-management">KG-A Teacher management</Link> so migration and history are recorded safely.
              </p> : null}
            </div>

            <div className="school-student-modal-actions">
              <button
                type="button"
                onClick={() => setEditingStudent(null)}
                className="school-student-modal-cancel"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="school-student-modal-save"
              >
                {submitting ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
      {createdCredential && (
        <div className="school-student-credential-overlay">
          <div role="dialog" aria-modal="true" aria-labelledby="student-credential-title" className="school-student-credential-dialog">
            <h3 id="student-credential-title">Student enrolled</h3>
            <p>Share this 5-digit student PIN securely with {createdCredential.name}. It will not be shown in the directory.</p>
            <div className="school-student-credential-pin">{createdCredential.code}</div>
            <div className="school-student-credential-actions">
              <button type="button" onClick={() => navigator.clipboard.writeText(createdCredential.code)} className="school-student-credential-copy">Copy PIN</button>
              <button type="button" onClick={() => setCreatedCredential(null)} className="school-student-credential-done">Done</button>
            </div>
          </div>
        </div>
      )}
    </SchoolShell>
  )
}
