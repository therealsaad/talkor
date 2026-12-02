'use client'

import { useEffect, useState } from 'react'
import { ClipboardCheck, RefreshCw, CalendarClock, BookOpenCheck, AlertTriangle } from 'lucide-react'
import { SchoolShell } from '@/components/school/school-shell'
import { PageHeader, MetricCard, SectionCard, DataTable, StatusIndicator, PaginationControls, FilterBar, ApplicationState, BarChart, DonutChart } from '@/components/educator-ui'
import { evaluationService, type EvaluationAssignment, type EvaluationAssessment } from '@/services/evaluation-service'
import './assessment-monitoring.css'

type Tab = 'overview' | 'assignments' | 'assessments' | 'submissions' | 'results'

export default function AssessmentMonitoringPage() {
  const [tab, setTab] = useState<Tab>('overview')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [overview, setOverview] = useState<Awaited<ReturnType<typeof evaluationService.overview>> | null>(null)
  const [assignments, setAssignments] = useState<EvaluationAssignment[]>([])
  const [assessments, setAssessments] = useState<EvaluationAssessment[]>([])
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [search, setSearch] = useState('')
  const [grade, setGrade] = useState('')
  const [className, setClassName] = useState('')
  const [status, setStatus] = useState('')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    Promise.all([
      evaluationService.overview(),
      evaluationService.assignments({ page, limit: 25, search: search || undefined, grade: grade ? Number(grade) : undefined, className: className || undefined, status: status || undefined }),
      evaluationService.assessments({ page: 1, limit: 25 }),
    ]).then(([summary, assignmentRows, assessmentRows]) => {
      if (!active) return
      setOverview(summary)
      setAssignments(assignmentRows.rows)
      setPages(assignmentRows.pagination.pages)
      setAssessments(assessmentRows.rows)
    }).catch((reason) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Evaluation monitoring data could not be loaded.')
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [page, search, grade, className, status, reload])

  const clearFilters = () => { setSearch(''); setGrade(''); setClassName(''); setStatus(''); setPage(1) }

  return (
    <SchoolShell title="Assessment Monitoring" subtitle="Monitor assignments and assessments using persisted school records." workspaceClassName="assessment-monitoring-workspace">
      <main className="assessment-monitoring">
        <PageHeader
          title="Assignments & Assessment Monitoring"
          description="Evaluation supervision for your school"
          icon={ClipboardCheck}
          actions={<button type="button" className="assessment-action" onClick={() => setReload((value) => value + 1)}><RefreshCw size={16} /> Refresh</button>}
        />
        {error ? <ApplicationState kind="error" title="Records could not be loaded" description={error} action={<button type="button" className="assessment-action" onClick={() => setReload((value) => value + 1)}>Try again</button>} /> : null}

        <div className="assessment-tabs" role="tablist" aria-label="Evaluation views">
          {([
            ['overview', 'Overview'],
            ['assignments', 'Assignments'],
            ['assessments', 'Assessments'],
            ['submissions', 'Submission Monitoring'],
            ['results', 'Results & Reports'],
          ] as [Tab, string][]).map(([id, label]) => (
            <button type="button" role="tab" aria-selected={tab === id} key={id} onClick={() => setTab(id)}>{label}</button>
          ))}
        </div>

        {tab === 'overview' ? (
          <>
            <section className="assessment-metrics" aria-label="Evaluation overview">
              <MetricCard label="Total assignments" value={overview?.totalAssignments ?? null} loading={loading} unavailable={!loading && overview == null} icon={BookOpenCheck} />
              <MetricCard label="Active assignments" value={overview?.activeAssignments ?? null} loading={loading} unavailable={!loading && overview == null} icon={BookOpenCheck} variant="success" />
              <MetricCard label="Pending submissions" value={overview?.pendingSubmissions ?? null} loading={loading} unavailable={!loading && overview == null} icon={ClipboardCheck} variant="warning" />
              <MetricCard label="Overdue submissions" value={overview?.overdueSubmissions ?? null} loading={loading} unavailable={!loading && overview == null} icon={AlertTriangle} variant="danger" />
              <MetricCard label="Upcoming assessments" value={overview?.upcomingAssessments ?? null} loading={loading} unavailable={!loading && overview == null} icon={CalendarClock} />
              <MetricCard label="Completed assessments" value={overview?.completedAssessments ?? null} loading={loading} unavailable={!loading && overview == null} icon={ClipboardCheck} variant="success" />
              <MetricCard label="Average assessment performance" value={overview?.averageAssessmentPerformance == null ? null : `${overview.averageAssessmentPerformance}%`} loading={loading} unavailable={overview != null && overview.averageAssessmentPerformance == null} supportingText="Mean of recorded graded scores only" />
            </section>
            <section className="assessment-grid">
              <SectionCard title="Assignment submission distribution" description="Persisted assignment status counts">
                <BarChart
                  title="Assignment status distribution"
                  data={[
                    { label: 'Active', value: overview?.activeAssignments || 0 },
                    { label: 'Pending', value: overview?.pendingSubmissions || 0 },
                    { label: 'Overdue', value: overview?.overdueSubmissions || 0 },
                  ]}
                  summary="Counts come from persisted assignment and recipient records."
                />
              </SectionCard>
              <SectionCard title="Assessment completion" description="Recorded assessment status">
                <DonutChart
                  value={overview && overview.completedAssessments + overview.upcomingAssessments > 0
                    ? (overview.completedAssessments / (overview.completedAssessments + overview.upcomingAssessments)) * 100
                    : null}
                  label="Completed"
                  summary="Completed ÷ completed + upcoming assessments"
                  unavailable={overview == null}
                />
              </SectionCard>
            </section>
          </>
        ) : null}

        {tab === 'assignments' ? (
          <SectionCard title="Assignments" description="Search and review persisted assignment records">
            <FilterBar
              search={search}
              onSearchChange={(value) => { setSearch(value); setPage(1) }}
              grade={grade}
              onGradeChange={(value) => { setGrade(value); setPage(1) }}
              grades={Array.from({ length: 11 }, (_, gradeValue) => ({ value: String(gradeValue), label: gradeValue === 0 ? 'KG' : `Grade ${gradeValue}` }))}
              className={className}
              onClassChange={(value) => { setClassName(value); setPage(1) }}
              onClear={clearFilters}
            />
            <DataTable
              caption="Assignment records"
              loading={loading}
              error={error || undefined}
              rows={assignments}
              getRowId={(row) => row.id}
              emptyMessage="No assignment records match these filters."
              columns={[
                { id: 'title', header: 'Assignment', accessor: (row) => row.title },
                { id: 'grade', header: 'Grade', accessor: (row) => row.grade === 0 ? 'KG' : `Grade ${row.grade}`, sortable: true },
                { id: 'class', header: 'Classroom', accessor: (row) => row.className || 'Not specified' },
                { id: 'teacher', header: 'Responsible teacher', accessor: (row) => row.teacherName || 'Not recorded' },
                { id: 'due', header: 'Due date', accessor: (row) => new Date(row.dueAt).toLocaleDateString() },
                { id: 'counts', header: 'Submitted / Pending / Overdue', accessor: (row) => `${row.submittedCount} / ${row.pendingCount} / ${row.overdueCount}` },
                { id: 'status', header: 'Status', accessor: (row) => <StatusIndicator status={row.status} /> },
              ]}
            />
            <PaginationControls currentPage={page} totalPages={pages} onPageChange={setPage} />
          </SectionCard>
        ) : null}

        {(tab === 'assessments' || tab === 'results') ? (
          <SectionCard title={tab === 'assessments' ? 'Assessments' : 'Results & Reports'} description="Authorized assessment records and available recorded results">
            <DataTable
              caption="Assessment records"
              loading={loading}
              error={error || undefined}
              rows={assessments}
              getRowId={(row) => row.id}
              emptyMessage="No assessment records have been created or no records match the filters."
              columns={[
                { id: 'title', header: 'Assessment', accessor: (row) => row.title },
                { id: 'grade', header: 'Grade', accessor: (row) => row.grade === 0 ? 'KG' : `Grade ${row.grade}` },
                { id: 'class', header: 'Classroom', accessor: (row) => row.className || 'Not specified' },
                { id: 'teacher', header: 'Responsible teacher', accessor: (row) => row.teacherName || 'Not recorded' },
                { id: 'scheduled', header: 'Scheduled', accessor: (row) => new Date(row.scheduledAt).toLocaleString() },
                { id: 'duration', header: 'Duration', accessor: (row) => `${row.durationMinutes} min` },
                { id: 'marks', header: 'Maximum marks', accessor: (row) => row.maximumMarks },
                { id: 'results', header: 'Available results', accessor: (row) => `${row.availableResults} graded / ${row.eligibleCount} eligible` },
                { id: 'status', header: 'Status', accessor: (row) => <StatusIndicator status={row.status} /> },
              ]}
            />
          </SectionCard>
        ) : null}

        {tab === 'submissions' ? (
          <SectionCard title="Submission Monitoring" description="Submission counts are calculated only from persisted assignment recipients">
            {assignments.length ? (
              <DataTable
                rows={assignments}
                getRowId={(row) => row.id}
                columns={[
                  { id: 'title', header: 'Assignment', accessor: (row) => row.title },
                  { id: 'eligible', header: 'Eligible', accessor: (row) => row.eligibleCount },
                  { id: 'submitted', header: 'Submitted / Reviewed', accessor: (row) => row.submittedCount },
                  { id: 'pending', header: 'Pending', accessor: (row) => row.pendingCount },
                  { id: 'overdue', header: 'Overdue', accessor: (row) => row.overdueCount },
                  { id: 'rate', header: 'Submission rate', accessor: (row) => row.eligibleCount ? `${Math.round(row.submittedCount / row.eligibleCount * 100)}%` : 'Unavailable' },
                ]}
              />
            ) : <ApplicationState kind="insufficient" title="No recipient evidence" description="Assignment recipient and submission records are required before submission monitoring can be calculated." />}
          </SectionCard>
        ) : null}
      </main>
    </SchoolShell>
  )
}
