'use client'

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Activity, ArrowLeft, ArrowRight, BookOpen, CalendarClock, GraduationCap, UsersRound } from 'lucide-react'
import { SchoolShell } from '@/components/school/school-shell'
import { useAuth } from '@/components/auth/auth-provider'
import { schoolService, type ClassActivityItem, type ClassroomAllocationView, type LearningProgressOverview, type SchoolClassSchedulePlan, type StudentListItem, type TeacherListItem } from '@/services/school-service'
import './grade-dashboard.css'

type Division = 'A' | 'B' | 'C' | 'D'

type DashboardData = {
  students: StudentListItem[]
  totalStudents: number
  progress: LearningProgressOverview
  teachers: TeacherListItem[]
  activities: ClassActivityItem[]
  allocation: ClassroomAllocationView
  schedule: SchoolClassSchedulePlan[]
}

const divisions: Division[] = ['A', 'B', 'C', 'D']

function isDivision(value: string): value is Division {
  return value === 'A' || value === 'B' || value === 'C' || value === 'D'
}

function labelForGrade(grade: number) {
  return `Class ${grade}`
}

function assignedTeachersFor(teacher: TeacherListItem, grade: number, division?: Division) {
  const assignments = teacher.assignedClasses?.length
    ? teacher.assignedClasses
    : teacher.assignedGrade === undefined
      ? []
      : [{ grade: teacher.assignedGrade, division: undefined }]
  return assignments.filter((assignment) =>
    assignment.grade === grade && (!division || !assignment.division || assignment.division === division),
  )
}

function formatTime(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Time not recorded'
    : new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(date)
}

