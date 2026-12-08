'use client'

import { Suspense, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpenCheck,
  CalendarDays,
  Clock3,
  GraduationCap,
  RefreshCw,
  Users,
  UsersRound,
} from 'lucide-react'
import { SchoolShell } from '@/components/school/school-shell'
import { useAuth } from '@/components/auth/auth-provider'
import {
  schoolService,
  type ClassActivityItem,
  type LearningProgressOverview,
  type StudentListItem,
  type TeacherListItem,
} from '@/services/school-service'
import './class-2-dashboard.css'

type DashboardData = {
  students: StudentListItem[]
  totalStudents: number
  progress: LearningProgressOverview
  teachers: TeacherListItem[]
  activities: ClassActivityItem[]
}

type Division = 'A' | 'B' | 'C' | 'D'

function isDivision(value: string | null): value is Division {
  return value === 'A' || value === 'B' || value === 'C' || value === 'D'
}

async function loadClass2Students(division?: Division): Promise<{ students: StudentListItem[]; total: number }> {
  const firstPage = await schoolService.listStudents({ grade: 2, division, status: 'active', page: 1, limit: 100 })
  const pageCount = Math.ceil(firstPage.total / 100)
  const remainingPages: Array<Awaited<ReturnType<typeof schoolService.listStudents>>> = []
  for (let firstPageNumber = 2; firstPageNumber <= pageCount; firstPageNumber += 5) {
    const pageNumbers = Array.from(
      { length: Math.min(5, pageCount - firstPageNumber + 1) },
      (_, index) => firstPageNumber + index,
    )
    const pageBatch = await Promise.all(pageNumbers.map((page) =>
      schoolService.listStudents({ grade: 2, division, status: 'active', page, limit: 100 }),
    ))
    remainingPages.push(...pageBatch)
  }

  return {
    students: [firstPage, ...remainingPages].flatMap((page) => page.students),
    total: firstPage.total,
  }
}

function class2Assignments(teacher: TeacherListItem, division?: Division): NonNullable<TeacherListItem['assignedClasses']> {
  if (teacher.assignedClasses?.length) {
    return teacher.assignedClasses.filter((assignment) =>
      assignment.grade === 2 && (!division || !assignment.division || assignment.division === division),
    )
  }
  return teacher.assignedGrade === 2
    ? [{ grade: teacher.assignedGrade, className: teacher.assignedClassName }]
    : []
}

function formatCompletionDate(value: string | null) {
  if (!value) return 'Date not recorded'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Date not recorded'
    : new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(date)
}

function formatActivityDate(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Time not recorded'
    : new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(date)
}

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
}

export default function Class2DashboardPage() {
  return (
    <Suspense fallback={<div className="class2-dashboard" role="status">Loading Class 2 dashboard…</div>}>
      <Class2DashboardContent />
    </Suspense>
  )
}

