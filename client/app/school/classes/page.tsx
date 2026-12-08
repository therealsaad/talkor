'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import {
  Activity,
  ArrowRight,
  BookOpen,
  BookOpenCheck,
  CalendarDays,
  GraduationCap,
  RotateCw,
  Search,
  UserCheck,
  UsersRound,
} from 'lucide-react'
import { SchoolShell } from '@/components/school/school-shell'
import { curriculumService, type CurriculumClass } from '@/services/curriculum-service'
import {
  schoolService,
  type AnalyticsOverview,
  type ClassActivityItem,
  type ClassRosterSummary,
  type LearningProgressOverview,
  type SchoolOverview,
  type TeacherListItem,
} from '@/services/school-service'
import { gradeLabel, gradeLongLabel } from '@/lib/grade-label'
import './classes.css'

const CLASS_SELECTOR_GRADES = Array.from({ length: 11 }, (_, grade) => grade)

type ClassesData = {
  classes: CurriculumClass[]
  overview: SchoolOverview
  rosterSummary: ClassRosterSummary
  progress: LearningProgressOverview
  analytics: AnalyticsOverview
  teachers: TeacherListItem[]
  kgTeachers: TeacherListItem[]
  activities: ClassActivityItem[]
}

function classHref(grade: number) {
  if (grade === 0) return '/school/kg-management'
  if (grade === 2) return '/school/class-2-dashboard'
  return `/school/students?grade=${grade}`
}

function assignedTeachersFor(teacher: TeacherListItem, grade: number) {
  const assignments = teacher.assignedClasses?.length
    ? teacher.assignedClasses
    : teacher.assignedGrade === undefined
      ? []
      : [{ grade: teacher.assignedGrade, className: teacher.assignedClassName }]
  return assignments.filter((assignment) => assignment.grade === grade)
}

function formatTime(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Time not recorded'
    : new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(date)
}

