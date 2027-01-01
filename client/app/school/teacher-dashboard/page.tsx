'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { Activity, Bell, BookOpen, CheckCircle2, Clock3, KeyRound, Users } from 'lucide-react'
import { SchoolShell } from '@/components/school/school-shell'
import { useAuth } from '@/components/auth/auth-provider'
import { ApiError } from '@/lib/api-client'
import { Class2LearningMap } from '@/features/lessons/grades/class-02/Class2LearningMap'
import { formatLearningDuration } from '@/lib/learning-duration'
import { schoolService, type KGTeacherDashboard, type AnalyticsOverview } from '@/services/school-service'
import { teacherPortalService, type TeacherCalendar, type TeacherResource, type TeacherTeachingSession } from '@/services/teacher-portal-service'
import styles from '../teacher-portal.module.css'

type TeacherStudent = {
  id: string
  fullName: string
  rollNumber: string
  status: 'active' | 'inactive'
  grade: number
  className?: string
  avatarType: 'BOY' | 'GIRL'
  progress?: { completedLevels: number; attemptCount?: number; accuracy: number }
  levels?: KGTeacherDashboard['students'][number]['levels']
  attemptCounts?: KGTeacherDashboard['students'][number]['attemptCounts']
  attempts?: KGTeacherDashboard['students'][number]['attempts']
  lastLearningActivityAt?: string | null
  rewards?: KGTeacherDashboard['students'][number]['rewards']
}