function Class2DashboardContent() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const { session } = useAuth()
  const requestedDivision = searchParams.get('division')
  const initialDivision = isDivision(requestedDivision) ? requestedDivision : ''
  const [division, setDivision] = useState<Division | ''>(initialDivision)
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let active = true
    async function load() {
      setLoading(true)
      setError('')
      try {
        const [roster, progress, teachers, activities] = await Promise.all([
          loadClass2Students(division || undefined),
          schoolService.getLearningProgressOverview({ grade: 2, division: division || undefined }),
          schoolService.listTeachers({ grade: 2 }),
          schoolService.getClassActivities(2, division || undefined),
        ])
        if (active) {
          setData({
            students: roster.students,
            totalStudents: roster.total,
            progress,
            teachers,
            activities,
          })
        }
      } catch (reason) {
        if (active) {
          console.error('Failed to load Class 2 dashboard', reason)
          setError('Class 2 dashboard data could not be loaded. Please try again.')
        }
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => { active = false }
  }, [division, reload])

  const assignedTeachers = useMemo(
    () => (data?.teachers ?? []).flatMap((teacher) => {
      const assignments = class2Assignments(teacher, division || undefined)
      return assignments.length ? [{ teacher, assignments }] : []
    }),
    [data?.teachers, division],
  )
  const sections = useMemo(() => {
    const names = new Set<string>()
    for (const student of data?.students ?? []) {
      if (student.className?.trim()) names.add(student.className.trim())
    }
    for (const { assignments } of assignedTeachers) {
      for (const assignment of assignments) {
        if (assignment.sectionName?.trim()) names.add(assignment.sectionName.trim())
      }
    }
    return [...names].sort((a, b) => a.localeCompare(b))
  }, [assignedTeachers, data?.students])

  const metrics = data?.progress.metrics

  return (
    <SchoolShell
      title="Class 2 Dashboard"
      subtitle={`A live view of Class 2 at ${session?.school?.name || 'your school'}.`}
    >
      <main className="class2-dashboard" aria-label="Class 2 dashboard" aria-busy={loading}>
        <Link className="class2-back-link" href="/school/classes"><ArrowLeft size={15} /> Back to All Classes</Link>
        <section className="class2-hero" aria-labelledby="class2-hero-title">
          <div className="class2-hero__copy">
            <span className="class2-eyebrow"><GraduationCap size={15} /> CLASSROOM SNAPSHOT</span>
            <h2 id="class2-hero-title">A clearer view of every learner.</h2>
            <p>Explore the active roster, assigned teachers, sections and verified learning milestones for Class 2.</p>
            <label className="class2-division-filter">
              <span>Division</span>
              <select aria-label="Select Class 2 division" value={division} onChange={(event) => {
                const nextDivision = isDivision(event.target.value) ? event.target.value : ''
                setDivision(nextDivision)
                router.replace(`/school/class-2-dashboard${nextDivision ? `?division=${nextDivision}` : ''}`)
              }}>
                <option value="">All divisions</option>
                {(['A', 'B', 'C', 'D'] as const).map((value) => (
                  <option key={value} value={value}>Division {value}</option>
                ))}
              </select>
            </label>
            <div className="class2-hero__actions">
              <Link href={`/school/students?grade=2${division ? `&division=${division}` : ''}`} className="class2-button class2-button--light">
                <UsersRound size={16} /> View Class 2 students
              </Link>
              <Link href={`/school/reports?grade=2${division ? `&division=${division}` : ''}`} className="class2-button class2-button--outline">
                Learning progress <ArrowRight size={16} />
              </Link>
            </div>
          </div>
          <div className="class2-hero__mark" aria-hidden="true">
            <BookOpenCheck size={52} strokeWidth={1.35} />
            <span>02</span>
          </div>
        </section>

        {error ? (
          <section className="class2-error" role="alert">
            <div>
              <strong>We couldn’t open the Class 2 dashboard</strong>
              <p>{error}</p>
            </div>
            <button type="button" onClick={() => setReload((value) => value + 1)}>
              <RefreshCw size={15} /> Try again
            </button>
          </section>
        ) : null}

        <section className="class2-metrics" aria-label="Class 2 metrics">
          <MetricCard
            icon={<Users size={19} />}
            label="Active learners"
            value={loading ? '…' : error && !data ? '—' : String(data?.totalStudents ?? 0)}
            note="Current Class 2 roster"
            tone="blue"
          />
          <MetricCard
            icon={<Activity size={19} />}
            label="Learners with activity"
            value={loading ? '…' : error && !data ? '—' : String(metrics?.studentsWithLearningActivity ?? 0)}
            note="Recorded learning activity"
            tone="violet"
          />
          <MetricCard
            icon={<Award size={19} />}
            label="Verified level completions"
            value={loading ? '…' : error && !data ? '—' : String(metrics?.uniqueVerifiedLevelCompletions ?? 0)}
            note="Unique completed levels"
            tone="green"
          />
          <MetricCard
            icon={<Clock3 size={19} />}
            label="Learning time"
            value={loading ? '…' : error && !data ? '—' : metrics?.timeSpentMinutes == null ? '—' : `${metrics.timeSpentMinutes} min`}
            note="Recorded for this class"
            tone="amber"
          />
        </section>

        <section className="class2-insights" aria-label="Class 2 overview">
          <article className="class2-panel class2-progress">
            <PanelHeading
              icon={<BookOpenCheck size={18} />}
              kicker="VERIFIED LEARNING"
              title="Progress snapshot"
              detail="Based on recorded, verified learning progress for Class 2."
            />
            {loading ? (
              <div className="class2-placeholder" role="status">Loading verified progress…</div>
            ) : error && !data ? (
              <div className="class2-placeholder">Verified progress could not be loaded.</div>
            ) : metrics ? (
              <div className="class2-progress__grid">
                <ProgressStat label="In progress" value={metrics.studentsInProgress} />
                <ProgressStat label="Completed at least one level" value={metrics.studentsWhoCompletedAtLeastOneLevel} />
                <ProgressStat label="All-time learners with activity" value={metrics.activeLearnersInPeriod} />
                <ProgressStat label="Assigned Class 2 teachers" value={metrics.teacherCount} />
              </div>
            ) : (
              <div className="class2-placeholder">Verified progress is not available.</div>
            )}
          </article>

          <article className="class2-panel class2-sections">
            <PanelHeading
              icon={<UsersRound size={18} />}
              kicker="CLASS ORGANIZATION"
              title="Sections & teaching team"
              detail="Section names and assignments reported by your school."
            />
            {loading ? (
              <div className="class2-placeholder" role="status">Loading class details…</div>
            ) : error && !data ? (
              <div className="class2-placeholder">Class details could not be loaded.</div>
            ) : (
              <>
                <div className="class2-section-list" aria-label="Available Class 2 sections">
                  {sections.length ? sections.map((section) => (
                    <span className="class2-section-chip" key={section}>{section}</span>
                  )) : <span className="class2-muted">No section names are recorded.</span>}
                </div>
                <div className="class2-teacher-list">
                  {assignedTeachers.length ? assignedTeachers.map(({ teacher, assignments }) => (
                    <div className="class2-teacher" key={teacher.id}>
                      <span className="class2-teacher__avatar">{initials(teacher.name)}</span>
                      <div className="class2-teacher__copy">
                        <strong>{teacher.name}</strong>
                        <span>{teacher.email}</span>
                        <small>
                          {assignments.map((assignment) =>
                            assignment.sectionName || assignment.className || 'Class 2 assignment',
                          ).join(' · ')}
                        </small>
                      </div>
                      <span className={`class2-status class2-status--${teacher.status}`}>{teacher.status}</span>
                    </div>
                  )) : <div className="class2-placeholder">No teacher assignment for Class 2 is recorded.</div>}
                </div>
              </>
            )}
          </article>
        </section>

        <section className="class2-lower-grid">
          <article className="class2-panel class2-roster">
            <PanelHeading
              icon={<Users size={18} />}
              kicker="ACTIVE ROSTER"
              title="Class 2 students"
              detail={
                loading
                  ? 'Loading the active student roster…'
                  : error && !data
                    ? 'Roster unavailable'
                    : `${data?.totalStudents ?? 0} active learners`
              }
              action={<Link href={`/school/students?grade=2${division ? `&division=${division}` : ''}`}>Manage students <ArrowRight size={14} /></Link>}
            />
            {loading ? (
              <div className="class2-roster-skeleton" role="status" aria-label="Loading student roster">
                {[0, 1, 2, 3].map((item) => <span key={item} />)}
              </div>
            ) : error && !data ? (
              <div className="class2-placeholder">The student roster could not be loaded.</div>
            ) : data?.students.length ? (
              <div className="class2-roster-list">
                {data.students.map((student) => (
                  <Link className="class2-student" href={`/school/students/${encodeURIComponent(student.id)}`} key={student.id}>
                    <span className={`class2-student__avatar${student.avatarType === 'GIRL' ? ' is-girl' : ''}`}>
                      {initials(student.fullName)}
                    </span>
                    <span className="class2-student__copy">
                      <strong>{student.fullName}</strong>
                      <small>Roll {student.rollNumber} · {student.className || 'Section not recorded'}{student.division ? ` · Division ${student.division}` : ' · Division unassigned'}</small>
                    </span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                ))}
              </div>
            ) : (
              <div className="class2-empty" role="status">
                <UsersRound size={24} />
                <strong>No active Class 2 students yet</strong>
                <p>Students will appear here when an active Class 2 roster is available.</p>
              </div>
            )}
          </article>

          <article className="class2-panel class2-completions">
            <PanelHeading
              icon={<CalendarDays size={18} />}
              kicker="RECENT MILESTONES"
              title="Verified completions"
              detail={`Latest level completions recorded for Class 2${division ? ` · Division ${division}` : ''}.`}
              action={<Link href={`/school/reports?grade=2${division ? `&division=${division}` : ''}`}>Open reports <ArrowRight size={14} /></Link>}
            />
            {loading ? (
              <div className="class2-placeholder" role="status">Loading verified milestones…</div>
            ) : error && !data ? (
              <div className="class2-placeholder">Verified milestones could not be loaded.</div>
            ) : data?.progress.recentCompletions.length ? (
              <div className="class2-completion-list">
                {data.progress.recentCompletions.slice(0, 6).map((completion, index) => (
                  <div className="class2-completion" key={`${completion.studentId}-${completion.levelId}-${index}`}>
                    <span className="class2-completion__icon"><Award size={16} /></span>
                    <div>
                      <strong>{completion.fullName}</strong>
                      <span>{completion.levelTitle}</span>
                      <small>
                        {completion.className || 'Section not recorded'} · {formatCompletionDate(completion.completedAt)}
                      </small>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="class2-empty class2-empty--compact" role="status">
                <BookOpenCheck size={22} />
                <strong>No verified completions yet</strong>
                <p>Verified milestones will appear here when students complete a level.</p>
              </div>
            )}
          </article>
        </section>

        <section className="class2-panel class2-activities" aria-label="Recent Class 2 activities">
          <PanelHeading
            icon={<Activity size={18} />}
            kicker="RECENT LEARNING ACTIVITY"
            title="Classroom activity"
            detail="Recorded curriculum and KG learning attempts for Class 2."
          />
          {loading ? (
            <div className="class2-placeholder" role="status">Loading recent class activity…</div>
          ) : error && !data ? (
            <div className="class2-placeholder">Recent class activity could not be loaded.</div>
          ) : data?.activities.length ? (
            <div className="class2-activity-list">
              {data.activities.slice(0, 6).map((activity) => (
                <Link
                  className="class2-activity"
                  href={`/school/students/${encodeURIComponent(activity.studentId)}`}
                  key={`${activity.source}-${activity.id}`}
                >
                  <span className="class2-activity__icon"><Activity size={15} /></span>
                  <span className="class2-activity__copy">
                    <strong>{activity.studentName}</strong>
                    <small>{activity.activityTitle} · {activity.levelTitle}</small>
                  </span>
                  <span className="class2-activity__meta">{activity.outcome} · {formatActivityDate(activity.createdAt)}</span>
                </Link>
              ))}
            </div>
          ) : (
            <div className="class2-empty class2-empty--compact" role="status">
              <Activity size={22} />
              <strong>No Class 2 learning activity yet</strong>
              <p>Recorded activities will appear here when available.</p>
            </div>
          )}
        </section>

        <p className="class2-attendance-note">
          Attendance summaries are unavailable because Talkora does not currently record attendance.
        </p>

        <nav className="class2-quick-links" aria-label="Class 2 quick actions">
          <Link href={`/school/students?grade=2${division ? `&division=${division}` : ''}`}><UsersRound size={17} /> Browse roster <ArrowRight size={15} /></Link>
          <Link href="/school/teachers"><GraduationCap size={17} /> Manage teachers <ArrowRight size={15} /></Link>
          <Link href={`/school/reports?grade=2${division ? `&division=${division}` : ''}`}><BookOpenCheck size={17} /> View learning reports <ArrowRight size={15} /></Link>
        </nav>
      </main>
    </SchoolShell>
  )
}

function MetricCard({
  icon,
  label,
  value,
  note,
  tone,
}: {
  icon: React.ReactNode
  label: string
  value: string
  note: string
  tone: 'blue' | 'violet' | 'green' | 'amber'
}) {
  return (
    <article className="class2-metric">
      <span className={`class2-metric__icon class2-metric__icon--${tone}`}>{icon}</span>
      <div>
        <span className="class2-metric__label">{label}</span>
        <strong>{value}</strong>
        <small>{note}</small>
      </div>
    </article>
  )
}

function PanelHeading({
  icon,
  kicker,
  title,
  detail,
  action,
}: {
  icon: React.ReactNode
  kicker: string
  title: string
  detail: string
  action?: React.ReactNode
}) {
  return (
    <div className="class2-panel__heading">
      <span className="class2-panel__icon">{icon}</span>
      <div className="class2-panel__heading-copy">
        <span className="class2-eyebrow">{kicker}</span>
        <h3>{title}</h3>
        <p>{detail}</p>
      </div>
      {action ? <div className="class2-panel__action">{action}</div> : null}
    </div>
  )
}

function ProgressStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="class2-progress-stat">
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  )
}
