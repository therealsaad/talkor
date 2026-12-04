'use client'

import { useEffect, useState } from 'react'
import { ClipboardCheck, RefreshCw, CalendarClock, BookOpenCheck, AlertTriangle } from 'lucide-react'
import { SchoolShell } from '@/components/school/school-shell'
import { PageHeader, MetricCard, SectionCard, DataTable, StatusIndicator, PaginationControls, FilterBar, ApplicationState, BarChart, ConfirmDialog } from '@/components/educator-ui'
import { evaluationService, type EvaluationAssignment, type EvaluationAssessment, type EvaluationAssignmentDetail, type EvaluationAssessmentDetail } from '@/services/evaluation-service'
import './assessment-monitoring.css'

type Tab = 'overview' | 'assignments' | 'assessments' | 'submissions' | 'results'

export default function AssessmentMonitoringPage() {
  const [tab, setTab] = useState<Tab>('overview')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [overview, setOverview] = useState<Awaited<ReturnType<typeof evaluationService.overview>> | null>(null)
  const [options, setOptions] = useState<Awaited<ReturnType<typeof evaluationService.options>> | null>(null)
  const [assignments, setAssignments] = useState<EvaluationAssignment[]>([])
  const [assessments, setAssessments] = useState<EvaluationAssessment[]>([])
  const [page, setPage] = useState(1)
  const [assignmentPages, setAssignmentPages] = useState(1)
  const [assessmentPages, setAssessmentPages] = useState(1)
  const [search, setSearch] = useState('')
  const [grade, setGrade] = useState('')
  const [className, setClassName] = useState('')
  const [teacherId, setTeacherId] = useState('')
  const [subject, setSubject] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [status, setStatus] = useState('')
  const [reload, setReload] = useState(0)
  const [detail, setDetail] = useState<
    { kind: 'assignment'; value: EvaluationAssignmentDetail } |
    { kind: 'assessment'; value: EvaluationAssessmentDetail } |
    null
  >(null)
  const [exporting, setExporting] = useState(false)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    const params = {
      page,
      limit: 25,
      search: search || undefined,
      grade: grade ? Number(grade) : undefined,
      className: className || undefined,
      teacherId: teacherId || undefined,
      subject: subject || undefined,
      from: from || undefined,
      to: to || undefined,
      status: status || undefined,
    }
    const assignmentStatuses = ['draft', 'scheduled', 'published', 'closed', 'archived']
    const assessmentStatuses = ['draft', 'scheduled', 'published', 'completed', 'archived']
    Promise.all([
      evaluationService.overview({ ...params, status: undefined }),
      evaluationService.options(),
      evaluationService.assignments({ ...params, status: assignmentStatuses.includes(status) ? status : undefined }),
      evaluationService.assessments({ ...params, status: assessmentStatuses.includes(status) ? status : undefined }),
    ]).then(([summary, choices, assignmentRows, assessmentRows]) => {
      if (!active) return
      setOverview(summary)
      setOptions(choices)
      setAssignments(assignmentRows.rows)
      setAssignmentPages(assignmentRows.pagination.pages)
      setAssessments(assessmentRows.rows)
      setAssessmentPages(assessmentRows.pagination.pages)
    }).catch((reason) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Evaluation monitoring data could not be loaded.')
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [page, search, grade, className, teacherId, subject, from, to, status, reload])

  const clearFilters = () => {
    setSearch(''); setGrade(''); setClassName(''); setTeacherId(''); setSubject('')
    setFrom(''); setTo(''); setStatus(''); setPage(1)
  }

  async function openDetail(kind: 'assignment' | 'assessment', id: string) {
    try {
      if (kind === 'assignment') {
        setDetail({ kind, value: await evaluationService.assignmentDetail(id) })
      } else {
        setDetail({ kind, value: await evaluationService.assessmentDetail(id) })
      }
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Record details could not be loaded.')
    }
  }

  async function exportRecords(kind: 'assignments' | 'assessments') {
    setExporting(true)
    try {
      await evaluationService.exportCsv(kind, {
        search: search || undefined,
        grade: grade ? Number(grade) : undefined,
        className: className || undefined,
        teacherId: teacherId || undefined,
        subject: subject || undefined,
        from: from || undefined,
        to: to || undefined,
        status: (kind === 'assignments'
          ? ['draft', 'scheduled', 'published', 'closed', 'archived']
          : ['draft', 'scheduled', 'published', 'completed', 'archived']).includes(status) ? status : undefined,
      })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The CSV export could not be completed.')
    } finally {
      setExporting(false)
    }
  }

  return (
    <SchoolShell title="Assessment Monitoring" subtitle="Monitor assignments and assessments using persisted school records." workspaceClassName="assessment-monitoring-workspace">
      <main className="assessment-monitoring">
        <PageHeader
          title="Assignments & Assessment Monitoring"
          description="Evaluation supervision for your school"
          icon={ClipboardCheck}
          actions={<div className="assessment-header-actions">
            <button type="button" className="assessment-action" disabled={exporting} onClick={() => void exportRecords('assignments')}>Export assignments</button>
            <button type="button" className="assessment-action" disabled={exporting} onClick={() => void exportRecords('assessments')}>Export assessments</button>
            <button type="button" className="assessment-action" onClick={() => setReload((value) => value + 1)}><RefreshCw size={16} /> Refresh</button>
          </div>}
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
            <button type="button" role="tab" aria-selected={tab === id} key={id} onClick={() => { setTab(id); setStatus(''); setPage(1) }}>{label}</button>
          ))}
        </div>

        {tab === 'overview' ? (
          <>
            <section className="assessment-metrics" aria-label="Evaluation overview">
              <MetricCard label="Total assignments" value={overview?.totalAssignments ?? null} loading={loading} unavailable={!loading && overview == null} icon={BookOpenCheck} />
              <MetricCard label="Active assignments" value={overview?.activeAssignments ?? null} loading={loading} unavailable={!loading && overview == null} icon={BookOpenCheck} variant="success" />
              <MetricCard label="Completed assignments" value={overview?.completedAssignments ?? null} loading={loading} unavailable={!loading && overview == null} icon={ClipboardCheck} />
              <MetricCard label="Pending submissions" value={overview?.pendingSubmissions ?? null} loading={loading} unavailable={!loading && overview == null} icon={ClipboardCheck} variant="warning" />
              <MetricCard label="Overdue submissions" value={overview?.overdueSubmissions ?? null} loading={loading} unavailable={!loading && overview == null} icon={AlertTriangle} variant="danger" />
              <MetricCard label="Assignment participation" value={overview?.assignmentParticipationRate == null ? null : `${overview.assignmentParticipationRate}%`} loading={loading} unavailable={overview != null && overview.assignmentParticipationRate == null} supportingText="Submitted or reviewed / eligible" />
              <MetricCard label="Total assessments" value={overview?.totalAssessments ?? null} loading={loading} unavailable={!loading && overview == null} icon={CalendarClock} />
              <MetricCard label="Upcoming assessments" value={overview?.upcomingAssessments ?? null} loading={loading} unavailable={!loading && overview == null} icon={CalendarClock} />
              <MetricCard label="Completed assessments" value={overview?.completedAssessments ?? null} loading={loading} unavailable={!loading && overview == null} icon={ClipboardCheck} variant="success" />
              <MetricCard label="Pending grading" value={overview?.pendingGrading ?? null} loading={loading} unavailable={!loading && overview == null} icon={ClipboardCheck} variant="warning" />
              <MetricCard label="Assessment participation" value={overview?.assessmentParticipationRate == null ? null : `${overview.assessmentParticipationRate}%`} loading={loading} unavailable={overview != null && overview.assessmentParticipationRate == null} supportingText="Attempted / eligible; excused excluded" />
              <MetricCard label="Average assessment performance" value={overview?.averageAssessmentPerformance == null ? null : `${overview.averageAssessmentPerformance}%`} loading={loading} unavailable={overview != null && overview.averageAssessmentPerformance == null} supportingText="Mean of recorded graded scores only" />
            </section>
            <section className="assessment-grid">
              <SectionCard title="Assignment submission distribution" description="Persisted assignment status counts">
                <BarChart
                  title="Assignment status distribution"
                  data={(overview?.assignmentStatuses || []).map((item) => ({ label: item.status, value: item.count }))}
                  summary="Assignment counts are grouped by their stored lifecycle status."
                />
              </SectionCard>
              <SectionCard title="Assessment completion" description="Recorded assessment status">
                <BarChart
                  title="Assessment status distribution"
                  data={(overview?.assessmentStatuses || []).map((item) => ({ label: item.status, value: item.count }))}
                  summary={`Completed assessments, scheduled assessments and pending grading are counted from stored records. ${overview?.gradedAssessmentCount || 0} valid graded results contribute to the average.`}
                />
              </SectionCard>
            </section>
            <SectionCard title="Teacher-wise monitoring" description="Counts are limited to the applied school and date filters; no student marks are changed here.">
              <DataTable
                caption="Teacher assignment and assessment summary"
                loading={loading}
                error={error || undefined}
                rows={overview?.teacherSummaries || []}
                getRowId={(row) => row.teacherId}
                emptyMessage="No teacher-owned academic records match these filters."
                columns={[
                  { id: 'teacher', header: 'Teacher', accessor: (row) => row.teacherName },
                  { id: 'assignments', header: 'Assignments', accessor: (row) => row.assignments },
                  { id: 'submissions', header: 'Submissions / eligible', accessor: (row) => `${row.submissions} / ${row.eligible}` },
                  { id: 'assessments', header: 'Assessments', accessor: (row) => row.assessments },
                  { id: 'grading', header: 'Pending grading', accessor: (row) => row.pendingGrading },
                ]}
              />
            </SectionCard>
          </>
        ) : null}

        {tab === 'assignments' ? (
          <SectionCard title="Assignments" description="Search and review persisted assignment records">
            <FilterBar
              search={search}
              onSearchChange={(value) => { setSearch(value); setPage(1) }}
              grade={grade}
              onGradeChange={(value) => { setGrade(value); setPage(1) }}
              grades={options?.grades || Array.from({ length: 11 }, (_, gradeValue) => ({ value: String(gradeValue), label: gradeValue === 0 ? 'KG' : `Grade ${gradeValue}` }))}
              className={className}
              onClassChange={(value) => { setClassName(value); setPage(1) }}
              onClear={clearFilters}
            />
            <div className="assessment-advanced-filters">
              <label>Teacher<select value={teacherId} onChange={(event) => { setTeacherId(event.target.value); setPage(1) }}><option value="">All teachers</option>{options?.teachers.map((teacher) => <option value={teacher.value} key={teacher.value}>{teacher.label}</option>)}</select></label>
              <label>Subject / topic<input value={subject} onChange={(event) => { setSubject(event.target.value); setPage(1) }} maxLength={100} /></label>
              <label>Status<select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}><option value="">All statuses</option>{['draft', 'scheduled', 'published', 'closed', 'archived'].map((value) => <option value={value} key={value}>{value}</option>)}</select></label>
              <label>Assigned / scheduled from<input type="date" value={from} onChange={(event) => { setFrom(event.target.value); setPage(1) }} /></label>
              <label>Assigned / scheduled to<input type="date" value={to} onChange={(event) => { setTo(event.target.value); setPage(1) }} /></label>
            </div>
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
              actions={[{ label: 'Details', onClick: (row) => void openDetail('assignment', row.id) }]}
            />
            <PaginationControls currentPage={page} totalPages={assignmentPages} onPageChange={setPage} />
          </SectionCard>
        ) : null}

        {(tab === 'assessments' || tab === 'results') ? (
          <SectionCard title={tab === 'assessments' ? 'Assessments' : 'Results & Reports'} description="Authorized assessment records and available recorded results">
            <FilterBar
              search={search}
              onSearchChange={(value) => { setSearch(value); setPage(1) }}
              grade={grade}
              onGradeChange={(value) => { setGrade(value); setPage(1) }}
              grades={options?.grades || Array.from({ length: 11 }, (_, gradeValue) => ({ value: String(gradeValue), label: gradeValue === 0 ? 'KG' : `Grade ${gradeValue}` }))}
              className={className}
              onClassChange={(value) => { setClassName(value); setPage(1) }}
              onClear={clearFilters}
            />
            <div className="assessment-advanced-filters">
              <label>Teacher<select value={teacherId} onChange={(event) => { setTeacherId(event.target.value); setPage(1) }}><option value="">All teachers</option>{options?.teachers.map((teacher) => <option value={teacher.value} key={teacher.value}>{teacher.label}</option>)}</select></label>
              <label>Subject / topic<input value={subject} onChange={(event) => { setSubject(event.target.value); setPage(1) }} maxLength={100} /></label>
              <label>Status<select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}><option value="">All statuses</option>{['draft', 'scheduled', 'published', 'completed', 'archived'].map((value) => <option value={value} key={value}>{value}</option>)}</select></label>
              <label>Scheduled from<input type="date" value={from} onChange={(event) => { setFrom(event.target.value); setPage(1) }} /></label>
              <label>Scheduled to<input type="date" value={to} onChange={(event) => { setTo(event.target.value); setPage(1) }} /></label>
            </div>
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
                { id: 'results', header: 'Attempted / eligible', accessor: (row) => `${row.participatingCount} / ${row.eligibleCount}` },
                { id: 'graded', header: 'Graded / pending', accessor: (row) => `${row.availableResults} / ${row.pendingGrading}` },
                { id: 'average', header: 'Average normalized', accessor: (row) => row.averagePercentage == null ? 'Insufficient evidence' : `${row.averagePercentage}%` },
                { id: 'status', header: 'Status', accessor: (row) => <StatusIndicator status={row.status} /> },
              ]}
              actions={[{ label: 'Details', onClick: (row) => void openDetail('assessment', row.id) }]}
            />
            <PaginationControls currentPage={page} totalPages={assessmentPages} onPageChange={setPage} />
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

        {detail ? (
          <ConfirmDialog
            open
            onClose={() => setDetail(null)}
            title={detail.kind === 'assignment' ? detail.value.title : detail.value.title}
            description={detail.kind === 'assignment'
              ? `Assignment summary · ${detail.value.teacherName || 'Unassigned'} · ${detail.value.className || `Grade ${detail.value.grade}`}`
              : `Assessment results · ${detail.value.topic} · ${detail.value.teacherName || 'Unassigned'}`}
            confirmLabel="Close details"
            cancelLabel="Close"
            loading={false}
            onConfirm={() => setDetail(null)}
          >
            {detail.kind === 'assignment' ? (
              <div className="evaluation-detail">
                <p>{detail.value.instructions}</p>
                <div className="evaluation-detail-summary">
                  <span>Eligible <b>{detail.value.summary.eligible}</b></span>
                  <span>Submitted <b>{detail.value.summary.submitted}</b></span>
                  <span>Pending <b>{detail.value.summary.pending}</b></span>
                  <span>Overdue <b>{detail.value.summary.overdue}</b></span>
                  <span>Excused <b>{detail.value.summary.excused}</b></span>
                </div>
                <div className="evaluation-detail-table" role="region" aria-label="Assignment recipient summaries" tabIndex={0}>
                  <table><thead><tr><th>Student</th><th>Status</th><th>Submitted</th><th>Reviewed</th><th>Score</th></tr></thead>
                    <tbody>{detail.value.submissions.map((item) => <tr key={item.student.id}>
                      <td>{item.student.name} · {item.student.rollNumber}</td>
                      <td>{item.status.replaceAll('_', ' ')}</td>
                      <td>{item.submittedAt ? new Date(item.submittedAt).toLocaleString() : '—'}</td>
                      <td>{item.reviewedAt ? new Date(item.reviewedAt).toLocaleString() : '—'}</td>
                      <td>{item.score == null ? 'Not graded' : item.score}</td>
                    </tr>)}</tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="evaluation-detail">
                <p>{detail.value.instructions || detail.value.description || 'No additional instructions recorded.'}</p>
                <div className="evaluation-detail-summary">
                  <span>Eligible <b>{detail.value.summary.eligible}</b></span>
                  <span>Attempted <b>{detail.value.summary.attempted}</b></span>
                  <span>Graded <b>{detail.value.summary.graded}</b></span>
                  <span>Pending grading <b>{detail.value.summary.pendingGrading}</b></span>
                  <span>Average <b>{detail.value.summary.averagePercentage == null ? 'Insufficient evidence' : `${detail.value.summary.averagePercentage}%`}</b></span>
                </div>
                <BarChart title="Normalized score distribution" data={detail.value.scoreBands.map((item) => ({ label: item.band, value: item.count }))} summary={`Each graded score is divided by ${detail.value.maximumMarks} maximum marks before distribution.`} />
                <div className="evaluation-detail-table" role="region" aria-label="Assessment result summaries" tabIndex={0}>
                  <table><thead><tr><th>Student</th><th>Status</th><th>Score</th><th>Normalized</th><th>Graded</th></tr></thead>
                    <tbody>{detail.value.results.map((item) => <tr key={item.student.id}>
                      <td>{item.student.name} · {item.student.rollNumber}</td>
                      <td>{item.status.replaceAll('_', ' ')}</td>
                      <td>{item.score == null ? 'Not graded' : `${item.score} / ${detail.value.maximumMarks}`}</td>
                      <td>{item.percentage == null ? 'Insufficient evidence' : `${item.percentage}%`}</td>
                      <td>{item.gradedAt ? new Date(item.gradedAt).toLocaleString() : '—'}</td>
                    </tr>)}</tbody>
                  </table>
                </div>
              </div>
            )}
          </ConfirmDialog>
        ) : null}
      </main>
    </SchoolShell>
  )
}