export default function TeacherDashboardPage() {
  const { session, role } = useAuth()
  const isKGTeacher = session?.user?.teacherScope === 'KG_A'
  const [students, setStudents] = useState<TeacherStudent[]>([])
  const [analytics, setAnalytics] = useState<AnalyticsOverview | null>(null)
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null)
  const [total, setTotal] = useState(0)
  const [newlyAdded, setNewlyAdded] = useState<number | null>(null)
  const [notifications, setNotifications] = useState<KGTeacherDashboard['notifications']>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [assignmentPending, setAssignmentPending] = useState(false)
  const resetInFlight = useRef(false)
  const [resetting, setResetting] = useState(false)
  const [newCode, setNewCode] = useState<{ studentName: string; code: string } | null>(null)
  const [teachingCalendar, setTeachingCalendar] = useState<TeacherCalendar | null>(null)
  const [activeTeachingSession, setActiveTeachingSession] = useState<TeacherTeachingSession | null>(null)
  const [recentTeachingSessions, setRecentTeachingSessions] = useState<TeacherTeachingSession[]>([])
  const [recentTeachingResources, setRecentTeachingResources] = useState<TeacherResource[]>([])
  const [teachingSummaryError, setTeachingSummaryError] = useState('')
  const [teachingSummaryLoading, setTeachingSummaryLoading] = useState(true)
  const todayStart = new Date()
  todayStart.setHours(0, 0, 0, 0)
  const todayEnd = new Date(todayStart)
  todayEnd.setHours(23, 59, 59, 999)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    setAssignmentPending(false)
    try {
      if (isKGTeacher) {
        const dashboard = await schoolService.getKGTeacherDashboard()
        setStudents(dashboard.students.map((student) => ({ ...student, grade: 0, className: 'KG-A', avatarType: 'BOY' })))
        setTotal(dashboard.totalStudents)
        setNewlyAdded(dashboard.newlyAddedStudents)
        setNotifications(dashboard.notifications)
      } else {
        const [roster, overview, data] = await Promise.all([
          schoolService.listStudents({ limit: 100, page: 1 }),
          schoolService.getOverview(),
          schoolService.getAnalytics(),
        ])
        setAnalytics(data)
        setStudents(roster.students)
        setTotal(roster.total)
        setNewlyAdded(overview.newlyAddedStudentCount ?? null)
        setNotifications([])
      }
      setLastUpdated(new Date())
    } catch (reason) {
      if (isKGTeacher && reason instanceof ApiError && reason.status === 403) {
        setAssignmentPending(true)
        setStudents([])
        setTotal(0)
        setNotifications([])
      } else {
        setError(reason instanceof Error ? reason.message : 'Your assigned class data could not be loaded.')
      }
    } finally {
      setLoading(false)
    }
  }, [isKGTeacher])

  useEffect(() => { void load(); const timer = window.setInterval(() => { if (!document.hidden) void load() }, 60_000); return () => window.clearInterval(timer) }, [load])

  useEffect(() => {
    let active = true
    const now = new Date()
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 14, 23, 59, 59, 999)
    void Promise.all([
      teacherPortalService.getCalendar(start.toISOString(), end.toISOString()),
      teacherPortalService.getSessions('active'),
      teacherPortalService.getSessions(),
      teacherPortalService.listResources({ collection: 'recent', limit: 4 }),
    ]).then(([calendar, sessions, completed, resources]) => {
      if (!active) return
      setTeachingCalendar(calendar)
      setActiveTeachingSession(sessions[0] || null)
      setRecentTeachingSessions(completed.filter((session) => session.status !== 'active').slice(0, 3))
      setRecentTeachingResources(resources.items)
      setTeachingSummaryError('')
    }).catch((reason) => {
      if (active) setTeachingSummaryError(reason instanceof Error ? reason.message : 'Teaching workspace summary could not be loaded.')
    }).finally(() => { if (active) setTeachingSummaryLoading(false) })
    return () => { active = false }
  }, [])

  const todayPlans = teachingCalendar?.plans.filter((plan) => {
    const planned = new Date(plan.plannedAt)
    return plan.status === 'scheduled' && planned >= todayStart && planned <= todayEnd
  }) || []
  const upcomingMilestones = teachingCalendar?.milestones.filter((milestone) =>
    milestone.status === 'planned' && new Date(`${milestone.targetDate.slice(0, 10)}T12:00:00`) >= todayStart,
  ).slice(0, 3) || []
  const upcomingEvents = teachingCalendar?.events.filter((event) =>
    event.status === 'scheduled' && new Date(event.endsAt) >= todayStart,
  ).slice(0, 3) || []

  const classes = useMemo(() => {
    if (!isKGTeacher && analytics?.classBreakdown) return analytics.classBreakdown.map(group => ({
      grade: group.grade, className: [group.className || 'Unsectioned', group.division ? 'Division ' + group.division : ''].filter(Boolean).join(' · '), students: group.studentCount, measured: group.measuredLearningTime.seconds, division: group.division,
    }))
    const groups = new Map<string, { grade: number; className: string; students: number; measured?: number | null; division?: string | null }>()
    for (const student of students) {
      const className = student.className || 'Unsectioned'
      const key = `${student.grade}:${className}`
      const group = groups.get(key) || { grade: student.grade, className, students: 0 }
      group.students++
      groups.set(key, group)
    }
    return [...groups.values()].sort((a, b) => a.grade - b.grade || a.className.localeCompare(b.className))
  }, [students, analytics, isKGTeacher])
  const class2Authorized = classes.some((group) => group.grade === 2) ||
    teachingCalendar?.classrooms.some((classroom) => classroom.grade === 2) === true

  async function resetPin(student: TeacherStudent) {
    if (resetInFlight.current || !window.confirm(`Replace ${student.fullName}'s PIN? Their current PIN and active sessions will stop working. Only do this if the existing PIN cannot be recovered.`)) return
    resetInFlight.current = true
    setResetting(true)
    setNewCode(null)
    setError('')
    try {
      const result = isKGTeacher
        ? await schoolService.resetKGStudentPin(student.id)
        : await schoolService.resetCode(student.id)
      setNewCode({ studentName: student.fullName, code: result.studentCode })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The student PIN could not be reset.')
    } finally {
      resetInFlight.current = false
      setResetting(false)
    }
  }

  async function markRead(studentId: string) {
    setError('')
    try {
      await schoolService.markKGNotificationRead(studentId)
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The notification could not be marked as read.')
    }
  }

  return (
    <SchoolShell title="Teacher workspace" subtitle={`Your assigned classes and learners${session?.school?.name ? ` at ${session.school.name}` : ''}.`}>
      <main className={`${styles.page} ${styles.teacherDashboard}`}>
        <div className="educator-live-row"><span role="status">{error ? 'Some data may be stale' : lastUpdated ? 'Database refreshed ' + lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Loading database…'}</span><button type="button" disabled={loading} onClick={() => void load()}>Refresh</button><Link href="/school/report-studio">A4 reports</Link></div>
        {error && <div role="alert" style={{ background: '#fff1f2', color: '#9f1239', padding: 14, borderRadius: 12 }}>{error}</div>}
        {assignmentPending && <div role="status" style={{ background: '#fff7ed', color: '#9a3412', padding: 16, borderRadius: 12 }}>
          Your KG-A class assignment is pending school-admin confirmation. No student records are available until an active primary teacher assignment is confirmed.
        </div>}
        {newCode && <div role="status" style={{ background: '#eff6ff', color: '#1e3a8a', padding: 16, borderRadius: 12 }}>
          New PIN for {newCode.studentName}: <strong>{newCode.code}</strong>. Share it securely with the student and do not leave it visible.
          <button type="button" onClick={() => setNewCode(null)} aria-label="Hide new PIN" style={{ marginLeft: 12 }}>Hide</button>
        </div>}

        <section className={styles.dashboardHero}>
          <div>
            <span className={styles.badge}>TEACHER WORKSPACE</span>
            <h2>Welcome back, {session?.user?.name?.split(' ')[0] || 'Teacher'}</h2>
            <p>Your classes, plans, school events and classroom sessions in one place.</p>
          </div>
          <BookOpen size={42} aria-hidden="true" />
        </section>

        <section className={styles.metrics}>
          <Metric icon={<Users />} label="My students" value={loading ? '…' : String(total)} />
          <Metric icon={<BookOpen />} label="My classes" value={isKGTeacher ? (loading ? '…' : String(classes.length)) : teachingSummaryLoading ? '…' : String(teachingCalendar?.classrooms.length || 0)} />
          <Metric icon={<Bell />} label={isKGTeacher ? "Unread notifications" : "Active lesson time"} value={isKGTeacher ? String(notifications.filter((item) => !item.readAt).length) : formatLearningDuration(analytics?.measuredLearningTime?.seconds)} />
          <Metric icon={<Activity />} label="New this week" value={newlyAdded === null ? '—' : String(newlyAdded)} />
        </section>

        <section style={panelStyle} aria-labelledby="teacher-tools-title">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <h2 id="teacher-tools-title" style={{ margin: '0 0 5px' }}>Teaching workspace</h2>
              <p style={{ color: '#64748b', margin: 0 }}>Plan with your assigned classes, present approved curriculum, and return to recently used resources.</p>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <Link href="/school/teaching-planner" className="dashboard-action dashboard-action--primary">Plan a lesson</Link>
              <Link href="/school/classroom-studio" className="dashboard-action dashboard-action--secondary">Open Teaching Studio</Link>
              <Link href="/school/resource-library" className="dashboard-action dashboard-action--secondary">Browse resources</Link>
            </div>
          </div>
          {teachingSummaryError ? <p role="alert" style={{ color: '#9f1239' }}>{teachingSummaryError}</p> : null}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14, marginTop: 16 }}>
            <div style={classCardStyle}>
              <strong>Today’s plan</strong>
              {teachingSummaryLoading ? <p>Loading…</p> : todayPlans.length ? todayPlans.slice(0, 3).map((plan) => <p key={plan.id} style={{ margin: '8px 0 0' }}>{new Date(plan.plannedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · {plan.title}</p>) : <p style={{ margin: '8px 0 0' }}>No lesson plans scheduled today.</p>}
            </div>
            <div style={classCardStyle}>
              <strong>Continue session</strong>
              {activeTeachingSession ? <p style={{ margin: '8px 0 0' }}>{activeTeachingSession.grade === 0 ? 'Kindergarten' : `Grade ${activeTeachingSession.grade}`} · {activeTeachingSession.className}{activeTeachingSession.sectionName ? ` · ${activeTeachingSession.sectionName}` : ''}<br /><Link href="/school/classroom-studio">Resume saved presentation</Link></p> : <p style={{ margin: '8px 0 0' }}>No classroom session is in progress.</p>}
            </div>
            <div style={classCardStyle}>
              <strong>Upcoming school events</strong>
              {upcomingEvents.length ? upcomingEvents.map((event) => <p key={event.id} style={{ margin: '8px 0 0' }}>{new Date(event.startsAt).toLocaleDateString()} · {event.title}</p>) : <p style={{ margin: '8px 0 0' }}>No upcoming events for assigned classes.</p>}
            </div>
            <div style={classCardStyle}>
              <strong>Upcoming curriculum milestones</strong>
              {upcomingMilestones.length ? upcomingMilestones.map((milestone) => <p key={milestone.id} style={{ margin: '8px 0 0' }}>{new Date(`${milestone.targetDate.slice(0, 10)}T12:00:00`).toLocaleDateString()} · {milestone.title}</p>) : <p style={{ margin: '8px 0 0' }}>No upcoming milestones for assigned classes.</p>}
            </div>
            <div style={classCardStyle}>
              <strong>Recently used resources</strong>
              {recentTeachingResources.length ? recentTeachingResources.map((resource) => <p key={resource.resourceKey} style={{ margin: '8px 0 0' }}><Link href={`/school/classroom-studio?classId=${encodeURIComponent(resource.classId)}&lessonId=${encodeURIComponent(resource.lessonId)}`}>{resource.title}</Link></p>) : <p style={{ margin: '8px 0 0' }}><Link href="/school/resource-library">Explore published lesson materials</Link></p>}
            </div>
            <div style={classCardStyle}>
              <strong>Recent classroom sessions</strong>
              {recentTeachingSessions.length ? recentTeachingSessions.map((session) => <p key={session.id} style={{ margin: '8px 0 0' }}>
                {new Date(session.completedAt || session.startedAt).toLocaleDateString()} · {session.reportedCoverage ? 'Teacher-reported delivery' : 'Ended without report'} · <Link href={`/school/classroom-studio?classId=${encodeURIComponent(session.classId)}&lessonId=${encodeURIComponent(session.lessonId)}`}>Review lesson</Link>
              </p>) : <p style={{ margin: '8px 0 0' }}>No completed classroom sessions yet.</p>}
            </div>
          </div>
        </section>

        <section id="classes" style={panelStyle}>
          <h2 style={{ marginTop: 0 }}>My Classes</h2>
          {loading && !lastUpdated ? <p>Loading assigned classes…</p> : classes.length ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              {classes.map((group) => <div key={`${group.grade}-${group.className}`} style={classCardStyle}>
                <strong>{group.grade === 0 ? 'Kindergarten' : `Grade ${group.grade}`} · {group.className}</strong>
                <div>{group.students} assigned students</div>
                {!isKGTeacher && <small>{formatLearningDuration(group.measured)} tracked</small>}
                <div><Link href={'/school/report-studio?grade=' + group.grade + (group.division ? '&division=' + group.division : '')}>A4 class report</Link></div>
                <Link
                  href={group.grade === 0 ? '/school/kg-preview' : `/school/classes/grade/${group.grade}`}
                  style={{ display: 'inline-block', marginTop: 8, color: '#355d91', fontSize: 12, fontWeight: 700, textDecoration: 'none' }}
                >
                  Open curriculum previews
                </Link>
              </div>)}
            </div>
          ) : <p>No students are currently assigned to your account. Contact your school administrator to confirm your class assignment.</p>}
        </section>

        {isKGTeacher && <section style={panelStyle}>
          <h2 style={{ marginTop: 0 }}>KG lesson previews</h2>
          <p>Open the actual lesson experience for teacher review. These previews do not release lessons to students.</p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {[1, 2, 3, 4, 5, 6].map((level) => <Link key={level} href={`/school/kg-preview/level-${level}`} className="dashboard-action dashboard-action--secondary">
              Level {level} preview
            </Link>)}
          </div>
        </section>}

        {teachingCalendar?.classrooms.some((classroom) => classroom.grade === 4) && <section style={panelStyle}>
          <Link href="/school/classes/grade/4">Class 4 · Curriculum and lesson previews</Link>
        </section>}
        {(class2Authorized || role === 'SCHOOL_ADMIN') && <section id="class2-learning-map" style={panelStyle}>
          <Class2LearningMap mode="staff" />
        </section>}

        <section id="notifications" style={panelStyle}>
          {/* Shared school-announcement panel integration point; keep the existing KG notification workflow below. */}
          <h2 style={{ marginTop: 0 }}><Bell size={20} /> New student notifications</h2>
          {isKGTeacher && notifications.map((notice) => <div key={notice.studentId} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, padding: '10px 0', borderBottom: '1px solid #e2e8f0' }}>
            <div>
              <Link href={notice.href}>{notice.studentName}</Link> · Roll {notice.rollNumber}
              <div style={{ color: '#64748b', fontSize: 13 }}>{notice.readAt ? 'Read' : 'Unread'} · {new Date(notice.createdAt).toLocaleDateString()}</div>
            </div>
            {!notice.readAt && <button type="button" onClick={() => void markRead(notice.studentId)}>Mark as read</button>}
          </div>)}
          {(!isKGTeacher || notifications.length === 0) && <p>No new student notifications.</p>}
        </section>

        <section id="activities" style={panelStyle}>
          <h2 style={{ marginTop: 0 }}>My Students</h2>
          {loading ? <p>Loading roster…</p> : students.length ? <div style={{ display: 'grid', gap: 12 }}>
            {students.map((student) => <article key={student.id} style={{ border: '1px solid #e2e8f0', borderRadius: 14, padding: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <Link href={`/school/students/${encodeURIComponent(student.id)}`} style={{ fontWeight: 800 }}>{student.fullName}</Link>
                  <div style={{ color: '#475569', marginTop: 4 }}>Roll {student.rollNumber} · {student.grade === 0 ? 'KG-A' : `Grade ${student.grade} ${student.className || ''}`}</div>
                  {student.progress && <div style={{ color: '#475569', marginTop: 5 }}>
                    {student.progress.completedLevels} completed levels · {student.progress.attemptCount || 0} activity attempts · {student.progress.accuracy}% accuracy
                  </div>}
                </div>
                <button type="button" disabled={resetting} onClick={() => void resetPin(student)} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: 38 }}>
                  <KeyRound size={15} /> Reset student PIN
                </button>
              </div>
              {student.levels && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8, marginTop: 14 }}>
                {student.levels.map((level) => <div key={level.level} style={{ background: '#f8fafc', borderRadius: 10, padding: 10 }}>
                  <strong>Level {level.level}</strong><div>{formatStatus(level.status)}</div>
                  {level.status === 'in_progress' && <small>Activity {Math.min((level.currentIndex || 0) + 1, level.totalActivities)} of {level.totalActivities}</small>}
                </div>)}
              </div>}
              {student.attemptCounts && <div style={{ color: '#475569', marginTop: 10, fontSize: 13 }}>
                {student.attemptCounts.map((count) => `L${count.level}: ${count.correct} correct, ${count.incorrect} incorrect, ${count.unclear} unclear`).join(' · ')}
              </div>}
              {student.rewards && <div style={{ marginTop: 8 }}>⭐ {student.rewards.stars} stars · {student.rewards.xp} XP</div>}
              {student.lastLearningActivityAt && <div style={{ color: '#64748b', marginTop: 5, fontSize: 13 }}><Clock3 size={13} /> Last learning: {new Date(student.lastLearningActivityAt).toLocaleString()}</div>}
              {student.attempts?.length ? <details style={{ marginTop: 10 }}>
                <summary>Recent attempts ({student.attempts.length})</summary>
                <ul>{student.attempts.map((attempt, index) => <li key={`${attempt.level}-${attempt.attemptedAt}-${index}`}>Level {attempt.level} · {attempt.letter || 'Activity'} · {attempt.outcome} · {new Date(attempt.attemptedAt).toLocaleString()}</li>)}</ul>
              </details> : null}
            </article>)}
            {total > students.length && <Link href="/school/students">View all {total} students <CheckCircle2 size={14} /></Link>}
          </div> : <p>No students are currently assigned to your account.</p>}
        </section>

        <section style={panelStyle}>
          <h2 style={{ marginTop: 0 }}>Learning Progress, Activities, Reports and Profile</h2>
          <p>Student progress and activity details are available from each assigned student profile. Use these links for class reporting and account settings.</p>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <Link href="/school/report-studio">A4 school, class and parent reports</Link>
            <Link href="/school/reports">Learning progress and reports</Link>
            <Link href="/school/students">Activities and student profiles</Link>
            <Link href="/school/settings">My profile and settings</Link>
          </div>
        </section>
      </main>
    </SchoolShell>
  )
}

function Metric({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return <div className={`${styles.metric} ${styles.metricRow}`}>
    <span className={styles.metricIcon}>{icon}</span>
    <div><div className={styles.metricLabel}>{label}</div><strong className={styles.metricValue}>{value}</strong></div>
  </div>
}

function formatStatus(status: string) {
  return status.replaceAll('_', ' ').replace(/^\w/, (letter) => letter.toUpperCase())
}

const panelStyle: React.CSSProperties = {
  background: '#fff', borderRadius: 18, padding: 22, boxShadow: '0 8px 28px rgba(15,23,42,.06)',
}
const classCardStyle: React.CSSProperties = {
  padding: 14, borderRadius: 12, background: '#eff6ff', color: '#1e3a8a',
}