export function GradeDashboard({ grade, initialDivision }: { grade: number; initialDivision?: Division }) {
  const router = useRouter()
  const { session } = useAuth()
  const [division, setDivision] = useState<Division | ''>(initialDivision || '')
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const principalOnly = session?.role === 'TEACHER'

  useEffect(() => {
    if (principalOnly) {
      setLoading(false)
      return
    }
    let active = true
    const now = new Date()
    const end = new Date(now)
    end.setDate(now.getDate() + 30)
    setLoading(true)
    setError('')
    void Promise.all([
      schoolService.listStudents({ grade, division: division || undefined, status: 'active', page: 1, limit: 8 }),
      schoolService.getLearningProgressOverview({ grade, division: division || undefined }),
      schoolService.listTeachers({ grade }),
      schoolService.getClassActivities(grade, division || undefined),
      schoolService.getClassroomAllocation(),
      schoolService.getClassSchedule({
        grade,
        division: division || undefined,
        from: now.toISOString(),
        to: end.toISOString(),
      }),
    ]).then(([roster, progress, teachers, activities, allocation, schedule]) => {
      if (!active) return
      setData({
        students: roster.students,
        totalStudents: roster.total,
        progress,
        teachers: teachers.filter((teacher) => assignedTeachersFor(teacher, grade, division || undefined).length > 0),
        activities: activities.sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt)).slice(0, 6),
        allocation,
        schedule,
      })
    }).catch((cause: unknown) => {
      console.error('Failed to load class dashboard', cause)
      if (active) setError('Class data could not be loaded. Please retry.')
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [division, grade, principalOnly, reload])

  const unassignedCount = useMemo(() => (data?.allocation.sections || [])
    .filter((section) => section.grade === grade && section.division === null)
    .reduce((total, section) => total + section.activeStudentCount, 0), [data, grade])

  function changeDivision(value: string) {
    const nextDivision = isDivision(value) ? value : ''
    setDivision(nextDivision)
    router.replace(`/school/classes/grade/${grade}${nextDivision ? `?division=${nextDivision}` : ''}`)
  }

  return (
    <SchoolShell title={`${labelForGrade(grade)} dashboard`} subtitle="Review the live roster, assigned teachers, verified learning, and scheduled plans for this class.">
      <main className="grade-dashboard" aria-busy={loading}>
        <Link className="grade-dashboard__back" href="/school/classes"><ArrowLeft size={15} /> Back to All Classes</Link>
        <section className="grade-dashboard__hero">
          <div className="grade-dashboard__hero-icon"><GraduationCap size={24} /></div>
          <div>
            <span className="grade-dashboard__eyebrow">CLASSROOM OVERVIEW</span>
            <h2>{labelForGrade(grade)}{division ? ` · Division ${division}` : ''}</h2>
            <p>Student division is a separate assignment. Legacy class labels remain unchanged and unassigned students are shown explicitly.</p>
          </div>
          <div className="grade-dashboard__selectors">
            <label>
              <span>Class</span>
              <select aria-label="Select class" value={grade} onChange={(event) => {
                const nextGrade = Number(event.target.value)
                router.push(nextGrade === 0 ? '/school/kg-management' : nextGrade === 2 ? '/school/class-2-dashboard' : `/school/classes/grade/${nextGrade}`)
              }}>
                {Array.from({ length: 10 }, (_, index) => index + 1).map((value) => <option key={value} value={value}>{labelForGrade(value)}</option>)}
              </select>
            </label>
            <label>
              <span>Division</span>
              <select aria-label="Select division" value={division} onChange={(event) => changeDivision(event.target.value)}>
                <option value="">All divisions</option>
                {divisions.map((value) => <option key={value} value={value}>Division {value}</option>)}
              </select>
            </label>
          </div>
        </section>

        {principalOnly ? <section className="grade-dashboard__message" role="alert">This dashboard is available to school administrators.</section> : null}
        {error ? <section className="grade-dashboard__message grade-dashboard__message--error" role="alert">{error}<button type="button" onClick={() => setReload((count) => count + 1)}>Retry</button></section> : null}
        {loading && !data ? <section className="grade-dashboard__message" role="status">Loading class records…</section> : null}
        {data ? <>
          <section className="grade-dashboard__metrics" aria-label="Class summary">
            <Metric icon={<UsersRound size={18} />} label="Active students" value={data.progress.metrics.enrolledStudents} note={`${data.totalStudents} matching profiles`} />
            <Metric icon={<Activity size={18} />} label="Students with activity" value={data.progress.metrics.studentsWithLearningActivity} note="Actual recorded learning activity" />
            <Metric icon={<BookOpen size={18} />} label="Verified completions" value={data.progress.metrics.uniqueVerifiedLevelCompletions} note="Verified level completions" />
            <Metric icon={<CalendarClock size={18} />} label="Scheduled plans" value={data.schedule.length} note="Next 30 days · real teacher plans" />
          </section>

          {!division && unassignedCount > 0 ? <section className="grade-dashboard__notice" role="status">
            {unassignedCount} active student{unassignedCount === 1 ? '' : 's'} still need an explicit division assignment.
            <Link href={`/school/students?grade=${grade}`}>Review student assignments <ArrowRight size={14} /></Link>
          </section> : null}

          <div className="grade-dashboard__columns">
            <section className="grade-dashboard__panel">
              <div className="grade-dashboard__panel-heading"><div><h3>Student roster</h3><p>{data.totalStudents} active students match this selection.</p></div><Link href={`/school/students?grade=${grade}${division ? `&division=${division}` : ''}`}>Manage roster <ArrowRight size={14} /></Link></div>
              {data.students.length ? <ul className="grade-dashboard__list">
                {data.students.map((student) => <li key={student.id}>
                  <Link href={`/school/students/${encodeURIComponent(student.id)}`}><strong>{student.fullName}</strong><span>Roll {student.rollNumber} · {student.className || 'No legacy class label'}{student.division ? ` · Division ${student.division}` : ' · Division unassigned'}</span></Link>
                  <small>{student.progress?.attemptCount ? `${student.progress.accuracy}% recorded accuracy` : 'No activity attempts'}</small>
                </li>)}
              </ul> : <p className="grade-dashboard__empty">No active students are assigned to this selection.</p>}
            </section>

            <section className="grade-dashboard__panel">
              <div className="grade-dashboard__panel-heading"><div><h3>Teacher assignments</h3><p>Current assignments from school allocation.</p></div><Link href="/school/classroom-allocation">Manage teachers <ArrowRight size={14} /></Link></div>
              {data.teachers.length ? <ul className="grade-dashboard__list">
                {data.teachers.map((teacher) => <li key={teacher.id}>
                  <div><strong>{teacher.name}</strong><span>{assignedTeachersFor(teacher, grade, division || undefined).map((assignment) => `${assignment.division ? `Division ${assignment.division}` : 'All divisions'}${assignment.sectionName ? ` · ${assignment.sectionName}` : ''}`).join(' · ')}</span></div>
                  <small>{teacher.status}</small>
                </li>)}
              </ul> : <p className="grade-dashboard__empty">No teacher assignment matches this selection.</p>}
            </section>

            <section className="grade-dashboard__panel">
              <div className="grade-dashboard__panel-heading"><div><h3>Upcoming teaching plans</h3><p>Scheduled plans recorded by assigned teachers.</p></div></div>
              {data.schedule.length ? <ul className="grade-dashboard__list">
                {data.schedule.slice(0, 6).map((plan) => <li key={plan.id}>
                  <div><strong>{plan.title}</strong><span>{plan.teacherName} · {plan.sectionName || 'All sections'}{plan.division ? ` · Division ${plan.division}` : ''}</span></div>
                  <small>{formatTime(plan.plannedAt)}</small>
                </li>)}
              </ul> : <p className="grade-dashboard__empty">No teaching plans are scheduled for the next 30 days.</p>}
            </section>

            <section className="grade-dashboard__panel">
              <div className="grade-dashboard__panel-heading"><div><h3>Recent learning activity</h3><p>Recorded activity; no marks or attendance are inferred.</p></div><Link href={`/school/reports?grade=${grade}${division ? `&division=${division}` : ''}`}>View reports <ArrowRight size={14} /></Link></div>
              {data.activities.length ? <ul className="grade-dashboard__list">
                {data.activities.map((activity) => <li key={`${activity.source}-${activity.id}`}>
                  <div><strong>{activity.studentName}</strong><span>{activity.activityTitle} · {activity.levelTitle}</span></div>
                  <small>{activity.outcome} · {formatTime(activity.createdAt)}</small>
                </li>)}
              </ul> : <p className="grade-dashboard__empty">No learning activity has been recorded for this selection.</p>}
            </section>
          </div>
        </> : null}
      </main>
    </SchoolShell>
  )
}

function Metric({ icon, label, value, note }: { icon: ReactNode; label: string; value: number; note: string }) {
  return <article className="grade-dashboard__metric">{icon}<span>{label}</span><strong>{value}</strong><small>{note}</small></article>
}
