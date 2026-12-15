'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowRight, BookOpen, Check, GraduationCap, RotateCw, Users } from 'lucide-react'
import { SchoolShell } from '@/components/school/school-shell'
import {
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
  const [loadedData, setData] = useState<{ reload: number; value: ClassesData } | null>(null)
  const [selectedGrade, setSelectedGrade] = useState<number | null>(null)
  const [selectedDivision, setSelectedDivision] = useState<ClassDivision | ''>('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const data = loadedData?.reload === reload ? loadedData.value : null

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
          reload,
          value: {
            classes: classes.filter((klass) => klass.grade >= 1 && klass.grade <= 10),
            allocation,
            kgClass: kg.kgClass,
            kgError: kg.error,
          },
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
  const activeDivision = selectedDivision && configuredDivisions.includes(selectedDivision) ? selectedDivision : ''
  const unassignedStudents = data && selectedGrade !== null
    ? unassignedStudentCountForGrade(data.allocation, selectedGrade)
    : 0

  function chooseClass(grade: number) {
    setSelectedGrade(grade)
    setSelectedDivision('')
  }

  function openSelectedDashboard() {
    if (selectedGrade === null || !activeDivision) return
    router.push(`/school/classes/grade/${selectedGrade}?division=${activeDivision}`)
  }

  return (
    <SchoolShell
      title="All Classes"
      subtitle="Choose a class and division to open its dedicated dashboard. KG keeps its existing management experience."
    >
      <main className="classes-dashboard" aria-label="All Classes selection" aria-busy={loading}>
        <section className="classes-dashboard__hero" aria-labelledby="classes-dashboard-heading">
          <div className="classes-dashboard__hero-icon" aria-hidden="true"><GraduationCap size={23} /></div>
          <div className="classes-dashboard__hero-copy">
            <span className="classes-dashboard__eyebrow">SCHOOL CLASSROOMS</span>
            <h2 id="classes-dashboard-heading">Choose a class</h2>
            <p>Select a class to see its configured divisions, then open the matching class dashboard.</p>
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
          <div className="classes-dashboard__workspace">
            <section className="classes-dashboard__directory" aria-labelledby="classes-dashboard-directory-heading">
              <div className="classes-dashboard__section-heading">
                <div>
                  <span className="classes-dashboard__eyebrow">SCHOOL DIRECTORY</span>
                  <h2 id="classes-dashboard-directory-heading">All classes</h2>
                </div>
                <span>KG through Class 10</span>
              </div>

              <div className="classes-dashboard__class-grid">
                <Link
                  className="school-class-card school-class-card--kg"
                  href="/school/kg-management"
                  aria-label="Open KG Management"
                >
                  <span className="school-class-card__icon" aria-hidden="true"><BookOpen size={19} /></span>
                  <span className="school-class-card__copy">
                    <strong>KG</strong>
                    <small>Kindergarten</small>
                  </span>
                  {data.kgClass ? (
                    <span className="school-class-card__count">
                      <Users size={14} /> {data.kgClass.studentCount} students
                    </span>
                  ) : data.kgError ? <small className="school-class-card__kg-error">{data.kgError}</small> : null}
                  <ArrowRight className="school-class-card__arrow" size={16} aria-hidden="true" />
                </Link>

                {CLASS_GRADES.map((grade) => {
                  const summary = classDirectorySummaryForGrade(data.allocation, grade)
                  const klass = data.classes.find((item) => item.grade === grade)
                  const selected = selectedGrade === grade
                  const hasStudentCount = data.allocation.sections.some((section) => section.grade === grade)

                  return (
                    <button
                      type="button"
                      className={`school-class-card${selected ? ' is-selected' : ''}`}
                      key={grade}
                      aria-pressed={selected}
                      aria-label={`Select ${klass?.name || `Class ${grade}`}`}
                      onClick={() => chooseClass(grade)}
                    >
                      <span className="school-class-card__icon" aria-hidden="true">
                        {selected ? <Check size={18} /> : <GraduationCap size={19} />}
                      </span>
                      <span className="school-class-card__copy">
                        <strong>{klass?.name || `Class ${grade}`}</strong>
                        <small>Grade {grade}</small>
                      </span>
                      {hasStudentCount ? (
                        <span className="school-class-card__count">
                          <Users size={14} /> {summary.activeStudentCount} students
                        </span>
                      ) : null}
                    </button>
                  )
                })}
              </div>
            </section>

            {selectedGrade !== null ? (
              <section
                className="classes-dashboard__division-panel"
                aria-labelledby="classes-dashboard-division-heading"
                aria-live="polite"
              >
                <div className="classes-dashboard__division-heading">
                  <span className="classes-dashboard__eyebrow">STEP 2 · SELECT A DIVISION</span>
                  <h2 id="classes-dashboard-division-heading">{selectedClassName}</h2>
                  <p>Only divisions configured for this class are shown.</p>
                </div>

                {configuredDivisions.length ? (
                  <div className="classes-dashboard__division-list" role="group" aria-label={`${selectedClassName} divisions`}>
                    {configuredDivisions.map((division) => {
                      const summary = divisionSummaryForGrade(data.allocation, selectedGrade, division)
                      const selected = activeDivision === division
                      const hasStudentCount = data.allocation.sections.some(
                        (section) => section.grade === selectedGrade && section.division === division,
                      )

                      return (
                        <button
                          type="button"
                          key={division}
                          aria-pressed={selected}
                          className={selected ? 'is-selected' : ''}
                          onClick={() => setSelectedDivision(division)}
                        >
                          <span>{selected ? <Check size={16} /> : null} Division {division}</span>
                          <small>
                            {hasStudentCount ? `${summary.activeStudentCount} active students` : 'Student count unavailable'}
                            {summary.teachers.length ? ` · ${summary.teachers.length} teachers` : ''}
                          </small>
                        </button>
                      )
                    })}
                  </div>
                ) : (
                  <div className="classes-dashboard__empty">
                    <p>Division configuration is unavailable for {selectedClassName}.</p>
                    <button type="button" onClick={() => setReload((value) => value + 1)}>
                      <RotateCw size={14} /> Try again
                    </button>
                  </div>
                )}

                {unassignedStudents > 0 ? (
                  <p className="classes-dashboard__notice" role="status">
                    {unassignedStudents} active student{unassignedStudents === 1 ? ' is' : 's are'} not assigned to a division.
                    <Link href={`/school/students?grade=${selectedGrade}`}>Review student roster <ArrowRight size={14} /></Link>
                  </p>
                ) : null}

                {configuredDivisions.length ? (
                  <div className="classes-dashboard__selection">
                    <div>
                      <span className="classes-dashboard__eyebrow">YOUR SELECTION</span>
                      <strong>{selectedClassName}{activeDivision ? ` · Division ${activeDivision}` : ' · Choose a division'}</strong>
                    </div>
                    <button
                      type="button"
                      className="classes-dashboard__view-button"
                      disabled={!activeDivision}
                      onClick={openSelectedDashboard}
                    >
                      View Class <ArrowRight size={16} />
                    </button>
                  </div>
                ) : null}
              </section>
            ) : null}
          </div>
        ) : null}
      </main>
    </SchoolShell>
  )
}
