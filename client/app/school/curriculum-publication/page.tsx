
'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import {
  BookOpen,
  CheckCircle2,
  Clock3,
  AlertTriangle,
  RefreshCw,
  ShieldCheck,
  ArrowRight,
  Sparkles,
  Archive,
} from 'lucide-react'

import { gradeLevelMapService, type GradeLevelMap } from '@/services/grade-level-map'
import { SchoolShell } from '@/components/school/school-shell'
import { useAuth } from '@/components/auth/auth-provider'
import styles from './publication.module.css'

function readiness(map: GradeLevelMap) {
  const levels = map.levels.map(level => {
    const active = level.lessons.filter(lesson => lesson.status === 'active' && !lesson.placeholder)
    const activeActivities = active.reduce((sum, lesson) => sum + (lesson.activeCount ?? 0), 0)
    const issues: string[] = []
    if (level.publication === 'PUBLISHED') {
      if (map.classStatus !== 'active') issues.push('Class is not active.')
      if (level.status === 'DRAFT') issues.push('Level is still a draft.')
      if (!active.length) issues.push('No active lessons.')
      else if (!activeActivities) issues.push('No active activities. Check teaching-only release rules.')
    }
    const databasePublished = level.status === 'PUBLISHED' && !issues.length
    return {
      id: level.address, number: level.level, title: level.actualTitle || level.plannedTitle,
      curriculumVersion: level.version || 'Planned', activeLessons: active.length, activeActivities,
      availability: level.publication === 'PUBLISHED' && !databasePublished ? 'INCOMPLETE' : level.publication,
      databasePublished, issues,
    }
  })
  return {
    name: map.name, levels,
    summary: {
      total: levels.length,
      published: levels.filter(level => level.databasePublished).length,
      upcoming: levels.filter(level => level.availability === 'UPCOMING').length,
      needsReview: levels.filter(level => level.issues.length).length,
    },
  }
}

export default function CurriculumPublicationPage() {
  const { role } = useAuth()

  const [grade, setGrade] = useState(1)
  const [refresh, setRefresh] = useState(0)
  const [report, setReport] = useState<ReturnType<typeof readiness> | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true

    setLoading(true)
    setError('')
    setReport(null)

    gradeLevelMapService.grade(grade)
      .then(result => {
        if (active) setReport(readiness(result))
      })
      .catch((err: unknown) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : 'Could not load curriculum readiness'
          )
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [grade, refresh])

  return (
    <SchoolShell
      title="Curriculum Publication"
      subtitle="Review live syllabus readiness and missing content"
    >
      <div className={styles.page}>
        <section className={styles.hero}>
          <div className={styles.heroContent}>
            <span className={styles.kicker}>
              <Sparkles size={15} />
              TALKORA CURRICULUM STUDIO
            </span>

            <h1>
              Build a better
              <span> learning journey.</span>
            </h1>

            <p>
              Review your class curriculum, lesson coverage,
              activity availability and publication status.
            </p>

            <span className={styles.readOnly}>
              <ShieldCheck size={16} />
              Safe review mode — no database changes
            </span>
          </div>

          <BookOpen className={styles.heroIcon} size={110} />
        </section>

        <section className={styles.toolbar}>
          <label htmlFor="publication-grade">Select class</label>

          <select
            id="publication-grade"
            value={grade}
            onChange={event => setGrade(Number(event.target.value))}
          >
            {Array.from({ length: 11 }, (_, i) => i)
              .filter(value => role !== 'TEACHER' || value !== 0)
              .map(value => (
                <option key={value} value={value}>
                  {value === 0 ? 'Kindergarten' : `Class ${value}`}
                </option>
              ))}
          </select>

          <button
            type="button"
            className={styles.refresh}
            disabled={loading}
            onClick={() => setRefresh(value => value + 1)}
          >
            <RefreshCw size={17} />
            {loading ? 'Loading...' : 'Refresh'}
          </button>

          <Link
            href={`/school/curriculum-map?grade=${grade}&level=1&view=map`}
            className={styles.explorerLink}
          >
            Open Explorer <ArrowRight size={16} />
          </Link>
        </section>

        {error && (
          <div className={styles.error} role="alert">
            <AlertTriangle size={18} />
            {error}
          </div>
        )}

        {loading && (
          <p className={styles.loading} role="status">
            Reading actual curriculum records...
          </p>
        )}

        {report && (
          <>
            <div className={styles.metrics}>
              <Metric
                label="Total Levels"
                value={report.summary.total}
                icon={<BookOpen size={21} />}
              />
              <Metric
                label="Published in DB"
                value={report.summary.published}
                icon={<CheckCircle2 size={21} />}
              />
              <Metric
                label="Upcoming"
                value={report.summary.upcoming}
                icon={<Clock3 size={21} />}
              />
              <Metric
                label="Needs Review"
                value={report.summary.needsReview}
                icon={<AlertTriangle size={21} />}
              />
            </div>

            <div className={styles.sectionHeading}>
              <div>
                <h2>
                  {report.name ??
                    (grade === 0 ? 'Kindergarten' : `Class ${grade}`)}
                  {' '}— Level Overview
                </h2>
                <p>
                  Curriculum map and current database records.
                  Draft, upcoming and archived levels are
                  not treated as completed student work.
                </p>
              </div>
            </div>

            {report.levels.length === 0 ? (
              <div className={styles.empty}>
                No curriculum levels found for this class.
              </div>
            ) : (
              <div className={styles.levelGrid}>
                {report.levels.map((level, index) => (
                  <article
                    key={level.id}
                    className={styles.card}
                    style={{ animationDelay: `${Math.min(index * 45, 450)}ms` }}
                  >
                    <div className={styles.cardTop}>
                      <span className={styles.number}>
                        {String(level.number).padStart(2, '0')}
                      </span>
                      <span className={
                        level.databasePublished
                          ? styles.published
                          : styles.pending
                      }>
                        {level.availability === 'ARCHIVED' ? (
                          <Archive size={14} />
                        ) : level.databasePublished ? (
                          <CheckCircle2 size={14} />
                        ) : (
                          <Clock3 size={14} />
                        )}
                        {level.availability}
                      </span>
                    </div>

                    <h3>{level.title}</h3>
                    <span className={styles.version}>
                      {level.curriculumVersion}
                    </span>

                    <div className={styles.levelStats}>
                      <span>
                        <strong>{level.activeLessons}</strong>
                        Active lessons
                      </span>
                      <span>
                        <strong>{level.activeActivities}</strong>
                        Active activities
                      </span>
                    </div>

                    {level.issues.length > 0 ? (
                      <div className={styles.issueList}>
                        <strong>
                          <AlertTriangle size={15} />
                          Review required
                        </strong>
                        {level.issues.map((issue, i) => (
                          <p key={i}>{issue}</p>
                        ))}
                      </div>
                    ) : level.databasePublished ? (
                      <div className={styles.ready}>
                        <CheckCircle2 size={16} />
                        Basic content checks passed
                      </div>
                    ) : null}
                  </article>
                ))}
              </div>
            )}

            <p className={styles.disclaimer}>
              <ShieldCheck size={16} />
              These are curriculum database checks, not
              final release approvals. Special lesson
              publishing rules and student unlock
              conditions remain enforced separately.
            </p>
          </>
        )}
      </div>
    </SchoolShell>
  )
}

function Metric({
  label,
  value,
  icon,
}: {
  label: string
  value: number
  icon: React.ReactNode
}) {
  return (
    <div className={styles.metric}>
      <div className={styles.metricIcon}>{icon}</div>
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  )
}
