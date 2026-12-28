'use client'

import { useEffect, useState } from 'react'
import { Activity, AlertTriangle, BookOpenCheck, CalendarClock, ClipboardList, Download, RefreshCw, Target, Users } from 'lucide-react'
import {
  ApplicationState,
  BarChart,
  MetricCard,
  PageHeader,
  ProgressIndicator,
  SectionCard,
  TrendChart,
} from '@/components/educator-ui'
import { SchoolShell } from '@/components/school/school-shell'
import {
  schoolLearningPlanMonitoringService as monitoringService,
  type LearningPlanDetail,
  type LearningPlanMonitoringRow,
  type LearningPlanSummaryMetrics,
  type MonitoringAnalytics,
  type MonitoringIntervention,
  type MonitoringOptions,
} from '@/services/school-learning-plan-monitoring-service'
import styles from './monitoring.module.css'

type View = 'plans' | 'interventions'
type ExportKind = 'plans' | 'interventions' | 'overdue_reviews' | 'goal_progress'

const planStatuses = ['draft', 'active', 'under_review', 'completed', 'cancelled', 'archived']
const goalStatuses = ['not_started', 'in_progress', 'achieved', 'needs_review', 'cancelled']
const interventionStatuses = ['open', 'monitoring', 'completed', 'cancelled']

