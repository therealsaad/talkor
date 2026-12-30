'use client'

import { useEffect, useMemo, useState } from 'react'
import { Activity, BarChart3, Clock3, FileText, Printer, RefreshCw, Users } from 'lucide-react'
import { apiClient } from '@/lib/api-client'
import { formatLearningDuration } from '@/lib/learning-duration'
import type { MeasuredLearningTime } from '@/services/school-service'

type Period = 'daily' | 'weekly' | 'monthly' | 'quarterly'
type Evidence = { title: string; attempts: number; correct: number; scored: number; learners: number }
type Day = { date: string; attempts: number; scored: number; correct: number; classroomEvents: number; speakingSteps: number; voiceSessions: number; voiceSeconds: number; lessonSeconds: number; activeLearners: number }
type Report = {
  title: string; schoolName: string; period: Period; generatedAt: string; window: { from: string; to: string; timeZone: string }
  student: { fullName: string; grade: number; className: string | null; rollNumber: string } | null
  metrics: { enrolled: number; activeLearners: number; activeDays: number; attempts: number; scoredAttempts: number; correctAttempts: number; correctRate: number | null; completedLevels: number; learningTime: MeasuredLearningTime }
  trend?: Day[]; cohorts?: Array<{ grade: number; division: string | null; enrolled: number; active: number; completed: number; inProgress: number; lessonTime?: { seconds: number | null; tracked: number } }>
  cumulative?: { completed: number; inProgress: number; lastActivity: string | null }
  guidedCoverage?: { truncated: boolean; units: Array<{ title: string; acknowledged: number; planned: number; skills: Array<{ label: string; acknowledged: number; planned: number }> }> } | null
  whatPractised: Evidence[]; strengths: Evidence[]; needsPractice: Evidence[]; completedLevels: { title: string; count: number }[]
  recommendations: string[]; aiAdvice: string[]; insightSource: string; notes: string
}
const date = (value: string) => new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' }).format(new Date(value))
const dateTime = (value: string) => new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(value))
const shortDay = (value: string) => new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(value + 'T00:00:00Z'))
const gradeName = (grade: number) => grade === 0 ? 'Kindergarten' : 'Class ' + grade
const fmt = (number: number) => new Intl.NumberFormat('en-IN').format(number)
const ratio = (n: number, d: number) => d ? Math.round(n / d * 100) : 0
type MetricKey = 'attempts' | 'classroomEvents' | 'voiceSessions' | 'lessonSeconds'
const trendMetrics: { key: MetricKey; label: string }[] = [
  { key: 'attempts', label: 'Answer attempts' }, { key: 'classroomEvents', label: 'Classroom events' },
  { key: 'voiceSessions', label: 'Voice sessions' }, { key: 'lessonSeconds', label: 'Lesson time' },
]
function TrendChart({ days }: { days: Day[] }) {
  const [metric, setMetric] = useState<MetricKey>('attempts')
  const [selection, setSelection] = useState<string | null>(null)
  const buckets = useMemo(() => {
    const step = days.length > 31 ? 7 : 1
    return Array.from({ length: Math.ceil(days.length / step) }, (_, i) => {
      const group = days.slice(i * step, (i + 1) * step)
      const base = { from: group[0].date, to: group[group.length - 1].date, attempts: 0, scored: 0, correct: 0, classroomEvents: 0, speakingSteps: 0, voiceSessions: 0, voiceSeconds: 0, lessonSeconds: 0, activeDays: 0 }
      for (const d of group) { for (const k of ['attempts','scored','correct','classroomEvents','speakingSteps','voiceSessions','voiceSeconds','lessonSeconds'] as const) base[k] += d[k]; if (d.activeLearners) base.activeDays++ }
      return base
    })
  }, [days])
  const selected = buckets.find(b => b.from === selection) ?? [...buckets].reverse().find(b => b[metric] > 0) ?? buckets[buckets.length - 1]
  const max = Math.max(1, ...buckets.map(b => b[metric]))
  const value = (n: number) => metric === 'lessonSeconds' ? formatLearningDuration(n) : fmt(n)
  return <section className="report-panel report-trend">
    <div className="report-panel-heading"><div><h3><Activity size={19}/> Learning activity over time</h3><p>{days.length > 31 ? 'Seven-day intervals' : 'Daily records'} · India Standard Time</p></div><span className="report-chart-total">{value(buckets.reduce((n,b) => n+b[metric],0))}</span></div>
    <div className="report-tabs a4-noprint" role="group" aria-label="Chart metric">{trendMetrics.map(x => <button key={x.key} type="button" aria-pressed={metric === x.key} onClick={() => { setMetric(x.key); setSelection(null) }}>{x.label}</button>)}</div>
    <div className="report-print-label">{trendMetrics.find(x => x.key === metric)?.label}</div>
    {!days.length ? <p className="report-empty">Activity history is unavailable. Refresh after the reporting service updates.</p> : <>
      {!buckets.some(b => b[metric] > 0) && <p className="report-empty">No {trendMetrics.find(x => x.key === metric)?.label.toLowerCase()} recorded for this period.</p>}
      <div className="report-chart" style={{ gridTemplateColumns: 'repeat(' + buckets.length + ', minmax(0,1fr))' }} aria-label={trendMetrics.find(x => x.key === metric)?.label + ' over time'}>
        {buckets.map((b,i) => <button key={b.from} type="button" className={'report-chart-column' + (selected?.from === b.from ? ' is-selected' : '')} onClick={() => setSelection(b.from)} aria-pressed={selected?.from === b.from} aria-label={shortDay(b.from) + (b.to !== b.from ? ' to ' + shortDay(b.to) : '') + ': ' + value(b[metric])} title={shortDay(b.from) + ': ' + value(b[metric])}><span className="report-chart-track"><span style={{ height: (b[metric] ? Math.max(3, b[metric]/max*100) : 0) + '%' }} /></span><span className="report-chart-date">{buckets.length <= 14 || i % 5 === 0 || i === buckets.length - 1 ? shortDay(b.from) : '·'}</span></button>)}
      </div>
      {selected && <div className="report-chart-details" aria-live="polite"><strong>{shortDay(selected.from)}{selected.to !== selected.from ? ' – ' + shortDay(selected.to) : ''}</strong><span>{fmt(selected.attempts)} attempts</span><span>{selected.scored ? ratio(selected.correct,selected.scored) + '% correct' : 'No scored answers'}</span><span>{fmt(selected.voiceSessions)} voice sessions</span><span>{fmt(selected.speakingSteps)} speaking steps saved</span><span>{selected.lessonSeconds ? formatLearningDuration(selected.lessonSeconds) + ' lesson time' : 'No lesson time recorded'}</span></div>}
      <details className="report-data-table a4-noprint"><summary>View activity data</summary><div className="report-table-wrap"><table><thead><tr><th>Date</th><th>Attempts</th><th>Correct / scored</th><th>Voice sessions</th><th>Speaking steps</th><th>Lesson time</th></tr></thead><tbody>{days.map(d => <tr key={d.date}><td>{shortDay(d.date)}</td><td>{d.attempts}</td><td>{d.scored ? d.correct + ' / ' + d.scored : '—'}</td><td>{d.voiceSessions}</td><td>{d.speakingSteps}</td><td>{d.lessonSeconds ? formatLearningDuration(d.lessonSeconds) : '—'}</td></tr>)}</tbody></table></div></details>
    </>}
  </section>
}

