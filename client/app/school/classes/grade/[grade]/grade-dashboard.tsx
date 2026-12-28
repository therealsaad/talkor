'use client'

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import {
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  UsersRound,
} from 'lucide-react'
import { SchoolShell } from '@/components/school/school-shell'
import { useAuth } from '@/components/auth/auth-provider'
import { GradeCurriculumLevels } from '@/features/lessons/GradeCurriculumLevels'
import { StaffCurriculumPreviewGuard } from '@/features/lessons/StaffCurriculumPreviewGuard'
import {
  schoolService,
  type ClassActivityItem,
  type ClassroomAllocationView,
  type LearningProgressOverview,
  type SchoolAttendanceOverview,
  type SchoolClassSchedulePlan,
  type StudentListItem,
  type TeacherListItem,
} from '@/services/school-service'
import './grade-dashboard.css'

type Division = 'A' | 'B' | 'C' | 'D'
type DashboardTab = 'overview' | 'students' | 'academics' | 'attendance'

type DashboardData = {
  progress: LearningProgressOverview
  teachers: TeacherListItem[]
  activities: ClassActivityItem[]
  allocation: ClassroomAllocationView
  schedule: SchoolClassSchedulePlan[]
  attendance: SchoolAttendanceOverview
}

type StudentPage = {
  students: StudentListItem[]
  total: number
}

const STUDENTS_PER_PAGE = 10
const TABS: Array<{ id: DashboardTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'students', label: 'Students' },
  { id: 'academics', label: 'Academics & activities' },
  { id: 'attendance', label: 'Attendance' },
]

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

function initials(name: string) {
  return name.trim().split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase()
}

function formatTime(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Time not recorded'
    : new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(date)
}