function label(value: string) {
  return value.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function displayGrade(grade: number) {
  return grade === 0 ? 'KG' : `Grade ${grade}`
}

function displayDate(value?: string | null) {
  return value ? new Date(value).toLocaleDateString() : 'Not recorded'
}

function evidenceLabel(evidence: LearningPlanMonitoringRow['latestProgressEvidence']) {
  if (!evidence) return 'No progress review recorded'
  const score = evidence.value === null ? 'No numeric value' : `${evidence.value}`
  return `${score} · ${evidence.observations} observation(s) · ${evidence.source}`
}

export default function LearningPlanMonitoringPage() {
  const [view, setView] = useState<View>('plans')
  const [options, setOptions] = useState<MonitoringOptions | null>(null)
  const [summary, setSummary] = useState<LearningPlanSummaryMetrics | null>(null)
  const [analytics, setAnalytics] = useState<MonitoringAnalytics | null>(null)
  const [plans, setPlans] = useState<LearningPlanMonitoringRow[]>([])
  const [interventions, setInterventions] = useState<MonitoringIntervention[]>([])
  const [planPagination, setPlanPagination] = useState({ page: 1, limit: 15, total: 0, pages: 0 })
  const [interventionPagination, setInterventionPagination] = useState({ page: 1, limit: 15, total: 0, pages: 0 })
  const [search, setSearch] = useState('')
  const [grade, setGrade] = useState('')
  const [className, setClassName] = useState('')
  const [teacherId, setTeacherId] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [planStatus, setPlanStatus] = useState('')
  const [goalStatus, setGoalStatus] = useState('')
  const [reviewStatus, setReviewStatus] = useState('')
  const [interventionStatus, setInterventionStatus] = useState('')
  const [interventionReviewStatus, setInterventionReviewStatus] = useState('')
  const [loading, setLoading] = useState(true)
  const [optionsLoading, setOptionsLoading] = useState(true)
  const [detail, setDetail] = useState<LearningPlanDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [error, setError] = useState('')
  const [exporting, setExporting] = useState<ExportKind | null>(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let active = true
    monitoringService.options()
      .then((result) => { if (active) setOptions(result) })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Monitoring filters could not be loaded.') })
      .finally(() => { if (active) setOptionsLoading(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    const common = {
      search: search || undefined,
      grade: grade ? Number(grade) : undefined,
      className: className || undefined,
      teacherId: teacherId || undefined,
      from: from || undefined,
      to: to || undefined,
    }
    Promise.all([
      monitoringService.summary(common),
      monitoringService.analytics(common),
      monitoringService.plans({
        ...common,
        status: planStatus || undefined,
        goalStatus: goalStatus || undefined,
        reviewStatus: reviewStatus || undefined,
        page: planPagination.page,
        limit: planPagination.limit,
      }),
      monitoringService.interventions({
        ...common,
        status: interventionStatus || undefined,
        reviewStatus: interventionReviewStatus || undefined,
        page: interventionPagination.page,
        limit: interventionPagination.limit,
      }),
    ]).then(([counts, charts, planRows, interventionRows]) => {
      if (!active) return
      setSummary(counts)
      setAnalytics(charts)
      setPlans(planRows.rows)
      setPlanPagination(planRows.pagination)
      setInterventions(interventionRows.rows)
      setInterventionPagination(interventionRows.pagination)
    }).catch((reason) => {
      if (active) setError(reason instanceof Error ? reason.message : 'School learning-plan monitoring could not be loaded.')
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [
    className, from, grade, goalStatus, interventionPagination.limit, interventionPagination.page,
    interventionReviewStatus, interventionStatus, planPagination.limit, planPagination.page,
    planStatus, reload, reviewStatus, search, teacherId, to,
  ])

  function resetPage() {
    setPlanPagination((current) => ({ ...current, page: 1 }))
    setInterventionPagination((current) => ({ ...current, page: 1 }))
  }

  function clearFilters() {
    setSearch('')
    setGrade('')
    setClassName('')
    setTeacherId('')
    setFrom('')
    setTo('')
    setPlanStatus('')
    setGoalStatus('')
    setReviewStatus('')
    setInterventionStatus('')
    setInterventionReviewStatus('')
    resetPage()
  }

  async function openDetail(id: string) {
    setDetailLoading(true)
    setError('')
    try {
      setDetail(await monitoringService.detail(id))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Learning plan details could not be loaded.')
    } finally {
      setDetailLoading(false)
    }
  }

  async function exportReport(kind: ExportKind) {
    setExporting(kind)
    const common = {
      kind,
      search: search || undefined,
      grade: grade ? Number(grade) : undefined,
      className: className || undefined,
      teacherId: teacherId || undefined,
      from: from || undefined,
      to: to || undefined,
      ...(kind === 'interventions'
        ? { status: interventionStatus || undefined, reviewStatus: interventionReviewStatus || undefined }
        : { status: planStatus || undefined, goalStatus: goalStatus || undefined, reviewStatus: reviewStatus || undefined }),
    }
    const filenames: Record<ExportKind, string> = {
      plans: 'learning-plan-summaries.csv',
      interventions: 'intervention-summaries.csv',
      overdue_reviews: 'overdue-learning-plan-reviews.csv',
      goal_progress: 'learning-plan-goal-progress.csv',
    }
    try {
      await monitoringService.exportCsv(common, filenames[kind])
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The requested report could not be exported.')
    } finally {
      setExporting(null)
    }
  }

  const planChart = analytics?.planStatuses.map((item) => ({ label: label(item.status), value: item.count })) || []
  const goalChart = analytics?.goalStatuses.map((item) => ({ label: label(item.status), value: item.count })) || []
  const interventionChart = analytics?.interventionStatuses.map((item) => ({ label: label(item.status), value: item.count })) || []

  return (
    <SchoolShell
      title="Student Intervention & Learning Plan Monitoring"
      subtitle="School-scoped operational oversight of teacher-owned learning plans and interventions."
      workspaceClassName="learning-plan-monitoring-workspace"
    >
      <main className={styles.root}>
        <PageHeader
          title="Learning plan monitoring"
          description="Review current school records, evidence, and separate review and target deadlines."
          icon={ClipboardList}
          actions={(
            <div className={styles.actions}>
              <button className={styles.secondary} type="button" onClick={() => void exportReport('plans')} disabled={exporting !== null}>
                <Download size={16} /> {exporting === 'plans' ? 'Exporting…' : 'Plan summaries'}
              </button>
              <button className={styles.secondary} type="button" onClick={() => void exportReport('interventions')} disabled={exporting !== null}>
                <Download size={16} /> {exporting === 'interventions' ? 'Exporting…' : 'Interventions'}
              </button>
              <button className={styles.secondary} type="button" onClick={() => void exportReport('overdue_reviews')} disabled={exporting !== null}>
                <Download size={16} /> {exporting === 'overdue_reviews' ? 'Exporting…' : 'Overdue reviews'}
              </button>
              <button className={styles.secondary} type="button" onClick={() => void exportReport('goal_progress')} disabled={exporting !== null}>
                <Download size={16} /> {exporting === 'goal_progress' ? 'Exporting…' : 'Goal progress'}
              </button>
              <button className={styles.secondary} type="button" onClick={() => setReload((value) => value + 1)} aria-label="Refresh monitoring data">
                <RefreshCw size={16} /> Refresh
              </button>
            </div>
          )}
        />

        {error ? <ApplicationState kind="error" title="Monitoring request failed" description={error} /> : null}

        <SectionCard title="School scope and filters" description="Target date range applies to plans; follow-up date range applies to interventions.">
          <div className={styles.filters}>
            <label>
              Student, plan, or teacher
              <input aria-label="Search student, plan, or teacher" maxLength={200} value={search} placeholder="Search this school…" onChange={(event) => { setSearch(event.target.value); resetPage() }} />
            </label>
            <label>
              Grade
              <select aria-label="Filter grade" value={grade} onChange={(event) => { setGrade(event.target.value); resetPage() }}>
                <option value="">All grades</option>
                {options?.grades.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            </label>
            <label>
              Section
              <select aria-label="Filter section" value={className} onChange={(event) => { setClassName(event.target.value); resetPage() }}>
                <option value="">All sections</option>
                {options?.classrooms.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </label>
            <label>
              Responsible teacher
              <select aria-label="Filter teacher" value={teacherId} onChange={(event) => { setTeacherId(event.target.value); resetPage() }}>
                <option value="">All teachers</option>
                {options?.teachers.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            <label>
              Target / follow-up from
              <input aria-label="Target or follow-up date from" type="date" value={from} onChange={(event) => { setFrom(event.target.value); resetPage() }} />
            </label>
            <label>
              Target / follow-up to
              <input aria-label="Target or follow-up date to" type="date" value={to} onChange={(event) => { setTo(event.target.value); resetPage() }} />
            </label>
            <button type="button" className={styles.secondary} onClick={clearFilters} disabled={optionsLoading}>Clear filters</button>
          </div>
        </SectionCard>

        <section className={styles.metrics} aria-label="School learning plan metrics">
          <MetricCard label="Students with active plans" value={summary?.studentsWithActivePlans ?? null} loading={loading} icon={Users} supportingText="Distinct students; active or under review" />
          <MetricCard label="Active plans" value={summary?.activePlans ?? null} loading={loading} icon={BookOpenCheck} variant="success" supportingText="Plan records in active status" />
          <MetricCard label="Draft plans" value={summary?.draftPlans ?? null} loading={loading} icon={ClipboardList} />
          <MetricCard label="Completed plans" value={summary?.completedPlans ?? null} loading={loading} icon={Target} />
          <MetricCard label="Plans requiring review" value={summary?.plansRequiringReview ?? null} loading={loading} icon={CalendarClock} variant="warning" supportingText="Under review or review date reached" />
          <MetricCard label="Overdue reviews" value={summary?.overdueReviews ?? null} loading={loading} icon={AlertTriangle} variant="danger" supportingText="Review date has passed" />
          <MetricCard label="Overdue learning targets" value={summary?.overdueTargets ?? null} loading={loading} icon={Target} variant="danger" supportingText="Target date has passed; separate from review" />
          <MetricCard label="Active interventions" value={summary?.activeInterventions ?? null} loading={loading} icon={Activity} variant="warning" supportingText="Open or monitoring records" />
          <MetricCard label="Completed interventions" value={summary?.completedInterventions ?? null} loading={loading} icon={BookOpenCheck} />
          <MetricCard label="Students with insufficient evidence" value={summary?.studentsWithInsufficientEvidence ?? null} loading={loading} icon={Users} variant="warning" supportingText="Distinct students; evidence thresholds shown below" />
        </section>

        <section className={styles.charts} aria-label="Monitoring analytics">
          <SectionCard title="Plan status" description="School-scoped plan counts">
            {loading ? <p role="status">Loading plan status…</p> : <BarChart title="Learning plan status counts" data={planChart} />}
          </SectionCard>
          <SectionCard title="Goal completion" description="Teacher-recorded goal states, not inferred mastery">
            {loading ? <p role="status">Loading goal status…</p> : <BarChart title="Learning goal status counts" data={goalChart} />}
          </SectionCard>
          <SectionCard title="Intervention status" description="Existing AcademicIntervention records">
            {loading ? <p role="status">Loading intervention status…</p> : <BarChart title="Academic intervention status counts" data={interventionChart} />}
          </SectionCard>
          <SectionCard title="Review activity" description="Recorded teacher plan reviews by month">
            {loading ? <p role="status">Loading review activity…</p> : (
              <TrendChart
                title="Plan reviews by month"
                data={analytics?.reviewActivity.map((item) => ({ label: item.month, value: item.reviews })) || []}
                summary="Counts come from persisted plan review history; no reviews are inferred."
              />
            )}
          </SectionCard>
        </section>

        <SectionCard title="Metric definitions" description="Counts come from existing school records and do not estimate student improvement.">
          <ul className={styles.definitions}>
            {Object.entries(summary?.definitions || {}).map(([key, value]) => <li key={key}><strong>{label(key)}:</strong> {value}</li>)}
          </ul>
        </SectionCard>

        <div className={styles.tabs} role="tablist" aria-label="Learning plan monitoring views">
          <button type="button" role="tab" aria-selected={view === 'plans'} className={view === 'plans' ? styles.activeTab : ''} onClick={() => setView('plans')}>Learning plans</button>
          <button type="button" role="tab" aria-selected={view === 'interventions'} className={view === 'interventions' ? styles.activeTab : ''} onClick={() => setView('interventions')}>Interventions</button>
        </div>

        {view === 'plans' ? (
          <SectionCard title="Learning plan register" description="Teacher-owned records; this administrator view is read-only.">
            <div className={styles.filters}>
              <label>
                Plan status
                <select aria-label="Filter plan status" value={planStatus} onChange={(event) => { setPlanStatus(event.target.value); resetPage() }}>
                  <option value="">All plan statuses</option>
                  {planStatuses.map((item) => <option key={item} value={item}>{label(item)}</option>)}
                </select>
              </label>
              <label>
                Goal status
                <select aria-label="Filter goal status" value={goalStatus} onChange={(event) => { setGoalStatus(event.target.value); resetPage() }}>
                  <option value="">All goal statuses</option>
                  {goalStatuses.map((item) => <option key={item} value={item}>{label(item)}</option>)}
                </select>
              </label>
              <label>
                Review status
                <select aria-label="Filter review status" value={reviewStatus} onChange={(event) => { setReviewStatus(event.target.value); resetPage() }}>
                  <option value="">All review states</option>
                  <option value="overdue">Overdue review</option>
                  <option value="upcoming">Review due within 30 days</option>
                  <option value="under_review">Under review</option>
                  <option value="on_track">Review more than 30 days away</option>
                  <option value="not_required">No active review required</option>
                </select>
              </label>
            </div>
            {loading ? <p className={styles.state} role="status">Loading school learning plans…</p> : plans.length === 0 ? (
              <ApplicationState kind="empty" title="No learning plans found" description="No school-scoped plans match the selected filters." />
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead><tr><th>Student</th><th>Grade / section</th><th>Responsible teacher</th><th>Plan</th><th>Status</th><th>Goal completion</th><th>Target date</th><th>Review date</th><th>Latest progress evidence</th><th>Details</th></tr></thead>
                  <tbody>
                    {plans.map((row) => (
                      <tr key={row.id}>
                        <td data-label="Student">{row.student.name}</td>
                        <td data-label="Grade / section">{displayGrade(row.student.grade)} · {row.student.className || 'No section'}</td>
                        <td data-label="Responsible teacher">{row.teacher?.name || 'Unavailable'}</td>
                        <td data-label="Plan">{row.title}</td>
                        <td data-label="Status">{label(row.status)}</td>
                        <td data-label="Goal completion">{row.goalProgressPercent === null ? 'No reviewed progress' : `${row.goalProgressPercent}% (${row.achievedGoals}/${row.goalCount} achieved)`}</td>
                        <td data-label="Target date">{displayDate(row.targetAt)}</td>
                        <td data-label="Review date">{displayDate(row.reviewAt)}</td>
                        <td data-label="Latest progress evidence">{evidenceLabel(row.latestProgressEvidence)}{row.latestProgressEvidence ? <small>{displayDate(row.latestProgressEvidence.recordedAt)}</small> : null}</td>
                        <td data-label="Details"><button className={styles.secondary} type="button" onClick={() => void openDetail(row.id)}>Inspect</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {planPagination.pages > 1 ? (
              <div className={styles.pagination}>
                <button className={styles.secondary} type="button" disabled={planPagination.page <= 1} onClick={() => setPlanPagination((current) => ({ ...current, page: current.page - 1 }))}>Previous</button>
                <span>Page {planPagination.page} of {planPagination.pages} · {planPagination.total} plans</span>
                <button className={styles.secondary} type="button" disabled={planPagination.page >= planPagination.pages} onClick={() => setPlanPagination((current) => ({ ...current, page: current.page + 1 }))}>Next</button>
              </div>
            ) : null}
          </SectionCard>
        ) : (
          <SectionCard title="Intervention register" description="School-owned intervention records; no administrator learning-plan edits are available.">
            <div className={styles.filters}>
              <label>
                Intervention status
                <select aria-label="Filter intervention status" value={interventionStatus} onChange={(event) => { setInterventionStatus(event.target.value); resetPage() }}>
                  <option value="">All intervention statuses</option>
                  {interventionStatuses.map((item) => <option key={item} value={item}>{label(item)}</option>)}
                </select>
              </label>
              <label>
                Follow-up status
                <select aria-label="Filter intervention follow-up status" value={interventionReviewStatus} onChange={(event) => { setInterventionReviewStatus(event.target.value); resetPage() }}>
                  <option value="">All follow-up dates</option>
                  <option value="overdue">Overdue</option>
                  <option value="upcoming">Due within 30 days</option>
                  <option value="not_due">More than 30 days away</option>
                </select>
              </label>
            </div>
            {loading ? <p className={styles.state} role="status">Loading school interventions…</p> : interventions.length === 0 ? (
              <ApplicationState kind="empty" title="No interventions found" description="No school-scoped intervention records match the selected filters." />
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead><tr><th>Student / scope</th><th>Grade / section</th><th>Responsible teacher</th><th>Intervention objective</th><th>Status</th><th>Follow-up date</th><th>Recorded outcome / notes</th><th>Evidence</th></tr></thead>
                  <tbody>
                    {interventions.map((item) => (
                      <tr key={item.id}>
                        <td data-label="Student / scope">{item.student?.name || 'Class intervention'}</td>
                        <td data-label="Grade / section">{item.grade === null ? '—' : `${displayGrade(item.grade)} · ${item.className || 'All sections'}`}</td>
                        <td data-label="Responsible teacher">{item.teacher?.name || 'Not assigned'}</td>
                        <td data-label="Intervention objective"><strong>{item.concern}</strong><small>{item.objectives}</small></td>
                        <td data-label="Status">{label(item.status)}</td>
                        <td data-label="Follow-up date">{displayDate(item.followUpAt)}</td>
                        <td data-label="Recorded outcome / notes">{item.recordedOutcomeOrNotes || 'No outcome notes recorded'}</td>
                        <td data-label="Evidence">{item.evidenceNote}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {interventionPagination.pages > 1 ? (
              <div className={styles.pagination}>
                <button className={styles.secondary} type="button" disabled={interventionPagination.page <= 1} onClick={() => setInterventionPagination((current) => ({ ...current, page: current.page - 1 }))}>Previous</button>
                <span>Page {interventionPagination.page} of {interventionPagination.pages} · {interventionPagination.total} interventions</span>
                <button className={styles.secondary} type="button" disabled={interventionPagination.page >= interventionPagination.pages} onClick={() => setInterventionPagination((current) => ({ ...current, page: current.page + 1 }))}>Next</button>
              </div>
            ) : null}
          </SectionCard>
        )}

        {detailLoading ? <p className={styles.state} role="status">Loading authorized plan details…</p> : null}
        {detail ? (
          <SectionCard
            title={detail.title}
            description={`${detail.student.name} · ${displayGrade(detail.student.grade)} · ${detail.student.className || 'No section'} · Responsible teacher: ${detail.teacher.name}`}
            actions={<button type="button" className={styles.secondary} onClick={() => setDetail(null)}>Close details</button>}
          >
            <div className={styles.details}>
              <div className={styles.detailCard}>
                <h3>Plan overview</h3>
                <p><strong>Objective:</strong> {detail.learningObjective}</p>
                <p><strong>Teacher recommendations:</strong> {detail.teacherRecommendations || 'No recommendations recorded.'}</p>
                {detail.description ? <p><strong>Description:</strong> {detail.description}</p> : null}
                <p><strong>Status:</strong> {label(detail.status)}</p>
                <p><strong>Target deadline:</strong> {displayDate(detail.targetAt)}</p>
                <p><strong>Review deadline:</strong> {displayDate(detail.reviewAt)}</p>
              </div>
              {detail.linkedIntervention ? (
                <div className={styles.detailCard}>
                  <h3>Linked intervention</h3>
                  <p><strong>Concern:</strong> {detail.linkedIntervention.concern}</p>
                  <p><strong>Objective / recommended practice:</strong> {detail.linkedIntervention.recommendedPractice}</p>
                  <p><strong>Status:</strong> {label(detail.linkedIntervention.status)}</p>
                  <p><strong>Follow-up requirement:</strong> {displayDate(detail.linkedIntervention.followUpAt)}</p>
                  <p><strong>Recorded outcome / notes:</strong> {detail.linkedIntervention.recordedOutcomeOrNotes || 'No outcome notes recorded.'}</p>
                  <p><strong>Evidence:</strong> {detail.linkedIntervention.evidenceNote}</p>
                </div>
              ) : (
                <div className={styles.detailCard}><h3>Linked intervention</h3><p>No intervention is linked to this plan.</p></div>
              )}
            </div>

            <h3 className={styles.subheading}>Learning objectives, goals, and progress evidence</h3>
            {detail.goals.map((goal) => (
              <article className={styles.goalCard} key={goal.goalId}>
                <div className={styles.goalHeader}><div><strong>{goal.description}</strong><small>{label(goal.skill)} · {label(goal.metric)} · {label(goal.status)}</small></div><span>{goal.progressPercent === null ? 'No progress review' : `${goal.progressPercent}% progress`}</span></div>
                <p><strong>Success criteria:</strong> {goal.successCriteria}</p>
                <p><strong>Baseline:</strong> {goal.baseline.value ?? 'No numeric value'} · {goal.baseline.observations} observation(s) · {goal.baseline.source}</p>
                <p><strong>Latest evidence:</strong> {goal.currentEvidence.value ?? 'No numeric value'} · {goal.currentEvidence.observations} observation(s) · {goal.currentEvidence.source} · {displayDate(goal.currentEvidence.recordedAt)}</p>
                {goal.progressPercent !== null ? <ProgressIndicator label="Recorded goal progress" value={goal.progressPercent} supportingText="Calculated from the latest teacher-recorded goal review." /> : null}
                <div className={styles.relatedRecords}>
                  <div><strong>Linked assignments</strong>{goal.linkedAssignments.length ? goal.linkedAssignments.map((assignment) => <p key={assignment.id}>{assignment.title} · {label(assignment.status)} · due {displayDate(assignment.dueAt)}</p>) : <p>No assignments linked.</p>}</div>
                  <div><strong>Linked activities</strong>{goal.linkedActivities.length ? goal.linkedActivities.map((activity) => <p key={activity.id}>{activity.title} · {label(activity.type)}</p>) : <p>No activities linked.</p>}</div>
                </div>
                {goal.reviewHistory.length ? (
                  <details className={styles.history}>
                    <summary>Goal review history ({goal.reviewHistory.length})</summary>
                    {goal.reviewHistory.map((review, index) => <p key={`${review.reviewedAt}-${index}`}>{displayDate(review.reviewedAt)} · {review.reviewerName} · {label(String(review.status))} · {String(review.observations)} observation(s){typeof review.notes === 'string' && review.notes ? ` · ${review.notes}` : ''}</p>)}
                  </details>
                ) : <p>No goal review history recorded.</p>}
              </article>
            ))}

            <h3 className={styles.subheading}>Plan review history</h3>
            {detail.reviewHistory.length ? (
              <div className={styles.historyList}>
                {detail.reviewHistory.map((review, index) => <article key={`${review.reviewedAt}-${index}`}><strong>{displayDate(review.reviewedAt)} · {review.reviewerName}</strong><p>{String(review.notes)}</p><small>{label(String(review.previousStatus))} → {label(String(review.status))}{review.nextReviewAt ? ` · Next review ${displayDate(String(review.nextReviewAt))}` : ''}</small></article>)}
              </div>
            ) : <p>No plan review history recorded.</p>}

            <div className={styles.detailCard}>
              <h3>Assessment evidence and links</h3>
              <p>{detail.assessmentLinkNote}</p>
              {detail.assessmentEvidence.length ? detail.assessmentEvidence.map((item, index) => (
                <p key={`${item.goal}-${index}`}>{item.goal}: {item.evidence?.value ?? 'Insufficient numeric evidence'} · {item.evidence?.observations ?? 0} observation(s) · {item.evidence?.source || 'No evidence'}</p>
              )) : <p>No assessment-based goal evidence is recorded.</p>}
            </div>
          </SectionCard>
        ) : null}
      </main>
    </SchoolShell>
  )
}