export default function SchoolClassesPage() {
  const [data, setData] = useState<ClassesData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [selectedGrade, setSelectedGrade] = useState<number | 'all'>('all')
  const [search, setSearch] = useState('')

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')

    Promise.all([
      curriculumService.getClasses(),
      schoolService.getOverview(),
      schoolService.getClassRosterSummary(),
      schoolService.getLearningProgressOverview(),
      schoolService.getAnalytics(),
      schoolService.listTeachers(),
      schoolService.listTeachers({ grade: 0 }),
    ])
      .then(async ([classes, overview, rosterSummary, progress, analytics, teachers, kgTeachers]) => {
        const activityPages = await Promise.all(classes.map((klass) => schoolService.getClassActivities(klass.grade)))
        const activities = activityPages.flat().sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
        if (active) setData({ classes, overview, rosterSummary, progress, analytics, teachers, kgTeachers, activities })
      })
      .catch((cause: unknown) => {
        console.error('Failed to load all-classes dashboard', cause)
        if (active) setError('Class management data could not be loaded. Please try again.')
      })
      .finally(() => { if (active) setLoading(false) })

    return () => { active = false }
  }, [reload])

  const rows = useMemo(() => {
    if (!data) return []
    const query = search.trim().toLocaleLowerCase()
    return data.classes
      .filter((klass) => selectedGrade === 'all' || klass.grade === selectedGrade)
      .filter((klass) => !query || klass.name.toLocaleLowerCase().includes(query) || gradeLongLabel(klass.grade).toLocaleLowerCase().includes(query))
      .map((klass) => {
        const progress = data.progress.gradeBreakdown.find((row) => row.grade === klass.grade)
        const roster = data.rosterSummary.classes.find((row) => row.grade === klass.grade)
        const analytics = data.analytics.gradeBreakdown.find((row) => row.grade === klass.grade)
        const teachers = klass.grade === 0
          ? data.kgTeachers
          : data.teachers.filter((teacher) => assignedTeachersFor(teacher, klass.grade).length > 0)
        return {
          klass,
          progress,
          roster,
          analytics,
          teachers,
          activities: data.activities.filter((activity) => activity.grade === klass.grade),
        }
      })
  }, [data, search, selectedGrade])

  const activeAssignedTeacherIds = useMemo(() => {
    if (!data) return new Set<string>()
    const assigned = new Set<string>()
    for (const teacher of data.teachers) {
      if (teacher.status === 'active' && teacher.teacherScope !== 'KG_A' &&
        Array.from({ length: 10 }, (_, index) => index + 1)
          .some((grade) => assignedTeachersFor(teacher, grade).length > 0)) {
        assigned.add(teacher.id)
      }
    }
    for (const teacher of data.kgTeachers) {
      if (teacher.status === 'active') assigned.add(teacher.id)
    }
    return assigned
  }, [data])

  const visibleActivities = useMemo(() => {
    if (!data) return []
    return data.activities
      .filter((activity) => selectedGrade === 'all' || activity.grade === selectedGrade)
      .slice(0, 8)
  }, [data, selectedGrade])

  return (
    <SchoolShell
      title="All Classes"
      subtitle="A live overview of class rosters, teaching assignments, and recorded learning."
    >
      <main className="school-classes" aria-label="All classes management" aria-busy={loading}>
        <section className="school-classes__intro" aria-labelledby="school-classes-heading">
          <div className="school-classes__intro-icon" aria-hidden="true">
            <GraduationCap size={25} strokeWidth={1.8} />
          </div>
          <div>
            <span className="school-classes__eyebrow">PRINCIPAL CLASSROOM OVERVIEW</span>
            <h2 id="school-classes-heading">Every class, one clear view.</h2>
            <p>Explore real student counts, teacher assignments, and verified learning activity from KG through Class 10.</p>
          </div>
          <Link className="school-classes__intro-action" href="/school/students">
            Manage students <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </section>

        {loading && data ? <p className="school-classes__refreshing" role="status">Refreshing class data…</p> : null}
        {error && data ? (
          <section className="school-classes__message school-classes__message--error" role="alert">
            <div className="school-classes__message-icon"><BookOpen size={22} /></div>
            <div><h2>Some class data may be out of date</h2><p>{error}</p></div>
            <button type="button" onClick={() => setReload((value) => value + 1)}>Try again</button>
          </section>
        ) : null}

        {loading && !data ? (
          <div className="school-classes__grid" role="status" aria-label="Loading classes" aria-busy="true">
            {[0, 1, 2].map((item) => (
              <div className="school-class-skeleton" key={item}>
                <span />
                <span />
                <span />
              </div>
            ))}
          </div>
        ) : error && !data ? (
          <section className="school-classes__message school-classes__message--error" role="alert">
            <div className="school-classes__message-icon"><BookOpen size={22} /></div>
            <div>
              <h2>We couldn’t open class management</h2>
              <p>{error}</p>
            </div>
            <button type="button" onClick={() => setReload((value) => value + 1)}>
              <RotateCw size={16} aria-hidden="true" />
              Try again
            </button>
          </section>
        ) : data ? (
          <>
            <section className="school-classes__metrics" aria-label="School class summary">
              <Metric icon={<UsersRound size={18} />} label="Total student profiles" value={data.rosterSummary.totalStudents} note="Active and inactive, across classes" />
              <Metric icon={<GraduationCap size={18} />} label="Teachers" value={data.overview.teacherCount} note="Active teacher accounts" />
              <Metric icon={<UserCheck size={18} />} label="Assigned teachers" value={activeAssignedTeacherIds.size} note="Active teachers with a class assignment" />
              <article className="school-classes__metric school-classes__metric--unavailable">
                <CalendarDays size={18} aria-hidden="true" />
                <span>Attendance</span>
                <strong>Not tracked</strong>
                <small>Talkora does not currently record attendance</small>
              </article>
            </section>

            <section className="school-classes__insight-bar" aria-label="Verified school learning summary">
              <div>
                <span className="school-classes__insight-icon"><BookOpenCheck size={18} /></span>
                <span><strong>{data.progress.metrics.uniqueVerifiedLevelCompletions}</strong><small>Verified level completions</small></span>
              </div>
              <div>
                <span className="school-classes__insight-icon school-classes__insight-icon--activity"><Activity size={18} /></span>
                <span><strong>{data.progress.metrics.studentsWithLearningActivity}</strong><small>Students with recorded activity</small></span>
              </div>
              <p>Academic accuracy below is based on actual recorded activity attempts. No attendance or marks are inferred.</p>
            </section>

            <section className="school-classes__directory" aria-label="Class directory">
              <div className="school-classes__toolbar">
                <div>
                  <span className="school-classes__eyebrow">CLASS DIRECTORY</span>
                  <h2>Manage your classes</h2>
                  <p>{data.classes.length} active curriculum {data.classes.length === 1 ? 'class' : 'classes'} available</p>
                </div>
                <div className="school-classes__filters">
                  <label>
                    <span className="school-classes__sr-only">Select class</span>
                    <select
                      aria-label="Select class"
                      value={selectedGrade}
                      onChange={(event) => setSelectedGrade(event.target.value === 'all' ? 'all' : Number(event.target.value))}
                    >
                      <option value="all">All Classes</option>
                      {CLASS_SELECTOR_GRADES.map((grade) => <option key={grade} value={grade}>{gradeLabel(grade)}</option>)}
                    </select>
                  </label>
                  <label className="school-classes__search">
                    <Search size={16} aria-hidden="true" />
                    <span className="school-classes__sr-only">Search classes</span>
                    <input
                      type="search"
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                      placeholder="Search classes"
                      aria-label="Search classes"
                    />
                  </label>
                </div>
              </div>

              {data.classes.length === 0 ? (
                <section className="school-classes__message" role="status">
                  <div className="school-classes__message-icon"><BookOpen size={22} /></div>
                  <div>
                    <h2>No active curriculum classes yet</h2>
                    <p>Class cards will appear when curriculum classes are available.</p>
                  </div>
                </section>
              ) : rows.length === 0 ? (
                <section className="school-classes__message" role="status">
                  <div className="school-classes__message-icon"><Search size={22} /></div>
                  <div>
                    <h2>No matching classes</h2>
                    <p>Adjust your class selection or search term.</p>
                  </div>
                  <button type="button" onClick={() => { setSelectedGrade('all'); setSearch('') }}>Clear filters</button>
                </section>
              ) : (
                <div className="school-classes__grid" aria-label="Available classes">
                  {rows.map(({ klass, progress, roster, analytics, teachers, activities }) => (
                    <article className="school-class-card" key={klass.id}>
                      <div className="school-class-card__top">
                        <span className="school-class-card__grade">
                          <GraduationCap size={15} aria-hidden="true" />
                          {gradeLongLabel(klass.grade)}
                        </span>
                        <span className="school-class-card__icon" aria-hidden="true"><BookOpen size={20} /></span>
                      </div>
                      <div className="school-class-card__body">
                        <h3>{klass.name}</h3>
                        <div className="school-class-card__stats">
                          <div><small>Total students</small><strong>{roster?.totalStudents ?? 0}</strong><em>{roster?.activeStudents ?? 0} active · {roster?.inactiveStudents ?? 0} inactive</em></div>
                          <div><small>Learning activity</small><strong>{progress?.studentsWithLearningActivity ?? 0}</strong></div>
                          <div><small>Verified completions</small><strong>{progress?.uniqueVerifiedLevelCompletions ?? 0}</strong></div>
                        </div>
                        <div className="school-class-card__teacher">
                          <span>Assigned teachers</span>
                          {teachers.length ? (
                            <ul>
                              {teachers.slice(0, 2).map((teacher) => (
                                <li key={teacher.id}>
                                  <span>{teacher.name}</span>
                                  {teacher.status !== 'active' ? <small>{teacher.status}</small> : null}
                                </li>
                              ))}
                              {teachers.length > 2 ? <li className="school-class-card__more">+{teachers.length - 2} more</li> : null}
                            </ul>
                          ) : <small>No assignment recorded</small>}
                        </div>
                        <div className="school-class-card__academic">
                          <span>Academic summary</span>
                          {klass.grade === 0 ? (
                            <small>KG learning progress is reported through verified completions.</small>
                          ) : analytics?.attemptedStudentCount ? (
                            <small>{analytics.avgAccuracy}% average recorded attempt accuracy · {analytics.attemptedStudentCount} students attempted</small>
                          ) : (
                            <small>No activity attempts recorded.</small>
                          )}
                        </div>
                        <div className="school-class-card__attendance">
                          <CalendarDays size={14} aria-hidden="true" />
                          <span>Attendance not tracked</span>
                        </div>
                      </div>
                      <div className="school-class-card__activity">
                        <span><Activity size={14} aria-hidden="true" /> Recent activity</span>
                        {activities.length ? (
                          <Link href={`/school/students/${encodeURIComponent(activities[0].studentId)}`}>
                            {activities[0].studentName}: {activities[0].activityTitle}
                          </Link>
                        ) : <small>No recent activity recorded.</small>}
                      </div>
                      <div className="school-class-card__actions">
                        <Link className="school-class-card__secondary" href={`/school/reports?grade=${klass.grade}`}>
                          Class reports
                        </Link>
                        <Link className="school-class-card__secondary" href={`/school/classes/${encodeURIComponent(klass.id)}`}>
                          Preview levels
                        </Link>
                        <Link className="school-class-card__primary" href={classHref(klass.grade)}>
                          View class <ArrowRight size={16} aria-hidden="true" />
                        </Link>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            <section className="school-classes__recent" aria-labelledby="school-classes-recent-heading">
              <div className="school-classes__recent-heading">
                <div>
                  <span className="school-classes__eyebrow">LIVE LEARNING RECORDS</span>
                  <h2 id="school-classes-recent-heading">Recent class activities</h2>
                </div>
                <span>{visibleActivities.length} recent records</span>
              </div>
              {visibleActivities.length ? (
                <div className="school-classes__activity-list">
                  {visibleActivities.map((activity) => (
                    <Link
                      href={`/school/students/${encodeURIComponent(activity.studentId)}`}
                      className="school-classes__activity"
                      key={`${activity.source}-${activity.id}`}
                    >
                      <span className="school-classes__activity-icon"><Activity size={16} aria-hidden="true" /></span>
                      <span className="school-classes__activity-copy">
                        <strong>{activity.studentName}</strong>
                        <small>{activity.grade === 0 ? 'KG' : `Class ${activity.grade}`} {activity.className ? `· ${activity.className}` : ''} · {activity.activityTitle} · {activity.levelTitle}</small>
                      </span>
                      <span className="school-classes__activity-meta">{activity.outcome} · {formatTime(activity.createdAt)}</span>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="school-classes__no-activity" role="status">No recent learning activity has been recorded for this selection.</p>
              )}
            </section>
          </>
        ) : null}
      </main>
    </SchoolShell>
  )
}

function Metric({ icon, label, value, note }: { icon: React.ReactNode; label: string; value: number; note: string }) {
  return (
    <article className="school-classes__metric">
      {icon}
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{note}</small>
    </article>
  )
}
