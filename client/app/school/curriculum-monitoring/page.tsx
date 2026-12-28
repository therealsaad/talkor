'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, CalendarClock, ChartNoAxesCombined, CircleHelp, Download, GraduationCap, Users } from 'lucide-react'
import { SchoolShell } from '@/components/school/school-shell'
import { schoolService, type AcademicPeriodView, type CurriculumClassroomReport, type CurriculumMonitoringOverview } from '@/services/school-service'
import styles from '../school-admin-modules.module.css'

function metricLabel(key: string) {
  const labels: Record<string, string> = {
    enrolledStudents: 'Active enrolled learners',
    teacherCount: 'Active teachers',
    studentsWithLearningActivity: 'Learners with activity',
    uniqueVerifiedLevelCompletions: 'Verified level completions',
    studentsWhoCompletedAtLeastOneLevel: 'Learners completing a level',
    studentsInProgress: 'Learners in progress',
    activeLearnersInPeriod: 'Active learners in period',
    timeSpentMinutes: 'Recorded learning minutes',
  }
  return labels[key] || key
}

function metricDisplay(key: string, value: number | null) {
  if (value === null) return 'Not recorded'
  return key === 'timeSpentMinutes' ? `${value} min` : String(value)
}

export default function CurriculumMonitoringPage() {
  const [periods, setPeriods] = useState<AcademicPeriodView[]>([])
  const [overview, setOverview] = useState<CurriculumMonitoringOverview | null>(null)
  const [selectedPeriodId, setSelectedPeriodId] = useState('')
  const [selectedGrade, setSelectedGrade] = useState('')
  const [selectedClassName, setSelectedClassName] = useState('')
  const [classReport, setClassReport] = useState<CurriculumClassroomReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    setError('')
    setLoading(true)
    try {
      const current = await schoolService.getCurriculumMonitoringOverview({
        ...(selectedGrade ? { grade: Number(selectedGrade) } : {}),
        ...(selectedClassName ? { className: selectedClassName } : {}),
        ...(selectedPeriodId ? { periodId: selectedPeriodId } : {}),
      })
      setOverview(current)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Curriculum monitoring could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [selectedClassName, selectedGrade, selectedPeriodId])

  useEffect(() => {
    let active = true
    void schoolService.listAcademicPeriods()
      .then((items) => { if (active) setPeriods(items) })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Academic periods could not be loaded.') })
    return () => { active = false }
  }, [])

  useEffect(() => { void refresh() }, [refresh])

  const gradeOptions = overview?.grades || []
  const classOptions = useMemo(() => {
    if (!selectedGrade) return []
    return gradeOptions.find((item) => item.grade === Number(selectedGrade))?.classrooms || []
  }, [gradeOptions, selectedGrade])

  useEffect(() => {
    if (!selectedGrade || !selectedClassName) {
      setClassReport(null)
      return
    }
    let active = true
    void schoolService.getCurriculumClassroomReport(Number(selectedGrade), selectedClassName, selectedPeriodId || undefined)
      .then((report) => { if (active) setClassReport(report) })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Classroom progress could not be loaded.') })
    return () => { active = false }
  }, [selectedClassName, selectedGrade, selectedPeriodId])

  const metrics = classReport?.metrics || overview?.metrics
  const definitions = classReport?.definitions || overview?.definitions
  const activePeriod = periods.find((period) => period.id === selectedPeriodId)

  return (
    <SchoolShell title="Curriculum Monitoring" subtitle="Review published, upcoming, draft and archived curriculum alongside real, verified learner progress.">
      <main className={styles.page}>
        {error ? <div className={styles.alert} role="alert">{error}</div> : null}
        <section className={styles.panel}>
          <div className={styles.panelHeading}>
            <div>
              <h2><ChartNoAxesCombined size={19} /> School curriculum overview</h2>
              <p>Curriculum lifecycle, planned targets, teacher delivery tracking, and verified learner progress are presented as separate evidence sources.</p>
            </div>
            <div className={styles.actions}>
              <button
                type="button"
                className={styles.buttonSecondary}
                onClick={() => {
                  setError('')
                  void schoolService.downloadCurriculumMonitoringCsv({
                    ...(selectedGrade ? { grade: Number(selectedGrade) } : {}),
                    ...(selectedClassName ? { className: selectedClassName } : {}),
                    ...(selectedPeriodId ? { periodId: selectedPeriodId } : {}),
                  }).catch((reason: unknown) => {
                    setError(reason instanceof Error ? reason.message : 'Curriculum monitoring could not be exported.')
                  })
                }}
              ><Download size={15} /> Export CSV</button>
              <button type="button" className={styles.buttonSecondary} onClick={() => void refresh()} disabled={loading}>Refresh</button>
            </div>
          </div>
          <div className={styles.filters}>
            <label className={styles.label} style={{ minWidth: 180 }}>Academic period
              <select className={styles.select} value={selectedPeriodId} onChange={(event) => setSelectedPeriodId(event.target.value)}>
                <option value="">All time</option>
                {periods.map((period) => <option key={period.id} value={period.id}>{period.academicYear} · {period.label} ({period.status})</option>)}
              </select>
            </label>
            <label className={styles.label} style={{ minWidth: 155 }}>Grade
              <select className={styles.select} value={selectedGrade} onChange={(event) => { setSelectedGrade(event.target.value); setSelectedClassName('') }}>
                <option value="">All grades</option>
                {gradeOptions.map((item) => <option key={item.grade} value={item.grade}>{item.grade === 0 ? 'Kindergarten' : `Grade ${item.grade}`} · {item.className}</option>)}
              </select>
            </label>
            <label className={styles.label} style={{ minWidth: 170 }}>Classroom section
              <select className={styles.select} value={selectedClassName} disabled={!selectedGrade} onChange={(event) => setSelectedClassName(event.target.value)}>
                <option value="">All sections</option>
                {classOptions.map((section) => section.className ? <option key={section.className} value={section.className}>{section.className} · {section.activeStudentCount} active</option> : null)}
              </select>
            </label>
          </div>
          {activePeriod ? <div className={styles.info}>Reporting dates: {activePeriod.startDate} through {activePeriod.endDate}. Active enrolment is current; activity and completion measures use this selected date range.</div> : null}
          {loading && !overview ? <div className={styles.empty} role="status">Loading curriculum and progress records…</div> : null}
          {metrics ? (
            <div className={styles.dataGrid} style={{ marginTop: 16 }}>
              {Object.entries(metrics).map(([key, value]) => (
                <div className={styles.metric} key={key}>
                  <span className={styles.metricLabel}>{metricLabel(key)}</span>
                  <strong className={styles.metricValue}>{metricDisplay(key, value as number | null)}</strong>
                </div>
              ))}
            </div>
          ) : null}
        </section>

        {classReport ? (
          <section className={styles.panel}>
            <div className={styles.panelHeading}>
              <div><h2><Users size={19} /> Grade {classReport.grade} · {classReport.className}</h2><p>{classReport.activeStudents} active learners in this roster group. Progress is based on persisted learning records.</p></div>
              <button type="button" className={styles.buttonQuiet} onClick={() => setSelectedClassName('')}>Clear classroom filter</button>
            </div>
            <p className={styles.info}>{classReport.deliveryTracking.reportedSessions} completed session(s) reported by teachers. {classReport.deliveryTracking.metric}</p>
          </section>
        ) : null}

        <section className={styles.panel}>
          <div className={styles.panelHeading}>
            <div><h2><GraduationCap size={19} /> Grade and classroom summaries</h2><p>Curriculum status is not a completion claim. Student completion counts come from verified progress records.</p></div>
          </div>
          {overview?.grades.length ? (
            <div className={styles.cards}>
              {overview.grades.map((grade) => (
                <article className={styles.card} key={grade.grade}>
                  <div className={styles.panelHeading} style={{ marginBottom: 8 }}>
                    <div><h3>{grade.grade === 0 ? 'Kindergarten' : `Grade ${grade.grade}`}</h3><p>{grade.className}</p></div>
                    <span className={`${styles.badge} ${grade.curriculumStatus === 'draft' ? styles.badgeWarning : ''}`}>{grade.curriculumStatus}</span>
                  </div>
                  <div className={styles.muted} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5 }}>
                    <span>Levels: {grade.curriculum.levels}</span>
                    <span>Draft: {grade.curriculum.draftLevels}</span>
                    <span>Published: {grade.curriculum.publishedLevels}</span>
                    <span>Upcoming: {grade.curriculum.upcomingLevels}</span>
                    <span>Archived: {grade.curriculum.archivedLevels}</span>
                    <span>Planned targets: {grade.milestones.planned || 0}</span>
                    <span>Teacher-reported sessions: {grade.teacherReportedSessions}</span>
                  </div>
                  {grade.classrooms.length ? (
                    <div style={{ display: 'grid', gap: 7, marginTop: 13 }}>
                      {grade.classrooms.map((section) => (
                        <div key={section.className || 'unsectioned'} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '8px 10px', background: '#f5faff', borderRadius: 9 }}>
                          <span className={styles.muted}>{section.className || 'Unsectioned'} · {section.activeStudentCount} active / {section.studentCount} total</span>
                          {section.className ? <button type="button" className={styles.buttonQuiet} onClick={() => { setSelectedGrade(String(grade.grade)); setSelectedClassName(section.className || '') }}>View progress</button> : null}
                        </div>
                      ))}
                    </div>
                  ) : <p className={styles.muted}>No student classroom groups are recorded for this grade.</p>}
                  <Link className={styles.buttonSecondary} href={`/school/curriculum-monitoring/grades/${grade.grade}${selectedPeriodId ? `?periodId=${encodeURIComponent(selectedPeriodId)}` : ''}`} style={{ marginTop: 14 }}>
                    Curriculum details <ArrowRight size={14} />
                  </Link>
                </article>
              ))}
            </div>
          ) : !loading ? <div className={styles.empty}>No curriculum grades are available to monitor.</div> : null}
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHeading}>
            <div><h2><CalendarClock size={19} /> Upcoming planned milestones</h2><p>These are targets from the Academic Planner. They are not inferred delivery or student completion.</p></div>
          </div>
          {overview?.upcomingMilestones.length ? (
            <div className={styles.tableWrap}><table className={styles.table}>
              <thead><tr><th>Target date</th><th>Milestone</th><th>Grade / section</th><th>Curriculum link</th></tr></thead>
              <tbody>{overview.upcomingMilestones.map((milestone) => <tr key={milestone.id}>
                <td>{new Date(`${milestone.targetDate}T00:00:00`).toLocaleDateString()}</td>
                <td>{milestone.title}</td>
                <td>{milestone.grade === 0 ? 'Kindergarten' : `Grade ${milestone.grade}`}{milestone.sectionName ? ` · ${milestone.sectionName}` : ''}</td>
                <td>{milestone.levelId ? <Link href={`/school/curriculum-monitoring/levels/${milestone.levelId}${selectedPeriodId ? `?periodId=${encodeURIComponent(selectedPeriodId)}` : ''}`}>View level</Link> : '—'}</td>
              </tr>)}</tbody>
            </table></div>
          ) : <div className={styles.empty}>No upcoming planned milestones for this filter.</div>}
        </section>

        <details className={styles.panel}>
          <summary style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 800, color: '#164c79' }}><CircleHelp size={17} /> Metric definitions and evidence notes</summary>
          <dl style={{ display: 'grid', gridTemplateColumns: 'minmax(180px, 1fr) 3fr', gap: '9px 16px', marginTop: 16 }}>
            {Object.entries(definitions || {}).map(([key, definition]) => <div key={key} style={{ display: 'contents' }}>
              <dt style={{ color: '#244564', fontSize: 12, fontWeight: 800 }}>{metricLabel(key)}</dt>
              <dd className={styles.muted} style={{ margin: 0 }}>{definition}</dd>
            </div>)}
          </dl>
          <p className={styles.info} style={{ marginTop: 16 }}>
            {overview?.deliveryTracking.totalReportedSessions ?? 0} completed classroom sessions were explicitly reported by teachers.
            {' '}{overview?.deliveryTracking.metric || 'Teacher reports are separate from independently verified student progression.'}
            {' '}Draft, upcoming, published, archived, planned, and verified completion statuses remain separate.
          </p>
        </details>
      </main>
    </SchoolShell>
  )
}
