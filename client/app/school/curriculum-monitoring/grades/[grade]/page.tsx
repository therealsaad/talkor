'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { ArrowLeft, BookOpenCheck, CalendarClock, Users } from 'lucide-react'
import { SchoolShell } from '@/components/school/school-shell'
import { schoolService, type AcademicPeriodView, type CurriculumClassroomReport, type CurriculumGradeDetail } from '@/services/school-service'
import styles from '../../../school-admin-modules.module.css'

function badgeVariant(value: string) {
  if (value === 'draft' || value === 'UPCOMING') return styles.badgeWarning
  if (value === 'ARCHIVED') return styles.badgeMuted
  return ''
}

function levelHref(levelId: string, periodId: string, className: string) {
  const query = new URLSearchParams()
  if (periodId) query.set('periodId', periodId)
  if (className) query.set('className', className)
  const suffix = query.toString()
  return `/school/curriculum-monitoring/levels/${levelId}${suffix ? `?${suffix}` : ''}`
}

export default function CurriculumGradePage() {
  const params = useParams<{ grade: string }>()
  const grade = Number(params.grade)
  const [periodId, setPeriodId] = useState('')
  const [periods, setPeriods] = useState<AcademicPeriodView[]>([])
  const [selectedClassName, setSelectedClassName] = useState('')
  const [classReport, setClassReport] = useState<CurriculumClassroomReport | null>(null)
  const [detail, setDetail] = useState<CurriculumGradeDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (!Number.isInteger(grade) || grade < 0 || grade > 10) {
      setError('Invalid grade')
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    try {
      setDetail(await schoolService.getCurriculumGradeDetail(grade, periodId || undefined))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Grade curriculum details could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [grade, periodId])

  useEffect(() => {
    setPeriodId(new URLSearchParams(window.location.search).get('periodId') || '')
    void schoolService.listAcademicPeriods()
      .then(setPeriods)
      .catch((reason) => setError(reason instanceof Error ? reason.message : 'Academic periods could not be loaded.'))
  }, [])
  useEffect(() => { void load() }, [load])
  useEffect(() => {
    if (!selectedClassName) {
      setClassReport(null)
      return
    }
    let active = true
    void schoolService.getCurriculumClassroomReport(grade, selectedClassName, periodId || undefined)
      .then((report) => { if (active) setClassReport(report) })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Classroom progress could not be loaded.') })
    return () => { active = false }
  }, [grade, periodId, selectedClassName])

  return (
    <SchoolShell title={grade === 0 ? 'Kindergarten curriculum' : `Grade ${grade} curriculum`} subtitle="Curriculum lifecycle and actual class roster groups, with planning and learner evidence kept distinct.">
      <main className={styles.page}>
        {error ? <div className={styles.alert} role="alert">{error}</div> : null}
        <Link href="/school/curriculum-monitoring" className={styles.buttonSecondary}><ArrowLeft size={15} /> Curriculum overview</Link>
        {detail ? (
          <>
            <section className={styles.panel}>
              <div className={styles.panelHeading}>
                <div><h2><BookOpenCheck size={19} /> {detail.className}</h2><p>{detail.grade === 0 ? 'Kindergarten curriculum' : `Grade ${detail.grade}`} · Class curriculum status: <span className={`${styles.badge} ${badgeVariant(detail.curriculumStatus)}`}>{detail.curriculumStatus}</span></p></div>
                <label className={styles.label} style={{ minWidth: 220 }}>Academic period<select className={styles.select} value={periodId} onChange={(event) => setPeriodId(event.target.value)}><option value="">All time</option>{periods.map((period) => <option key={period.id} value={period.id}>{period.academicYear} · {period.label}</option>)}</select></label>
              </div>
              {detail.metrics ? <div className={styles.dataGrid}>
                <div className={styles.metric}><span className={styles.metricLabel}>Active enrolled learners</span><strong className={styles.metricValue}>{detail.metrics.enrolledStudents}</strong></div>
                <div className={styles.metric}><span className={styles.metricLabel}>Verified level completions</span><strong className={styles.metricValue}>{detail.metrics.uniqueVerifiedLevelCompletions}</strong></div>
                <div className={styles.metric}><span className={styles.metricLabel}>Learners with activity</span><strong className={styles.metricValue}>{detail.metrics.studentsWithLearningActivity}</strong></div>
                <div className={styles.metric}><span className={styles.metricLabel}>In-progress learners</span><strong className={styles.metricValue}>{detail.metrics.studentsInProgress}</strong></div>
              </div> : <div className={styles.info}>Verified learner metrics are not available for this grade.</div>}
              <div className={styles.dataGrid} style={{ marginTop: 12 }}>
                <div className={styles.metric}><span className={styles.metricLabel}>Teacher-reported completed sessions</span><strong className={styles.metricValue}>{detail.deliveryTracking.reportedSessions}</strong></div>
              </div>
              <p className={styles.info} style={{ marginTop: 14 }}>{detail.deliveryTracking.metric} Verified learner progress is sourced from recorded progress and activity evidence.</p>
            </section>

            <section className={styles.panel}>
              <div className={styles.panelHeading}><div><h2><Users size={19} /> Actual roster groups</h2><p>Section labels are derived from persisted student records. Grade-wide teacher assignments may cover all shown sections.</p></div></div>
              {detail.classrooms.length ? <div className={styles.cards}>{detail.classrooms.map((section) => (
                <article className={styles.card} key={section.className || 'unsectioned'}>
                  <h3>{section.className || 'Unsectioned learners'}</h3>
                  <p className={styles.muted}>{section.activeStudentCount} active · {section.studentCount} total</p>
                  {section.teachers.length ? <p className={styles.muted}>Teachers: {section.teachers.map((teacher) => `${teacher.teacherName}${teacher.sectionName ? ` (${teacher.sectionName})` : ' (grade-wide)'}`).join(', ')}</p> : <p className={styles.muted}>No current teacher allocation found.</p>}
                  {section.className ? <button type="button" className={styles.buttonSecondary} onClick={() => setSelectedClassName(section.className || '')}>View classroom progress</button> : null}
                </article>
              ))}</div> : <div className={styles.empty}>No student roster groups exist for this grade.</div>}
            </section>

            <section className={styles.panel}>
              <div className={styles.panelHeading}><div><h2>Levels</h2><p>Publication availability and internal curriculum status are independent fields from verified completion.</p></div></div>
              {detail.levels.length ? <div className={styles.cards}>{detail.levels.map((level) => (
                <article className={styles.card} key={level.id}>
                  <div className={styles.panelHeading} style={{ marginBottom: 8 }}>
                    <div><h3>Level {level.number} · {level.title}</h3><p>Term {level.term} · {level.lessonCount} lessons · {level.curriculumVersion}</p></div>
                  </div>
                  <div className={styles.actions}>
                    <span className={`${styles.badge} ${badgeVariant(level.curriculumStatus)}`}>Curriculum: {level.curriculumStatus}</span>
                    <span className={`${styles.badge} ${badgeVariant(level.availability)}`}>Availability: {level.availability.toLowerCase()}</span>
                    <span className={`${styles.badge} ${styles.badgeMuted}`}>Teacher reports: {level.teacherReportedSessions}</span>
                  </div>
                  <Link className={styles.button} href={levelHref(level.id, periodId, selectedClassName)} style={{ marginTop: 14 }}>
                    Level progress details
                  </Link>
                </article>
              ))}</div> : <div className={styles.empty}>No curriculum levels are attached to this grade yet.</div>}
            </section>

            <section className={styles.panel}>
              <div className={styles.panelHeading}><div><h2><CalendarClock size={19} /> Instructional milestones</h2><p>Planned targets and their manually updated status.</p></div></div>
              {detail.milestones.length ? <div className={styles.tableWrap}><table className={styles.table}>
                <thead><tr><th>Target</th><th>Milestone</th><th>Section</th><th>Status</th></tr></thead>
                <tbody>{detail.milestones.map((milestone) => <tr key={milestone.id}><td>{new Date(`${milestone.targetDate}T00:00:00`).toLocaleDateString()}</td><td>{milestone.title}{milestone.description ? <div className={styles.muted}>{milestone.description}</div> : null}</td><td>{milestone.sectionName || 'All sections'}</td><td><span className={styles.badge}>{milestone.status}</span></td></tr>)}</tbody>
              </table></div> : <div className={styles.empty}>No milestones are linked to this grade.</div>}
            </section>
          </>
        ) : loading ? <div className={styles.empty} role="status">Loading grade curriculum…</div> : null}
        {classReport ? <section className={styles.panel}>
          <div className={styles.panelHeading}>
            <div><h2>Grade {classReport.grade} · {classReport.className} progress</h2><p>{classReport.activeStudents} active learners; verified metrics are scoped to this roster group.</p></div>
            <button type="button" className={styles.buttonQuiet} onClick={() => setSelectedClassName('')}>Clear</button>
          </div>
          <div className={styles.dataGrid}>
            <div className={styles.metric}><span className={styles.metricLabel}>With learning activity</span><strong className={styles.metricValue}>{classReport.metrics.studentsWithLearningActivity}</strong></div>
            <div className={styles.metric}><span className={styles.metricLabel}>Verified completions</span><strong className={styles.metricValue}>{classReport.metrics.uniqueVerifiedLevelCompletions}</strong></div>
            <div className={styles.metric}><span className={styles.metricLabel}>In progress</span><strong className={styles.metricValue}>{classReport.metrics.studentsInProgress}</strong></div>
            <div className={styles.metric}><span className={styles.metricLabel}>Active this period</span><strong className={styles.metricValue}>{classReport.metrics.activeLearnersInPeriod}</strong></div>
          </div>
        </section> : null}
      </main>
    </SchoolShell>
  )
}
