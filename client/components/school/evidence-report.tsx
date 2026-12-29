'use client'

import { useEffect, useState } from 'react'
import { FileText, Printer, RefreshCw } from 'lucide-react'
import { apiClient } from '@/lib/api-client'
import { formatLearningDuration } from '@/lib/learning-duration'
import type { MeasuredLearningTime } from '@/services/school-service'

type Period = 'daily' | 'weekly' | 'monthly'
type Evidence = { title: string; attempts: number; correct: number; scored: number; learners: number }
type Report = {
  title: string; schoolName: string; period: Period; generatedAt: string; window: { from: string; to: string; timeZone: string }
  student: { fullName: string; grade: number; className: string | null; rollNumber: string } | null
  metrics: { enrolled: number; activeLearners: number; activeDays: number; attempts: number; scoredAttempts: number; correctAttempts: number; correctRate: number | null; completedLevels: number; learningTime: MeasuredLearningTime }
  guidedCoverage?: { truncated: boolean; units: Array<{ title: string; acknowledged: number; planned: number; skills: Array<{ label: string; acknowledged: number; planned: number }> }> } | null
  whatPractised: Evidence[]; strengths: Evidence[]; needsPractice: Evidence[]; completedLevels: { title: string; count: number }[]
  recommendations: string[]; aiAdvice: string[]; insightSource: string; notes: string
}
const date = (value: string) => new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' }).format(new Date(value))
const dateTime = (value: string) => new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(value))
const gradeName = (grade: number) => grade === 0 ? 'Kindergarten' : 'Class ' + grade

function EvidenceSection({ title, rows, group, empty }: { title: string; rows: Evidence[]; group: boolean; empty: string }) {
  return <section className="a4-section">
    <h3>{title}</h3>
    {rows.length ? <ul className="a4-evidence-list">{rows.map((row, i) => <li key={row.title + i}>
      <strong>{row.title}</strong>
      <span>{row.attempts} {row.attempts === 1 ? 'attempt' : 'attempts'} · {row.scored ? row.correct + '/' + row.scored + ' correct' : 'No scored answers'}{group ? ' · ' + row.learners + ' learners' : ''}</span>
    </li>)}</ul> : <p className="a4-muted">{empty}</p>}
  </section>
}