export function GradeDashboard({ grade, initialDivision }: { grade: number; initialDivision?: Division }) {
  const { session } = useAuth()
  const division = initialDivision
  const [loadedData, setData] = useState<{ key: string; value: DashboardData } | null>(null)
  const [loadedRoster, setRoster] = useState<{ key: string; value: StudentPage } | null>(null)
  const [rosterPage, setRosterPage] = useState(1)
  const [activeTab, setActiveTab] = useState<DashboardTab>('overview')
  const [settledDataKey, setSettledDataKey] = useState<string | null>(null)
  const [settledRosterKey, setSettledRosterKey] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<{ key: string; message: string } | null>(null)
  const [rosterLoadError, setRosterLoadError] = useState<{ key: string; message: string } | null>(null)
  const [reload, setReload] = useState(0)
  const principalOnly = session?.role === 'TEACHER'
  const query = useMemo(() => ({
    grade,
    ...(division ? { division } : {}),
  }), [division, grade])
  const rosterHref = `/school/students?grade=${grade}${division ? `&division=${division}` : ''}`
  const reportsHref = `/school/reports?grade=${grade}${division ? `&division=${division}` : ''}`
  const dataKey = JSON.stringify([grade, division, reload, principalOnly])
  const rosterKey = JSON.stringify([grade, division, rosterPage, reload, principalOnly])
  const data = loadedData?.key === dataKey ? loadedData.value : null
  const roster = loadedRoster?.key === rosterKey ? loadedRoster.value : null
  const error = loadError?.key === dataKey ? loadError.message : ''
  const rosterError = rosterLoadError?.key === rosterKey ? rosterLoadError.message : ''
  const loading = !principalOnly && settledDataKey !== dataKey
  const rosterLoading = !principalOnly && settledRosterKey !== rosterKey

  useEffect(() => {
    if (principalOnly) {
      return
    }

    let active = true
    const now = new Date()
    const scheduleEnd = new Date(now)
    scheduleEnd.setDate(now.getDate() + 30)
    const attendanceStart = new Date(now)
    attendanceStart.setDate(now.getDate() - 29)

    void (async () => {
      try {
        const [progress, teachers, activities, allocation, schedule, attendance] = await Promise.all([
          schoolService.getLearningProgressOverview(query),
          schoolService.listTeachers({ grade }),
          schoolService.getClassActivities(grade, division),
          schoolService.getClassroomAllocation(),
          schoolService.getClassSchedule({
            ...query,
            from: now.toISOString(),
            to: scheduleEnd.toISOString(),
          }),
          schoolService.getSchoolAttendanceOverview({
            ...query,
            from: attendanceStart.toISOString().slice(0, 10),
            to: now.toISOString().slice(0, 10),
          }),
        ])
        if (!active) return
        setData({
          key: dataKey,
          value: {
            progress,
            teachers: teachers.filter((teacher) => assignedTeachersFor(teacher, grade, division).length > 0),
            activities: activities
              .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
              .slice(0, 6),
            allocation,
            schedule: schedule.sort((left, right) => Date.parse(left.plannedAt) - Date.parse(right.plannedAt)).slice(0, 6),
            attendance,
          },
        })
      } catch (cause: unknown) {
        console.error('Failed to load class dashboard', cause)
        if (active) setLoadError({ key: dataKey, message: 'Class data could not be loaded. Please retry.' })
      } finally {
        if (active) setSettledDataKey(dataKey)
      }
    })()

    return () => { active = false }
  }, [dataKey, division, grade, principalOnly, query, reload])

  useEffect(() => {
    if (principalOnly) return
    let active = true
    void (async () => {
      try {
        const result = await schoolService.listStudents({
          grade,
          division,
          status: 'active',
          page: rosterPage,
          limit: STUDENTS_PER_PAGE,
        })
        if (active) setRoster({ key: rosterKey, value: { students: result.students, total: result.total } })
      } catch (cause: unknown) {
        console.error('Failed to load class student roster', cause)
        if (active) setRosterLoadError({ key: rosterKey, message: 'The student roster could not be loaded. Please retry.' })
      } finally {
        if (active) setSettledRosterKey(rosterKey)
      }
    })()
    return () => { active = false }
  }, [division, grade, principalOnly, reload, rosterKey, rosterPage])

  const unassignedCount = useMemo(() => (data?.allocation.sections || [])
    .filter((section) => section.grade === grade && section.division === null)
    .reduce((total, section) => total + section.activeStudentCount, 0), [data, grade])
  const studentPageCount = Math.ceil((roster?.total || 0) / STUDENTS_PER_PAGE)
  const dashboardTitle = `${labelForGrade(grade)}${division ? ` · Division ${division}` : ''}`
  const dashboardTabs = principalOnly ? [TABS[0]] : TABS
  return (
    <SchoolShell
      title={`${dashboardTitle} Dashboard`}
      subtitle="A live classroom view of assigned teachers, students, learning, and attendance."
    >
      <main className="grade-dashboard" aria-label={`${dashboardTitle} dashboard`} aria-busy={loading}>
        <Link className="grade-dashboard__back" href={principalOnly ? '/school/teacher-dashboard' : '/school/classes'}>
          <ArrowLeft size={15} /> {principalOnly ? 'Back to my workspace' : 'Back to All Classes'}
        </Link>

        <section className="grade-dashboard__hero" aria-labelledby="grade-dashboard-title">
          <div className="grade-dashboard__hero-icon" aria-hidden="true"><GraduationCap size={23} /></div>
          <div className="grade-dashboard__hero-copy">
            <span className="grade-dashboard__eyebrow">CLASSROOM OVERVIEW</span>
            <h2 id="grade-dashboard-title">{dashboardTitle}</h2>
            <p>Records and class activity shown here are scoped to this class and division.</p>
          </div>
          {!principalOnly ? (
            <Link className="grade-dashboard__manage-link" href="/school/classroom-allocation">
              Manage assignments <ArrowRight size={14} />
            </Link>
          ) : null}
        </section>

        {principalOnly ? <section className="grade-dashboard__message" role="status">Class records are reserved for school administrators. Assigned teachers can preview curriculum levels below.</section> : null}
        {error ? (
          <section className="grade-dashboard__message grade-dashboard__message--error" role="alert">
            <span>{error}</span>
            <button type="button" onClick={() => setReload((count) => count + 1)}>Retry</button>
          </section>
        ) : null}
        {loading && !data ? <section className="grade-dashboard__message" role="status">Loading class records…</section> : null}

        <nav className="grade-dashboard__tabs" aria-label="Class dashboard sections">
          {dashboardTabs.map((tab) => (
            <button
              type="button"
              key={tab.id}
              aria-pressed={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        {activeTab === 'overview' ? (
          <section className="grade-dashboard__tab-panel">
            <div className="grade-dashboard__metrics" aria-label="Class summary">
              <Metric icon={<UsersRound size={18} />} label="Active students" value={roster ? String(roster.total) : rosterLoading ? '…' : '—'} note="Current class roster" />
              <Metric icon={<GraduationCap size={18} />} label="Assigned teachers" value={data ? String(data.teachers.length) : loading ? '…' : '—'} note="Current school allocation" />
              <Metric icon={<CalendarDays size={18} />} label="Attendance rate" value={data?.attendance.totals.attendanceRate == null ? '—' : `${data.attendance.totals.attendanceRate}%`} note={data ? `${data.attendance.totals.finalizedSessions} finalized sessions · 30 days` : 'Recorded attendance only'} />
              <Metric icon={<CalendarClock size={18} />} label="Scheduled plans" value={data ? String(data.schedule.length) : loading ? '…' : '—'} note="Next 30 days · teaching plans" />
            </div>

            <StaffCurriculumPreviewGuard grade={grade} division={division}>
              <GradeCurriculumLevels grade={grade} division={division} />
            </StaffCurriculumPreviewGuard>

            {!division && unassignedCount > 0 ? (
              <section className="grade-dashboard__notice" role="status">
                {unassignedCount} active student{unassignedCount === 1 ? '' : 's'} still need an explicit division assignment.
                <Link href={rosterHref}>Review student assignments <ArrowRight size={14} /></Link>
              </section>
            ) : null}

            <div className="grade-dashboard__columns">
              <section className="grade-dashboard__panel">
                <PanelHeading
                  title="Teacher assignments"
                  detail="Teachers currently assigned to this class and division."
                  action={<Link href="/school/classroom-allocation">Manage teachers <ArrowRight size={14} /></Link>}
                />
                {loading && !data ? <p className="grade-dashboard__empty" role="status">Loading teacher assignments…</p> : null}
                {data?.teachers.length ? (
                  <ul className="grade-dashboard__teacher-list">
                    {data.teachers.map((teacher) => (
                      <li key={teacher.id}>
                        <span className="grade-dashboard__avatar" aria-hidden="true">{initials(teacher.name)}</span>
                        <div>
                          <strong>{teacher.name}</strong>
                          <span>{assignedTeachersFor(teacher, grade, division).map((assignment) => (
                            `${assignment.division ? `Division ${assignment.division}` : 'All divisions'}${assignment.sectionName ? ` · ${assignment.sectionName}` : ''}`
                          )).join(' · ')}</span>
                        </div>
                        <small className={`grade-dashboard__status grade-dashboard__status--${teacher.status}`}>{teacher.status}</small>
                      </li>
                    ))}
                  </ul>
                ) : data ? (
                  <p className="grade-dashboard__empty">No teacher assignment matches this selection.</p>
                ) : null}
              </section>

              <section className="grade-dashboard__panel">
                <PanelHeading
                  title="Learning snapshot"
                  detail="Verified activity recorded for this class."
                  action={<Link href={reportsHref}>Learning reports <ArrowRight size={14} /></Link>}
                />
                {data ? (
                  <div className="grade-dashboard__learning-stats">
                    <Stat label="Students with activity" value={data.progress.metrics.studentsWithLearningActivity} />
                    <Stat label="Verified completions" value={data.progress.metrics.uniqueVerifiedLevelCompletions} />
                    <Stat label="In progress" value={data.progress.metrics.studentsInProgress} />
                  </div>
                ) : loading ? <p className="grade-dashboard__empty" role="status">Loading learning records…</p> : null}
              </section>

              <section className="grade-dashboard__panel">
                <PanelHeading
                  title="Upcoming teaching plans"
                  detail="Plans recorded by teachers for the next 30 days."
                  action={<Link href="/school/academic-planner">Academic planner <ArrowRight size={14} /></Link>}
                />
                {data?.schedule.length ? (
                  <ul className="grade-dashboard__list">
                    {data.schedule.map((plan) => (
                      <li key={plan.id}>
                        <div><strong>{plan.title}</strong><span>{plan.teacherName} · {plan.sectionName || 'All sections'}</span></div>
                        <small>{formatTime(plan.plannedAt)}</small>
                      </li>
                    ))}
                  </ul>
                ) : data ? <p className="grade-dashboard__empty">No teaching plans are scheduled for the next 30 days.</p> : null}
              </section>

              <section className="grade-dashboard__panel">
                <PanelHeading
                  title="Recent class activities"
                  detail="Recorded curriculum activity, not inferred marks."
                  action={<button type="button" onClick={() => setActiveTab('academics')}>View academics <ArrowRight size={14} /></button>}
                />
                {data?.activities.length ? (
                  <ul className="grade-dashboard__list">
                    {data.activities.slice(0, 4).map((activity) => (
                      <li key={`${activity.source}-${activity.id}`}>
                        <div><strong>{activity.studentName}</strong><span>{activity.activityTitle} · {activity.levelTitle}</span></div>
                        <small>{activity.outcome} · {formatTime(activity.createdAt)}</small>
                      </li>
                    ))}
                  </ul>
                ) : data ? <p className="grade-dashboard__empty">No learning activity has been recorded for this selection.</p> : null}
              </section>
            </div>
          </section>
        ) : null}

        {activeTab === 'students' ? (
          <section className="grade-dashboard__tab-panel grade-dashboard__panel" aria-busy={rosterLoading}>
            <PanelHeading
              title="Student roster"
              detail={`${roster?.total ?? (rosterLoading ? 'Loading' : '—')} active students in ${dashboardTitle}.`}
              action={<Link href={rosterHref}>Manage roster <ArrowRight size={14} /></Link>}
            />
            {rosterError ? (
              <div className="grade-dashboard__message grade-dashboard__message--error" role="alert">
                <span>{rosterError}</span>
                <button type="button" onClick={() => setReload((count) => count + 1)}>Retry</button>
              </div>
            ) : null}
            {rosterLoading && !roster ? <p className="grade-dashboard__empty" role="status">Loading student records…</p> : null}
            {roster && roster.students.length ? (
              <>
                <div className="grade-dashboard__table-wrap">
                  <table className="grade-dashboard__table">
                    <thead>
                      <tr><th scope="col">Student</th><th scope="col">Student ID</th><th scope="col">Class / division</th><th scope="col">Learning activity</th></tr>
                    </thead>
                    <tbody>
                      {roster.students.map((student) => (
                        <tr key={student.id}>
                          <td>
                            <Link className="grade-dashboard__student-link" href={`/school/students/${encodeURIComponent(student.id)}`}>
                              <span className="grade-dashboard__avatar" aria-hidden="true">{initials(student.fullName)}</span>
                              <span>{student.fullName}<small>Roll {student.rollNumber}</small></span>
                            </Link>
                          </td>
                          <td>{student.studentCode || student.id}</td>
                          <td>{labelForGrade(student.grade)}{student.className ? ` · ${student.className}` : ''} · {student.division ? `Division ${student.division}` : 'Unassigned'}</td>
                          <td>{student.progress?.attemptCount ? `${student.progress.accuracy}% recorded accuracy` : 'No activity attempts'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="grade-dashboard__pagination" aria-label="Student roster pages">
                  <span>Page {rosterPage} of {Math.max(studentPageCount, 1)}</span>
                  <div>
                    <button type="button" aria-label="Previous students" disabled={rosterPage <= 1 || rosterLoading} onClick={() => setRosterPage((page) => page - 1)}>
                      <ChevronLeft size={16} /> Previous
                    </button>
                    <button type="button" aria-label="Next students" disabled={rosterPage >= studentPageCount || rosterLoading} onClick={() => setRosterPage((page) => page + 1)}>
                      Next <ChevronRight size={16} />
                    </button>
                  </div>
                </div>
              </>
            ) : roster && !rosterLoading ? (
              <p className="grade-dashboard__empty" role="status">No active students are assigned to this selection.</p>
            ) : null}
          </section>
        ) : null}

        {activeTab === 'academics' ? (
          <section className="grade-dashboard__tab-panel grade-dashboard__columns">
            <section className="grade-dashboard__panel">
              <PanelHeading
                title="Academic progress"
                detail="Student learning activity and completions recorded by Talkora."
                action={<Link href={reportsHref}>Open reports <ArrowRight size={14} /></Link>}
              />
              {data ? (
                <>
                  <div className="grade-dashboard__learning-stats">
                    <Stat label="Students with activity" value={data.progress.metrics.studentsWithLearningActivity} />
                    <Stat label="Verified completions" value={data.progress.metrics.uniqueVerifiedLevelCompletions} />
                    <Stat label="Students in progress" value={data.progress.metrics.studentsInProgress} />
                  </div>
                  {data.progress.recentCompletions.length ? (
                    <ul className="grade-dashboard__list">
                      {data.progress.recentCompletions.slice(0, 5).map((completion, index) => (
                        <li key={`${completion.studentId}-${completion.levelId}-${index}`}>
                          <div><strong>{completion.fullName}</strong><span>{completion.levelTitle} · {completion.className || dashboardTitle}</span></div>
                          <small>{completion.completedAt ? formatTime(completion.completedAt) : 'Date not recorded'}</small>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="grade-dashboard__empty">No verified completions are recorded for this selection.</p>}
                </>
              ) : loading ? <p className="grade-dashboard__empty" role="status">Loading academic progress…</p> : null}
            </section>

            <section className="grade-dashboard__panel">
              <PanelHeading
                title="Timetable & teaching plans"
                detail="Scheduled plans returned for this class over the next 30 days."
                action={<Link href="/school/academic-planner">Open academic planner <ArrowRight size={14} /></Link>}
              />
              {data?.schedule.length ? (
                <ul className="grade-dashboard__list">
                  {data.schedule.map((plan) => (
                    <li key={plan.id}>
                      <div><strong>{plan.title}</strong><span>{plan.objective} · {plan.teacherName}</span></div>
                      <small>{formatTime(plan.plannedAt)}</small>
                    </li>
                  ))}
                </ul>
              ) : data ? <p className="grade-dashboard__empty">No teaching plans are scheduled for the next 30 days.</p> : null}
            </section>

            <section className="grade-dashboard__panel">
              <PanelHeading
                title="Class activities"
                detail="Recent student activity recorded for this class and division."
                action={<Link href={reportsHref}>Learning reports <ArrowRight size={14} /></Link>}
              />
              {data?.activities.length ? (
                <ul className="grade-dashboard__list">
                  {data.activities.map((activity) => (
                    <li key={`${activity.source}-${activity.id}`}>
                      <Link href={`/school/students/${encodeURIComponent(activity.studentId)}`}>
                        <strong>{activity.studentName}</strong><span>{activity.activityTitle} · {activity.levelTitle}</span>
                      </Link>
                      <small>{activity.outcome} · {formatTime(activity.createdAt)}</small>
                    </li>
                  ))}
                </ul>
              ) : data ? <p className="grade-dashboard__empty">No class activities are recorded yet.</p> : null}
            </section>

            <section className="grade-dashboard__panel">
              <PanelHeading
                title="Curriculum & subjects"
                detail="Open the existing curriculum tools for published learning content and subject resources."
                action={<Link href={`/school/curriculum-map?grade=${grade}`}>Explore curriculum <ArrowRight size={14} /></Link>}
              />
              <p className="grade-dashboard__empty">Subject assignments are not included in the class allocation records.</p>
            </section>
          </section>
        ) : null}

        {activeTab === 'attendance' ? (
          <section className="grade-dashboard__tab-panel grade-dashboard__panel">
            <PanelHeading
              title="Attendance summary"
              detail={`Recorded for ${dashboardTitle} over the last 30 days. Draft sessions are excluded from the attendance rate.`}
              action={<Link href="/school/attendance-monitoring">Open attendance monitoring <ArrowRight size={14} /></Link>}
            />
            {data ? (
              <>
                <div className="grade-dashboard__attendance-stats">
                  <Stat label="Attendance rate" value={data.attendance.totals.attendanceRate === null ? 'Unavailable' : `${data.attendance.totals.attendanceRate}%`} />
                  <Stat label="Finalized sessions" value={data.attendance.totals.finalizedSessions} />
                  <Stat label="Pending drafts" value={data.attendance.totals.pendingSessions} />
                  <Stat label="Recorded student entries" value={data.attendance.totals.attendanceRecords} />
                </div>
                {data.attendance.classrooms.length ? (
                  <div className="grade-dashboard__table-wrap">
                    <table className="grade-dashboard__table">
                      <thead><tr><th scope="col">Classroom</th><th scope="col">Teachers</th><th scope="col">Sessions</th><th scope="col">Attendance</th></tr></thead>
                      <tbody>{data.attendance.classrooms.map((classroom) => (
                        <tr key={`${classroom.classId}-${classroom.sectionName || ''}`}>
                          <td>{classroom.className}{classroom.sectionName ? ` · ${classroom.sectionName}` : ''}</td>
                          <td>{classroom.teacherNames.join(', ') || 'Not recorded'}</td>
                          <td>{classroom.finalizedSessions} finalized · {classroom.pendingSessions} pending</td>
                          <td>{classroom.attendanceRate === null ? 'Unavailable' : `${classroom.attendanceRate}%`}</td>
                        </tr>
                      ))}</tbody>
                    </table>
                  </div>
                ) : <p className="grade-dashboard__empty">No attendance records are available for this selection and period.</p>}
              </>
            ) : loading ? <p className="grade-dashboard__empty" role="status">Loading attendance records…</p> : null}
          </section>
        ) : null}
      </main>
    </SchoolShell>
  )
}

function PanelHeading({
  title,
  detail,
  action,
}: {
  title: string
  detail: string
  action?: ReactNode
}) {
  return (
    <div className="grade-dashboard__panel-heading">
      <div><h3>{title}</h3><p>{detail}</p></div>
      {action ? <div className="grade-dashboard__panel-action">{action}</div> : null}
    </div>
  )
}

function Metric({ icon, label, value, note }: { icon: ReactNode; label: string; value: string; note: string }) {
  return <article className="grade-dashboard__metric">{icon}<span>{label}</span><strong>{value}</strong><small>{note}</small></article>
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return <div className="grade-dashboard__stat"><strong>{value}</strong><span>{label}</span></div>
}