function EvidenceSection({ title, rows, group, empty }: { title: string; rows: Evidence[]; group: boolean; empty: string }) {
  return <section className="report-panel"><h3>{title}</h3>{rows.length ? <ul className="report-topic-list">{rows.map((row, i) => <li key={row.title + i}>
    <div className="report-topic-label"><strong>{row.title}</strong><b>{row.scored ? ratio(row.correct,row.scored) + '%' : '—'}</b></div>
    {row.scored > 0 && <div className="report-progress-track" role="img" aria-label={row.correct + ' correct of ' + row.scored}><span style={{ width: ratio(row.correct,row.scored) + '%' }}/></div>}
    <small>{row.attempts} {row.attempts === 1 ? 'attempt' : 'attempts'} · {row.scored ? row.correct + '/' + row.scored + ' correct' : 'No scored answers'}{group ? ' · ' + row.learners + ' learners' : ''}</small>
  </li>)}</ul> : <p className="report-empty">{empty}</p>}</section>
}

export function EvidenceReport({ studentId }: { studentId?: string }) {
  const [period, setPeriod] = useState<Period>(studentId ? 'quarterly' : 'monthly')
  const [grade, setGrade] = useState('')
  const [division, setDivision] = useState('')
  const [revision, setRevision] = useState(0)
  const [report, setReport] = useState<Report | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [autoRefresh, setAutoRefresh] = useState(true)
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
    let active = true, pending = false
    const controller = new AbortController()
    setLoading(true); setError(''); setReport(null)
    const query = new URLSearchParams({ period })
    if (studentId) query.set('studentId', studentId)
    else if (grade) { query.set('grade', grade); if (division && grade !== '0') query.set('division', division) }
    const refresh = async () => {
      if (!active || pending || document.visibilityState === 'hidden') return
      pending = true; setLoading(true)
      try { const next = await apiClient<Report>('/analytics/evidence-report?' + query.toString(), { signal: controller.signal }); if (active) { setReport(next); setError('') } }
      catch (reason) { if (active) { setReport(null); setError(reason instanceof Error ? reason.message : 'Report unavailable. Try again.') } }
      finally { pending = false; if (active) setLoading(false) }
    }
    void refresh()
    const tick = autoRefresh ? window.setInterval(refresh, 60_000) : undefined
    if (autoRefresh) document.addEventListener('visibilitychange', refresh)
    return () => { active = false; controller.abort(); window.clearInterval(tick); document.removeEventListener('visibilitychange', refresh) }
  }, [period, grade, division, studentId, revision, autoRefresh])
  const m = report?.metrics
  const days = report?.trend ?? []
  const voiceSessions = days.reduce((n,d) => n+d.voiceSessions,0)
  const voiceSeconds = days.reduce((n,d) => n+d.voiceSeconds,0)
  const speakingSteps = days.reduce((n,d) => n+d.speakingSteps,0)
  return <div className="a4-studio">
    <div className="a4-controls report-controls">
      <div className="a4-filter"><label htmlFor="a4-period">Date range</label><select id="a4-period" value={period} onChange={e => setPeriod(e.target.value as Period)}><option value="daily">Today</option><option value="weekly">Last 7 days</option><option value="monthly">Last 30 days</option><option value="quarterly">Last 90 days</option></select></div>
      {!studentId && <><div className="a4-filter"><label htmlFor="a4-grade">Class</label><select id="a4-grade" value={grade} onChange={e => { setGrade(e.target.value); setDivision('') }}><option value="">All authorized classes</option>{Array.from({ length: 11 }, (_, n) => <option key={n} value={n}>{gradeName(n)}</option>)}</select></div><div className="a4-filter"><label htmlFor="a4-division">Division</label><select id="a4-division" value={division} disabled={!grade || grade === '0'} onChange={e => setDivision(e.target.value)}><option value="">All divisions</option>{['A','B','C','D'].map(d => <option key={d}>{d}</option>)}</select></div></>}
      <button type="button" disabled={loading} onClick={() => setRevision(r => r + 1)}><RefreshCw size={16} /> {loading ? 'Updating…' : 'Refresh'}</button>
      <button type="button" className="a4-primary" disabled={loading || !report || !!error} onClick={() => window.print()}><Printer size={16} /> Print / Save PDF</button>
      <label className="report-auto"><input type="checkbox" checked={autoRefresh} onChange={e => setAutoRefresh(e.target.checked)}/> Auto-refresh every minute</label>
    </div>
    {error ? <p role="alert" className="a4-error">{error}</p> : !report || !m ? <p role="status" className="a4-loading">Retrieving learning records…</p> :
      <article className="a4-report report-analytics">
        <header className="a4-report-header"><div><div className="a4-school-name"><FileText size={19} /> {report.schoolName}</div><h2>{studentId ? 'Student learning portfolio' : 'Learning performance'}</h2><p>{report.title}{report.student ? ' · ' + gradeName(report.student.grade) + (report.student.className ? ' · ' + report.student.className : '') + ' · Roll ' + report.student.rollNumber : ''}</p></div><div className="a4-report-date">{date(report.window.from)} – {date(report.window.to)}<small>{loading ? 'Refreshing' : 'Updated ' + dateTime(report.generatedAt) + ' IST'}</small></div></header>
        <div className="report-kpis">
          <div><span><Users size={17}/>{studentId ? 'Learning days' : 'Active learners'}</span><strong>{studentId ? m.activeDays : m.activeLearners + '/' + m.enrolled}</strong><small>Any saved classroom activity</small></div>
          <div><span><Clock3 size={17}/> Active lesson time</span><strong>{m.learningTime.seconds == null ? '—' : formatLearningDuration(m.learningTime.seconds)}</strong><small>{m.learningTime.seconds == null ? 'No lesson-time history yet' : m.learningTime.trackedStudents + ' learners tracked'}</small></div>
          <div><span><Activity size={17}/> Voice practice</span><strong>{voiceSessions}</strong><small>{voiceSeconds ? formatLearningDuration(voiceSeconds) + ' recorded session time' : 'No completed session duration'}</small></div>
          <div><span><BarChart3 size={17}/> Answer accuracy</span><strong>{m.correctRate === null ? '—' : m.correctRate + '%'}</strong><small>{m.scoredAttempts ? m.correctAttempts + ' of ' + m.scoredAttempts + ' scored answers' : 'Awaiting scored answers'}</small></div>
          <div><span>Answer attempts</span><strong>{fmt(m.attempts)}</strong><small>{speakingSteps} newly saved speaking steps (separate)</small></div>
          <div><span>Level completions</span><strong>{fmt(m.completedLevels)}</strong><small>In the selected period</small></div>
        </div>
        <TrendChart days={days}/>
        <div className="report-grid">
          <section className="report-panel"><h3>Curriculum progress</h3><p className="report-muted">All-time standard curriculum records</p>{report.cumulative ? <><div className="report-progress-pair"><div><strong>{report.cumulative.completed}</strong><span>Completed level records</span></div><div><strong>{report.cumulative.inProgress}</strong><span>Levels in progress</span></div></div><p className="report-muted">{report.cumulative.lastActivity ? 'Last saved curriculum activity: ' + dateTime(report.cumulative.lastActivity) : 'No dated curriculum activity saved.'} KG completions are shown separately below.</p></> : <p className="report-empty">Curriculum snapshot unavailable.</p>}</section>
          <section className="report-panel"><h3>Answer breakdown</h3>{m.scoredAttempts ? <><div className="report-score-track" role="img" aria-label={m.correctAttempts + ' correct and ' + (m.scoredAttempts-m.correctAttempts) + ' other scored answers'}><span style={{ width: ratio(m.correctAttempts,m.scoredAttempts)+'%' }}/></div><div className="report-score-labels"><strong>{m.correctAttempts} correct</strong><strong>{m.scoredAttempts-m.correctAttempts} other scored answers</strong></div><p className="report-muted">Based on saved answers, not a pronunciation or mastery score.</p></> : <p className="report-empty">No scored responses in this period. Voice and classroom records do not imply a score.</p>}</section>
        </div>
        {!studentId && !!report.cohorts?.length && <section className="report-panel"><h3>Class & division engagement</h3><div className="report-table-wrap"><table><thead><tr><th>Class</th><th>Enrollment</th><th>Activity</th><th>Active lesson time</th><th>Level records completed*</th><th>In progress*</th></tr></thead><tbody>{report.cohorts.map(c => <tr key={c.grade+':'+c.division}><td>{gradeName(c.grade)}{c.division ? ' · '+c.division : ''}</td><td>{c.enrolled}</td><td><button type="button" className="report-cohort-link a4-noprint" onClick={() => { setGrade(String(c.grade)); setDivision(c.division || '') }}>{c.active}/{c.enrolled} · {ratio(c.active,c.enrolled)}%</button><span className="report-print-label">{c.active}/{c.enrolled} · {ratio(c.active,c.enrolled)}%</span><div className="report-progress-track"><span style={{width: ratio(c.active,c.enrolled)+'%'}}/></div></td><td>{c.lessonTime?.seconds == null ? '—' : formatLearningDuration(c.lessonTime.seconds)}{c.lessonTime?.tracked ? <small> · {c.lessonTime.tracked} learners</small> : null}</td><td>{c.grade === 0 ? '—' : c.completed}</td><td>{c.grade === 0 ? '—' : c.inProgress}</td></tr>)}</tbody></table></div><small>* All-time standard curriculum level records. Activity follows the selected dates. Select a class to drill down.</small></section>}
        <EvidenceSection title="What was practised" rows={report.whatPractised} group={!studentId} empty="No topic-linked answers for these dates. Try the 90-day history or review classroom activity above." />
        {report.guidedCoverage && <section className="report-panel"><h3>Guided speaking practice · cumulative</h3>{report.guidedCoverage.units.length ? <ul className="report-topic-list">{report.guidedCoverage.units.map((unit,i)=><li key={unit.title+i}><div className="report-topic-label"><strong>{unit.title}</strong><b>{unit.acknowledged}/{unit.planned}</b></div><div className="report-progress-track"><span style={{ width: ratio(unit.acknowledged,unit.planned)+'%' }}/></div><small>{unit.skills.map(s=>s.label+' '+s.acknowledged+'/'+s.planned).join(' · ')}</small></li>)}</ul> : <p className="report-empty">No consent-authorized guided records available.</p>}<p className="report-muted">Acknowledged steps, not mastery scores.{report.guidedCoverage.truncated ? ' Authorized cohort sample only.' : ''}</p></section>}
        <div className="report-grid"><EvidenceSection title="Strengths" rows={report.strengths} group={!studentId} empty="Repeated scored practice is needed to establish strengths."/><EvidenceSection title="Focus areas" rows={report.needsPractice} group={!studentId} empty="No repeated low-scoring activities identified. This does not indicate mastery."/></div>
        <section className="report-panel"><h3>Milestones during the period</h3>{report.completedLevels.length ? <ul className="a4-evidence-list">{report.completedLevels.map((row,i)=><li key={row.title+i}><strong>{row.title}</strong><span>{row.count} verified completions</span></li>)}</ul> : <p className="report-empty">No new verified level completion in these dates.</p>}</section>
        <section className="report-panel report-next"><h3>{studentId ? 'Next steps at home' : 'Next teaching steps'}</h3><ul>{report.recommendations.map((item,i)=><li key={i}>{item}</li>)}</ul>{report.aiAdvice.length > 0 && <><h4>AI practice plan · matched to saved evidence</h4><p className="report-muted">Suggested exercises, not new assessments. Student records stay within Talkora.</p><ul>{report.aiAdvice.map((item,i)=><li key={i}>{item}</li>)}</ul></>}</section>
        <footer className="a4-notes"><strong>Report data and privacy</strong><p>{report.notes}</p><p>Confidential educational report · Share only with authorized staff or the learner’s parent/guardian.</p></footer>
      </article>}
  </div>
}
