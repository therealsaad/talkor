'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowRight, BookOpen, Check, GraduationCap, RotateCw } from 'lucide-react'
import { SchoolShell } from '@/components/school/school-shell'
import {
  CLASS_DIVISIONS,
  classDirectorySummaryForGrade,
  configuredDivisionsForGrade,
  divisionSummaryForGrade,
  unassignedStudentCountForGrade,
  type ClassDivision,
} from '@/lib/classes-dashboard'
import { curriculumService, type CurriculumClass } from '@/services/curriculum-service'
import { schoolService, type ClassroomAllocationView, type KGClassAdminView } from '@/services/school-service'
import './classes.css'

type ClassesData = {
  classes: CurriculumClass[]
  allocation: ClassroomAllocationView
  kgClass: KGClassAdminView | null
  kgError: string
}

const CLASS_GRADES = Array.from({ length: 10 }, (_, index) => index + 1)

export default function SchoolClassesPage() {
  const router = useRouter()
  const [data, setData] = useState<ClassesData | null>(null)
  const [selectedGrade, setSelectedGrade] = useState<number | null>(null)
  const [selectedDivision, setSelectedDivision] = useState<ClassDivision | ''>('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')

    const kgSummary = schoolService.getKGClass()
      .then((kgClass) => ({ kgClass, error: '' }))
      .catch((cause: unknown) => {
        console.error('Failed to load KG class summary', cause)
        return { kgClass: null, error: 'KG summary is currently unavailable.' }
      })

    Promise.all([curriculumService.getClasses(), schoolService.getClassroomAllocation(), kgSummary])
      .then(([classes, allocation, kg]) => {
        if (!active) return
        setData({
          classes: classes.filter((klass) => klass.grade >= 1 && klass.grade <= 10),
          allocation,
          kgClass: kg.kgClass,
          kgError: kg.error,
        })
      })
      .catch((cause: unknown) => {
        console.error('Failed to load All Classes configuration', cause)
        if (active) setError('Class and division configuration could not be loaded. Please try again.')
      })
      .finally(() => { if (active) setLoading(false) })

    return () => { active = false }
  }, [reload])

  const selectedClass = data?.classes.find((klass) => klass.grade === selectedGrade)
  const selectedClassName = selectedClass?.name || (selectedGrade === null ? '' : `Class ${selectedGrade}`)
  const configuredDivisions = data && selectedGrade !== null
    ? configuredDivisionsForGrade(data.allocation, selectedGrade)
    : []
  const unassignedStudents = data && selectedGrade !== null
    ? unassignedStudentCountForGrade(data.allocation, selectedGrade)
    : 0

  function chooseClass(grade: number) {
    setSelectedGrade(grade)
    setSelectedDivision('')
  }

  function openSelectedDashboard() {
    if (selectedGrade === null || !selectedDivision) return
    router.push(`/school/classes/grade/${selectedGrade}?division=${selectedDivision}`)
  }

  return (
    <SchoolShell
      title="All Classes"
      subtitle="Choose a class and division to open its dedicated dashboard. KG opens in its existing management experience."
    >
      <main className="classes-dashboard" aria-label="All Classes selection" aria-busy={loading}>
        <section className="classes-dashboard__hero" aria-labelledby="classes-dashboard-heading">
          <div className="classes-dashboard__hero-icon" aria-hidden="true"><GraduationCap size={24} /></div>
          <div className="classes-dashboard__hero-copy">
            <span className="classes-dashboard__eyebrow">SCHOOL CLASSROOMS</span>
            <h2 id="classes-dashboard-heading">Choose a class</h2>
            <p>Select a class to see its division options, then check the dashboard for that exact selection.</p>
          </div>
        </section>

        {error ? (
          <section className="classes-dashboard__alert" role="alert">
            <div><strong>We couldn’t load your class configuration.</strong><p>{error}</p></div>
            <button type="button" onClick={() => setReload((value) => value + 1)}><RotateCw size={15} /> Try again</button>
          </section>
        ) : null}

        {loading && !data ? <p className="classes-dashboard__status" role="status">Loading classes and divisions…</p> : null}
        {data ? (
          <section className="classes-dashboard__directory" id="all-classes-directory" aria-labelledby="classes-dashboard-directory-heading">
            <div className="classes-dashboard__section-heading">
              <div>
                <span className="classes-dashboard__eyebrow">SCHOOL DIRECTORY</span>
                <h2 id="classes-dashboard-directory-heading">All classes</h2>
              </div>
              <span>11 classrooms · KG through Class 10</span>
            </div>
            <div className="classes-dashboard__class-grid">
              <article className="school-class-card school-class-card--kg">
                <div className="school-class-card__top">
                  <span className="school-class-card__grade">KINDERGARTEN</span>
                  <span className="school-class-card__icon" aria-hidden="true"><BookOpen size={19} /></span>
                </div>
                <div className="school-class-card__body">
                  <h3>KG</h3>
                  <div className="school-class-card__stats">
                    <div><small>Students</small><strong>{data.kgClass?.studentCount ?? '—'}</strong></div>
                    <div><small>Teachers</small><strong>{data.kgClass?.teachers.length ?? '—'}</strong></div>
                    <div><small>Divisions</small><strong>None</strong></div>
                  </div>
                  <div className="school-class-card__teacher">
                    <span>KG teacher</span>
                    {data.kgClass?.primaryTeacher ? (
                      <p>{data.kgClass.primaryTeacher.name}</p>
                    ) : (
                      <small>{data.kgError || 'No primary KG teacher assigned.'}</small>
                    )}
                  </div>
                  <p className="school-class-card__division-note">KG uses its dedicated management workflow and has no divisions.</p>
                </div>
                <div className="school-class-card__actions school-class-card__actions--single">
                  <Link className="school-class-card__primary" href="/school/kg-management" aria-label="Select KG and open KG Management">
                    Select Class <ArrowRight size={15} />
                  </Link>
                </div>
              </article>

              {CLASS_GRADES.map((grade) => {
                const summary = classDirectorySummaryForGrade(data.allocation, grade)
                const klass = data.classes.find((item) => item.grade === grade)
                const selected = selectedGrade === grade
                return (
                  <article className={`school-class-card${selected ? ' is-selected' : ''}`} key={grade}>
                    <div className="school-class-card__top">
                      <span className="school-class-card__grade">GRADE {grade}</span>
                      <span className="school-class-card__icon" aria-hidden="true">
                        {selected ? <Check size={18} /> : <GraduationCap size={19} />}
                      </span>
                    </div>
                    <div className="school-class-card__body">
                      <h3>{klass?.name || `Class ${grade}`}</h3>
                      <div className="school-class-card__stats">
                        <div><small>Active students</small><strong>{summary.activeStudentCount}</strong></div>
                        <div><small>Assigned teachers</small><strong>{summary.teachers.length}</strong></div>
                        <div><small>Divisions set up</small><strong>{summary.configuredDivisions.length}<em> / 4</em></strong></div>
                      </div>
                      <div className="school-class-card__teacher">
                        <span>Teaching team</span>
                        {summary.teachers.length ? (
                          <ul>{summary.teachers.slice(0, 2).map((teacher) => <li key={teacher.id}>{teacher.name}<small>{teacher.status}</small></li>)}</ul>
                        ) : <small>No teacher assignment recorded.</small>}
                        {summary.teachers.length > 2 ? <small>+{summary.teachers.length - 2} more assigned</small> : null}
                      </div>
                      <p className="school-class-card__division-note">
                        {summary.configuredDivisions.length
                          ? `Configured: ${summary.configuredDivisions.map((division) => `Division ${division}`).join(', ')}`
                          : 'No divisions have student or teacher allocations yet.'}
                      </p>
                    </div>
                    <div className="school-class-card__actions school-class-card__actions--single">
                      <button
                        type="button"
                        className={selected ? 'school-class-card__primary' : 'school-class-card__secondary'}
                        aria-pressed={selected}
                        onClick={() => chooseClass(grade)}
                      >
                        Select Class <ArrowRight size={15} />
                      </button>
                    </div>
                  </article>
                )
              })}
            </div>
          </section>
        ) : null}

        {data && selectedGrade !== null ? (
          <section className="classes-dashboard__division-section" aria-labelledby="classes-dashboard-division-heading">
            <div className="classes-dashboard__section-heading">
              <div>
                <span className="classes-dashboard__eyebrow">STEP 2 · SELECT A DIVISION</span>
                <h2 id="classes-dashboard-division-heading">{selectedClassName}</h2>
              </div>
              <span>{configuredDivisions.length} of 4 divisions currently have allocations</span>
            </div>
            <p className="classes-dashboard__selection-help">
              Choose one division. Select a different class above at any time; changing class resets the division.
            </p>

            <div className="classes-dashboard__division-list" role="group" aria-label={`${selectedClassName} divisions`}>
              {CLASS_DIVISIONS.map((division) => {
                const summary = divisionSummaryForGrade(data.allocation, selectedGrade, division)
                const selected = selectedDivision === division
                return (
                  <button
                    type="button"
                    key={division}
                    aria-pressed={selected}
                    className={selected ? 'is-selected' : ''}
                    onClick={() => setSelectedDivision(division)}
                  >
                    <span>Division {division}{selected ? ' · Selected' : ''}</span>
                    <small>
                      {summary.activeStudentCount} active students · {summary.teachers.length} teachers
                      {!summary.isConfigured ? ' · Not configured' : ''}
                    </small>
                  </button>
                )
              })}
            </div>

            {unassignedStudents > 0 ? (
              <p className="classes-dashboard__notice" role="status">
                {unassignedStudents} active student{unassignedStudents === 1 ? ' is' : 's are'} not assigned to a division and will remain unassigned.
                <Link href={`/school/students?grade=${selectedGrade}`}>Review student roster <ArrowRight size={14} /></Link>
              </p>
            ) : null}

            {selectedDivision && !configuredDivisions.includes(selectedDivision) ? (
              <p className="classes-dashboard__notice" role="status">
                Division {selectedDivision} has no student or teacher allocations yet. Its dashboard will show an empty state until configured.
                <Link href="/school/classroom-allocation">Configure class allocations <ArrowRight size={14} /></Link>
              </p>
            ) : null}

            <div className="classes-dashboard__check-row">
              <p role="status">
                <span className="classes-dashboard__eyebrow">YOUR SELECTION</span>
                <strong>{selectedClassName}{selectedDivision ? ` · Division ${selectedDivision}` : ' · Choose a division'}</strong>
              </p>
              <button
                type="button"
                className="classes-dashboard__check-button"
                disabled={!selectedDivision}
                onClick={openSelectedDashboard}
              >
                Check Dashboard <ArrowRight size={16} />
              </button>
            </div>
          </section>
        ) : null}
      </main>
    </SchoolShell>
  )
}
