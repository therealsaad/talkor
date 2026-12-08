'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { Activity, ArrowRight, Award, BookOpenCheck, Clock3, UsersRound } from 'lucide-react'
import { schoolService, type AnalyticsOverview, type ClassActivityItem, type LearningProgressOverview, type TeacherListItem } from '@/services/school-service'
import './class-management-insights.css'

type InsightsData = {
  progress: LearningProgressOverview
  analytics: AnalyticsOverview
  teachers: TeacherListItem[]
  activities: ClassActivityItem[]
}

function classLabel(grade: number) {
  return grade === 0 ? 'KG' : `Class ${grade}`
}

function formatTime(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Time not recorded'
    : new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(date)
}

export function ClassManagementInsights({ grade }: { grade: number }) {
  const [data, setData] = useState<InsightsData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [progress, analytics, teachers, activities] = await Promise.all([
        schoolService.getLearningProgressOverview({ grade }),
        schoolService.getAnalytics({ grade }),
        schoolService.listTeachers({ grade }),
        schoolService.getClassActivities(grade),
      ])
      setData({ progress, analytics, teachers, activities })
    } catch (reason) {
      console.error(`Failed to load ${classLabel(grade)} management insights`, reason)
      setError(`${classLabel(grade)} progress and activity details could not be loaded.`)
    } finally {
      setLoading(false)
    }
  }, [grade])

  useEffect(() => {
    void load()
  }, [load, reload])

  const metrics = data?.progress.metrics
  const gradeAnalytics = data?.analytics.gradeBreakdown.find((row) => row.grade === grade)
  const assignedTeachers = (data?.teachers ?? []).filter((teacher) => teacher.status === 'active')
  const activities = data?.activities ?? []

  return (
    <section className="class-insights" aria-label={`${classLabel(grade)} class overview`} aria-busy={loading}>
      <header className="class-insights__header">
        <div>
          <span className="class-insights__eyebrow">CLASS SNAPSHOT</span>
          <h2>{classLabel(grade)} overview</h2>
          <p>Learning metrics, assigned teachers, and activity are limited to this class.</p>
        </div>
        <Link href={`/school/reports?grade=${grade}`} className="class-insights__report-link">
          Class reports <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </header>

      {error ? (
        <div className="class-insights__error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => setReload((value) => value + 1)}>Try again</button>
        </div>
      ) : null}

      <div className="class-insights__metrics">
        <article className="class-insights__metric">
          <UsersRound size={18} aria-hidden="true" />
          <span>Active students</span>
          <strong>{loading ? '—' : metrics?.enrolledStudents ?? 0}</strong>
        </article>
        <article className="class-insights__metric">
          <BookOpenCheck size={18} aria-hidden="true" />
          <span>Verified level completions</span>
          <strong>{loading ? '—' : metrics?.uniqueVerifiedLevelCompletions ?? 0}</strong>
        </article>
        <article className="class-insights__metric">
          <Activity size={18} aria-hidden="true" />
          <span>Recorded attempt accuracy</span>
          <strong>
            {loading ? '—' : grade === 0
              ? '—'
              : gradeAnalytics?.attemptedStudentCount
                ? `${gradeAnalytics.avgAccuracy}%`
                : 'No attempts'}
          </strong>
        </article>
        <article className="class-insights__metric class-insights__metric--unavailable">
          <Clock3 size={18} aria-hidden="true" />
          <span>Attendance</span>
          <strong>Not tracked</strong>
        </article>
      </div>

      <div className="class-insights__details">
        <section className="class-insights__panel" aria-labelledby={`class-insights-teachers-${grade}`}>
          <div className="class-insights__panel-heading">
            <h3 id={`class-insights-teachers-${grade}`}>Assigned teachers</h3>
            <span>{loading ? '—' : assignedTeachers.length}</span>
          </div>
          {loading ? (
            <p className="class-insights__muted" role="status">Loading teacher assignments…</p>
          ) : assignedTeachers.length ? (
            <ul className="class-insights__teacher-list">
              {assignedTeachers.map((teacher) => (
                <li key={teacher.id}>
                  <span>{teacher.name}</span>
                  <small>
                    {teacher.assignedClasses?.map((assignment) =>
                      assignment.sectionName || assignment.className,
                    ).filter(Boolean).join(' · ') || (grade === 0 ? 'KG-A primary teacher' : 'Class assignment')}
                  </small>
                </li>
              ))}
            </ul>
          ) : (
            <p className="class-insights__muted">No active teacher assignment is recorded for this class.</p>
          )}
        </section>

        <section className="class-insights__panel" aria-labelledby={`class-insights-activity-${grade}`}>
          <div className="class-insights__panel-heading">
            <h3 id={`class-insights-activity-${grade}`}>Recent learning activity</h3>
            <span>{loading ? '—' : activities.length}</span>
          </div>
          {loading ? (
            <p className="class-insights__muted" role="status">Loading recent activity…</p>
          ) : activities.length ? (
            <ul className="class-insights__activity-list">
              {activities.slice(0, 5).map((activity) => (
                <li key={`${activity.source}-${activity.id}`}>
                  <div>
                    <Link href={`/school/students/${encodeURIComponent(activity.studentId)}`}>{activity.studentName}</Link>
                    <span>{activity.activityTitle} · {activity.levelTitle}</span>
                  </div>
                  <small>{activity.outcome} · {formatTime(activity.createdAt)}</small>
                </li>
              ))}
            </ul>
          ) : (
            <p className="class-insights__muted">No learning activity has been recorded for this class yet.</p>
          )}
        </section>
      </div>

      <p className="class-insights__note">
        {grade === 0
          ? 'KG activity and verified completions use the existing KG learning records. Percentage accuracy is not available in the grade-level report.'
          : 'Academic accuracy is calculated from recorded student activity attempts; it is not a marks or attendance record.'}
        {' '}Attendance is not available because Talkora does not currently record it.
      </p>
    </section>
  )
}