export function EvidenceReport({ studentId }: { studentId?: string }) {
  const [period, setPeriod] = useState<Period>('weekly')
  const [grade, setGrade] = useState('')
  const [division, setDivision] = useState('')
  const [revision, setRevision] = useState(0)
  const [report, setReport] = useState<Report | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    if (studentId) return
    const params = new URLSearchParams(window.location.search)
    const initialGrade = params.get('grade')
    const initialDivision = params.get('division')
    if (initialGrade !== null && /^([0-9]|10)$/.test(initialGrade)) {
      setGrade(initialGrade)
      if (initialGrade !== '0' && initialDivision && /^[A-D]$/.test(initialDivision)) setDivision(initialDivision)
    }
  }, [studentId])
  useEffect(() => {
    let active = true
    setLoading(true); setError(''); setReport(null)
    const query = new URLSearchParams({ period })
    if (studentId) query.set('studentId', studentId)
    else if (grade) { query.set('grade', grade); if (division && grade !== '0') query.set('division', division) }
    apiClient<Report>('/analytics/evidence-report?' + query.toString())
      .then(value => { if (active) setReport(value) })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : 'Report unavailable. Try again.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [period, grade, division, studentId, revision])
  const m = report?.metrics
  return <div className="a4-studio">
    <div className="a4-controls">
      <div className="a4-filter"><label htmlFor="a4-period">Period</label><select id="a4-period" value={period} onChange={e => setPeriod(e.target.value as Period)}><option value="daily">Today</option><option value="weekly">Last 7 days</option><option value="monthly">Last 30 days</option></select></div>
      {!studentId && <>
        <div className="a4-filter"><label htmlFor="a4-grade">Class</label><select id="a4-grade" value={grade} onChange={e => { setGrade(e.target.value); setDivision('') }}><option value="">All authorized classes</option>{Array.from({ length: 11 }, (_, n) => <option key={n} value={n}>{gradeName(n)}</option>)}</select></div>
        <div className="a4-filter"><label htmlFor="a4-division">Division</label><select id="a4-division" value={division} disabled={!grade || grade === '0'} onChange={e => setDivision(e.target.value)}><option value="">All divisions</option>{['A','B','C','D'].map(d => <option key={d}>{d}</option>)}</select></div>
      </>}
      <button type="button" disabled={loading} onClick={() => setRevision(r => r + 1)}><RefreshCw size={16} /> Refresh</button>
      <button type="button" className="a4-primary" disabled={loading || !report || !!error} onClick={() => window.print()}><Printer size={16} /> Print / Save PDF</button>
    </div>
    {error ? <p role="alert" className="a4-error">{error}</p> : loading || !report || !m ? <p role="status" className="a4-loading">Retrieving authorized learning records…</p> :
      <article className="a4-report">
        <header className="a4-report-header"><div><div className="a4-school-name"><FileText size={19} /> {report.schoolName}</div><h2>{studentId ? 'Parent learning report' : 'Classroom learning report'}</h2><p>{report.title}{report.student ? ' · ' + gradeName(report.student.grade) + (report.student.className ? ' · ' + report.student.className : '') + ' · Roll ' + report.student.rollNumber : ''}</p></div><div className="a4-report-date">{date(report.window.from)} – {date(report.window.to)}<small>Generated {dateTime(report.generatedAt)} IST</small></div></header>
        <div className="a4-metrics">
          {([
            [studentId ? 'Days with attempts' : 'Active learners', studentId ? m.activeDays : m.activeLearners + '/' + m.enrolled],
            ['Measured learning time', formatLearningDuration(m.learningTime.seconds)],
            ['Recorded attempts', m.attempts],
            ['Correct answers', m.correctRate === null ? 'Not assessed' : m.correctRate + '%'],
            ['Levels completed in period', m.completedLevels],
            ['Scored answers', m.scoredAttempts],
          ] as [string, string | number][]).map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}
        </div>
        <p className="a4-coverage">Time coverage: {m.learningTime.trackedStudents} of {m.enrolled} learners measured{m.learningTime.firstMeasuredAt ? ' · since ' + date(m.learningTime.firstMeasuredAt) : ''}. Unmeasured time is unknown, not zero.</p>
        <EvidenceSection title="What was practised" rows={report.whatPractised} group={!studentId} empty="No saved topic attempts in this period." />
        {report.guidedCoverage && <section className="a4-section">
          <h3>Guided Class 1 practice · cumulative</h3>
          {report.guidedCoverage.units.length ? <ul className="a4-evidence-list">{report.guidedCoverage.units.map((unit, i) => <li key={unit.title + i}>
            <strong>{unit.title} · {unit.acknowledged}/{unit.planned} acknowledged speaking steps</strong>
            <span>{unit.skills.map(skill => skill.label + ' ' + skill.acknowledged + '/' + skill.planned).join(' · ')}</span>
          </li>)}</ul> : <p className="a4-muted">No consent-authorized guided records available.</p>}
          <p className="a4-muted">Cumulative acknowledged practice only, not period totals or mastery scores.{report.guidedCoverage.truncated ? ' Limited to the existing authorized cohort sample.' : ''}</p>
        </section>}
        <div className="a4-two-col">
          <EvidenceSection title="Demonstrated strengths" rows={report.strengths} group={!studentId} empty="More repeated scored practice is needed before identifying strengths." />
          <EvidenceSection title="Areas to practise" rows={report.needsPractice} group={!studentId} empty="No repeated low-scoring activities identified in this period; this is not proof of mastery." />
        </div>
        <section className="a4-section"><h3>Curriculum milestones</h3>{report.completedLevels.length ? <ul className="a4-evidence-list">{report.completedLevels.map((row, i) => <li key={row.title + i}><strong>{row.title}</strong><span>{row.count} recorded {row.count === 1 ? 'completion' : 'completions'}</span></li>)}</ul> : <p className="a4-muted">No new level completion recorded in this period.</p>}</section>
        <section className="a4-section a4-next"><h3>{studentId ? 'Next steps at home' : 'Next teaching steps'}</h3><ul>{report.recommendations.map((item,i) => <li key={i}>{item}</li>)}</ul>{report.aiAdvice.length > 0 && <><h4>Optional AI-generated practice ideas</h4><ul>{report.aiAdvice.map((item,i) => <li key={i}>{item}</li>)}</ul></>}</section>
        <footer className="a4-notes"><strong>Talkora · Learning evidence</strong><p>{report.notes}</p><p>Confidential educational report · Share only with the authorized school staff or the learner’s parent/guardian.</p></footer>
      </article>}
  </div>
}
