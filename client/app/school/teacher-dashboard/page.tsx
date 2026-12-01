'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Activity, Bell, BookOpen, CheckCircle2, Clock3, KeyRound, Users } from 'lucide-react'
import { SchoolShell } from '@/components/school/school-shell'
import { useAuth } from '@/components/auth/auth-provider'
import { ApiError } from '@/lib/api-client'
import { schoolService, type KGTeacherDashboard } from '@/services/school-service'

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
  const { session } = useAuth()
  const isKGTeacher = session?.user?.teacherScope === 'KG_A'
  const [students, setStudents] = useState<TeacherStudent[]>([])
  const [total, setTotal] = useState(0)
  const [newlyAdded, setNewlyAdded] = useState<number | null>(null)
  const [notifications, setNotifications] = useState<KGTeacherDashboard['notifications']>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [assignmentPending, setAssignmentPending] = useState(false)
  const [newCode, setNewCode] = useState<{ studentName: string; code: string } | null>(null)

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
        const [roster, overview] = await Promise.all([
          schoolService.listStudents({ limit: 100, page: 1 }),
          schoolService.getOverview(),
        ])
        setStudents(roster.students)
        setTotal(roster.total)
        setNewlyAdded(overview.newlyAddedStudentCount ?? null)
        setNotifications([])
      }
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

  useEffect(() => { void load() }, [load])

  const classes = useMemo(() => {
    const groups = new Map<string, { grade: number; className: string; students: number }>()
    for (const student of students) {
      const className = student.className || 'Unsectioned'
      const key = `${student.grade}:${className}`
      const group = groups.get(key) || { grade: student.grade, className, students: 0 }
      group.students++
      groups.set(key, group)
    }
    return [...groups.values()].sort((a, b) => a.grade - b.grade || a.className.localeCompare(b.className))
  }, [students])

  async function resetPin(student: TeacherStudent) {
    setError('')
    try {
      const result = isKGTeacher
        ? await schoolService.resetKGStudentPin(student.id)
        : await schoolService.resetCode(student.id)
      setNewCode({ studentName: student.fullName, code: result.studentCode })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The student PIN could not be reset.')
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
      <main style={{ display: 'grid', gap: 20 }}>
        {error && <div role="alert" style={{ background: '#fff1f2', color: '#9f1239', padding: 14, borderRadius: 12 }}>{error}</div>}
        {assignmentPending && <div role="status" style={{ background: '#fff7ed', color: '#9a3412', padding: 16, borderRadius: 12 }}>
          Your KG-A class assignment is pending school-admin confirmation. No student records are available until an active primary teacher assignment is confirmed.
        </div>}
        {newCode && <div role="status" style={{ background: '#eff6ff', color: '#1e3a8a', padding: 16, borderRadius: 12 }}>
          Temporary PIN for {newCode.studentName}: <strong>{newCode.code}</strong>. Share it securely with the student and do not leave it visible.
          <button type="button" onClick={() => setNewCode(null)} aria-label="Hide temporary PIN" style={{ marginLeft: 12 }}>Hide</button>
        </div>}

        <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 14 }}>
          <Metric icon={<Users />} label="My students" value={loading ? '…' : String(total)} />
          <Metric icon={<BookOpen />} label="My classes" value={loading ? '…' : String(classes.length)} />
          <Metric icon={<Bell />} label="Unread notifications" value={isKGTeacher ? String(notifications.filter((item) => !item.readAt).length) : '—'} />
          <Metric icon={<Activity />} label="New this week" value={newlyAdded === null ? '—' : String(newlyAdded)} />
        </section>

        <section id="classes" style={panelStyle}>
          <h2 style={{ marginTop: 0 }}>My Classes</h2>
          {loading ? <p>Loading assigned classes…</p> : classes.length ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              {classes.map((group) => <div key={`${group.grade}-${group.className}`} style={classCardStyle}>
                <strong>{group.grade === 0 ? 'Kindergarten' : `Grade ${group.grade}`} · {group.className}</strong>
                <div>{group.students} assigned students</div>
              </div>)}
            </div>
          ) : <p>No students are currently assigned to your account. Contact your school administrator to confirm your class assignment.</p>}
        </section>

        <section id="notifications" style={panelStyle}>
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
                <button type="button" onClick={() => void resetPin(student)} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: 38 }}>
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
  return <div style={{ ...panelStyle, display: 'flex', alignItems: 'center', gap: 12 }}>
    <span style={{ color: '#2563eb' }}>{icon}</span>
    <div><div style={{ color: '#64748b', fontSize: 13 }}>{label}</div><strong style={{ fontSize: 21 }}>{value}</strong></div>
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
