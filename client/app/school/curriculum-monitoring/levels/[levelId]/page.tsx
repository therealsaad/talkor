'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { ArrowDownToLine, ArrowLeft, CircleHelp } from 'lucide-react'
import { SchoolShell } from '@/components/school/school-shell'
import { schoolService, type AcademicPeriodView, type CurriculumLevelDetail } from '@/services/school-service'
import styles from '../../../school-admin-modules.module.css'

export default function CurriculumLevelPage() {
  const params = useParams<{ levelId: string }>()
  const levelId = params.levelId
  const [detail, setDetail] = useState<CurriculumLevelDetail | null>(null)
  const [periods, setPeriods] = useState<AcademicPeriodView[]>([])
  const [periodId, setPeriodId] = useState('')
  const [className, setClassName] = useState('')
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setDetail(await schoolService.getCurriculumLevelDetail(levelId, className || undefined, periodId || undefined))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Level details could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [className, levelId, periodId])

  useEffect(() => {
    const query = new URLSearchParams(window.location.search)
    setPeriodId(query.get('periodId') || '')
    setClassName(query.get('className') || '')
    void schoolService.listAcademicPeriods().then(setPeriods)
      .catch((reason) => setError(reason instanceof Error ? reason.message : 'Academic periods could not be loaded.'))
  }, [])
  useEffect(() => { void load() }, [load])

  async function exportCsv() {
    if (!detail || exporting) return
    setExporting(true)
    setError('')
    try {
      const period = periods.find((item) => item.id === periodId)
      const csv = await schoolService.downloadLearningProgressLevelCsv(levelId, {
        grade: detail.level.grade,
        ...(className ? { className } : {}),
        ...(period ? {
          from: `${period.startDate}T00:00:00.000Z`,
          to: `${period.endDate}T23:59:59.999Z`,
        } : {}),
      })
      const url = URL.createObjectURL(csv)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `talkora-grade-${detail.level.grade}-level-${detail.level.number}-progress.csv`
      anchor.click()
      URL.revokeObjectURL(url)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The progress export could not be downloaded.')
    } finally {
      setExporting(false)
    }
  }

  return (
    <SchoolShell title="Curriculum Level Detail" subtitle="Inspect persisted lesson and activity states alongside evidence-based progress reporting.">
      <main className={styles.page}>
        {error ? <div className={styles.alert} role="alert">{error}</div> : null}
        <Link className={styles.buttonSecondary} href="/school/curriculum-monitoring"><ArrowLeft size={15} /> Monitoring overview</Link>
        {detail ? (
          <>
            <section className={styles.panel}>
              <div className={styles.panelHeading}>
                <div>
                  <h2>{detail.level.className} · Level {detail.level.number}: {detail.level.title}</h2>
                  <p>{detail.level.grade === 0 ? 'Kindergarten' : `Grade ${detail.level.grade}`} · Term {detail.level.term} · {detail.level.curriculumVersion}</p>
                </div>
                <button type="button" className={styles.button} onClick={() => void exportCsv()} disabled={exporting}>
                  <ArrowDownToLine size={15} /> {exporting ? 'Preparing…' : 'Export progress CSV'}
                </button>
              </div>
              <div className={styles.filters}>
                <label className={styles.label} style={{ minWidth: 200 }}>Reporting period
                  <select className={styles.select} value={periodId} onChange={(event) => setPeriodId(event.target.value)}>
                    <option value="">All time</option>
                    {periods.map((period) => <option key={period.id} value={period.id}>{period.academicYear} · {period.label} ({period.status})</option>)}
                  </select>
                </label>
                {className ? <span className={styles.info}>Filtered classroom: {className}</span> : null}
              </div>
              <div className={styles.actions}>
                <span className={styles.badge}>{detail.level.curriculumStatus}</span>
                <span className={`${styles.badge} ${detail.level.availability === 'UPCOMING' ? styles.badgeWarning : detail.level.availability === 'ARCHIVED' ? styles.badgeMuted : ''}`}>{detail.level.availability.toLowerCase()}</span>
                <span className={`${styles.badge} ${styles.badgeMuted}`}>Teacher-reported sessions: {detail.deliveryTracking.reportedSessions}</span>
              </div>
              {detail.level.description ? <p className={styles.muted}>{detail.level.description}</p> : null}
            </section>

            {detail.progress ? (
              <section className={styles.dataGrid} aria-label="Verified learner progress summary">
                <div className={styles.metric}><span className={styles.metricLabel}>Eligible learners</span><strong className={styles.metricValue}>{detail.progress.eligibleStudents}</strong></div>
                <div className={styles.metric}><span className={styles.metricLabel}>Verified completed</span><strong className={styles.metricValue}>{detail.progress.completed}</strong></div>
                <div className={styles.metric}><span className={styles.metricLabel}>In progress</span><strong className={styles.metricValue}>{detail.progress.inProgress}</strong></div>
                <div className={styles.metric}><span className={styles.metricLabel}>Not started</span><strong className={styles.metricValue}>{detail.progress.notStarted}</strong></div>
                <div className={styles.metric}><span className={styles.metricLabel}>Verified completion rate</span><strong className={styles.metricValue}>{detail.progress.completionRate === null ? '—' : `${detail.progress.completionRate}%`}</strong></div>
              </section>
            ) : <div className={styles.info} role="status">{detail.progressEvidence.message}</div>}

            <section className={styles.panel}>
              <div className={styles.panelHeading}><div><h2>Lessons and activities</h2><p>Counts describe current persisted curriculum documents. They do not imply that a teacher delivered the lesson.</p></div></div>
              {detail.lessons.length ? <div className={styles.cards}>{detail.lessons.map((lesson) => (
                <article className={styles.card} key={lesson.id}>
                  <div className={styles.panelHeading} style={{ marginBottom: 8 }}>
                    <div><h3>{lesson.order}. {lesson.title}</h3><p>{lesson.subtitle || 'No subtitle'}</p></div>
                    <span className={`${styles.badge} ${lesson.curriculumStatus === 'draft' ? styles.badgeWarning : ''}`}>{lesson.curriculumStatus}</span>
                  </div>
                  <div className={styles.dataGrid}>
                    <div><span className={styles.metricLabel}>Activities</span><strong>{lesson.activities.total}</strong></div>
                    <div><span className={styles.metricLabel}>Active</span><strong>{lesson.activities.active}</strong></div>
                    <div><span className={styles.metricLabel}>Draft</span><strong>{lesson.activities.draft}</strong></div>
                    <div><span className={styles.metricLabel}>Core / required</span><strong>{lesson.activities.core} / {lesson.activities.required}</strong></div>
                  </div>
                  <p className={styles.muted}>{lesson.estimatedMinutes} estimated minutes · {lesson.xpReward} XP reward</p>
                </article>
              ))}</div> : <div className={styles.empty}>No lesson documents are attached to this level.</div>}
            </section>

            <section className={styles.panel}>
              <div className={styles.panelHeading}><div><h2>Linked milestones</h2><p>Planned milestone records remain separate from verified learner progress.</p></div></div>
              {detail.milestones.length ? <div className={styles.tableWrap}><table className={styles.table}>
                <thead><tr><th>Target date</th><th>Milestone</th><th>Section</th><th>Status</th></tr></thead>
                <tbody>{detail.milestones.map((milestone) => <tr key={milestone.id}><td>{new Date(`${milestone.targetDate}T00:00:00`).toLocaleDateString()}</td><td>{milestone.title}</td><td>{milestone.sectionName || 'All sections'}</td><td><span className={styles.badge}>{milestone.status}</span></td></tr>)}</tbody>
              </table></div> : <div className={styles.empty}>No milestones are linked to this level.</div>}
            </section>

            <details className={styles.panel}>
              <summary style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 800, color: '#164c79' }}><CircleHelp size={17} /> Progress metric definitions</summary>
              <dl style={{ display: 'grid', gridTemplateColumns: 'minmax(180px, 1fr) 3fr', gap: '9px 16px', marginTop: 16 }}>
                {Object.entries(detail.definitions).map(([key, text]) => <div key={key} style={{ display: 'contents' }}><dt style={{ fontSize: 12, fontWeight: 800 }}>{key}</dt><dd className={styles.muted} style={{ margin: 0 }}>{text}</dd></div>)}
              </dl>
              <p className={styles.info} style={{ marginTop: 15 }}>{detail.progressEvidence.message} {detail.deliveryTracking.message}</p>
            </details>
          </>
        ) : loading ? <div className={styles.empty} role="status">Loading curriculum level and progress evidence…</div> : null}
      </main>
    </SchoolShell>
  )
}
