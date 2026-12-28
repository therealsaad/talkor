'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { Plus, RefreshCw, CalendarClock, ClipboardCheck, AlertTriangle, CheckCircle2 } from 'lucide-react'
import { SchoolShell } from '@/components/school/school-shell'
import { TeacherAnnouncementPanel } from '@/components/school/teacher-announcement-panel'
import { ApplicationState, MetricCard, PageHeader, SectionCard } from '@/components/educator-ui'
import { teacherEvaluationService, type AssignmentSummary } from '@/services/teacher-evaluation-service'
import styles from './assignments.module.css'

type Tab = 'all' | 'draft' | 'scheduled' | 'published' | 'closed' | 'archived'

function dateTimeLocal(value: string) {
  const date = new Date(value)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

export default function AssignmentsPage() {
  const [tab, setTab] = useState<Tab>('all')
  const [rows, setRows] = useState<AssignmentSummary[]>([])
  const [overview, setOverview] = useState<Record<string, unknown> | null>(null)
  const [options, setOptions] = useState<{ students: any[]; grades: any[]; classrooms: any[] } | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [grade, setGrade] = useState('')
  const [className, setClassName] = useState('')
  const [sort, setSort] = useState<'newest'|'due_soon'|'title'>('newest')
  const [page, setPage] = useState(1)
  const [pagination, setPagination] = useState<{ page: number; pages: number; total: number } | null>(null)
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [publishAt, setPublishAt] = useState('')
  const [detail, setDetail] = useState<any>(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    Promise.all([
      teacherEvaluationService.assignmentOverview(),
      teacherEvaluationService.assignmentOptions(),
      teacherEvaluationService.assignments({ status: tab === 'all' ? undefined : tab, search: search || undefined, grade: grade ? Number(grade) : undefined, className: className || undefined, sort, page, limit: 25 }),
    ]).then(([summary, choices, list]) => {
      if (!active) return
      setOverview(summary); setOptions(choices); setRows(list.rows); setPagination(list.pagination)
    }).catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Assignments could not be loaded.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [tab, search, grade, className, sort, page, reload])

  async function openDetail(id: string) {
    try { setDetail(await teacherEvaluationService.assignmentDetail(id)); setError('') } catch (reason) { setError(reason instanceof Error ? reason.message : 'Assignment could not be loaded.') }
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const allStudents = form.getAll('studentIds').map(String)
    const dueAt = String(form.get('dueAt'))
    if (!allStudents.length) { setError('Select at least one eligible student.'); return }
    try {
      await teacherEvaluationService.createAssignment({
        title: form.get('title'), description: form.get('description'), instructions: form.get('instructions'),
        submissionInstructions: form.get('submissionInstructions'), assignmentType: form.get('assignmentType'),
        grade: Number(form.get('grade')), className: String(form.get('className') || '') || undefined,
        eligibleStudentIds: allStudents, dueAt: new Date(dueAt).toISOString(),
        maxMarks: form.get('maxMarks') ? Number(form.get('maxMarks')) : undefined,
        activityIds: [], resourceIds: [],
      })
      setCreating(false); setReload((value) => value + 1); setError('')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Assignment could not be created.') }
  }

  async function transition(id: string, action: string, body: Record<string, unknown> = {}) {
    try { await teacherEvaluationService.transitionAssignment(id, action, body); setDetail(null); setReload((value) => value + 1); setError('') } catch (reason) { setError(reason instanceof Error ? reason.message : 'Action could not be completed.') }
  }

  async function review(studentId: string, action: 'review' | 'revision', score?: number, feedback?: string) {
    if (!detail?.id) return
    try {
      await teacherEvaluationService.reviewAssignment(detail.id, studentId, { action, score, feedback })
      await openDetail(detail.id); setError('')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Review could not be saved.') }
  }

  async function saveDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!detail?.id) return
    const form = new FormData(event.currentTarget)
    const rawMaxMarks = String(form.get('maxMarks') || '')
    try {
      await teacherEvaluationService.updateAssignment(detail.id, {
        title: form.get('title'), description: form.get('description'), instructions: form.get('instructions'),
        submissionInstructions: form.get('submissionInstructions'), grade: Number(form.get('grade')),
        className: String(form.get('className') || ''), dueAt: new Date(String(form.get('dueAt'))).toISOString(),
        maxMarks: rawMaxMarks ? Number(rawMaxMarks) : undefined,
        eligibleStudentIds: form.getAll('studentIds').map(String),
      })
      setEditing(false); await openDetail(detail.id); setReload((value) => value + 1)
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Draft could not be saved.') }
  }

  return (
    <SchoolShell title="Assignments & Homework" subtitle="Create, publish and review teacher-managed practice work." workspaceClassName="assignment-workspace">
      <main className={styles.root}>
        <PageHeader title="Assignment workspace" description="Persisted assignments for your authorized classrooms" icon={ClipboardCheck}
          actions={<div className={styles.actions}><button className={styles.secondary} type="button" disabled={exporting} onClick={async()=>{setExporting(true);try{await teacherEvaluationService.exportAssignments({status:tab==='all'?undefined:tab,search:search||undefined,grade:grade?Number(grade):undefined,className:className||undefined})}catch(reason){setError(reason instanceof Error?reason.message:'Export failed.')}finally{setExporting(false)}}}>{exporting?'Exporting…':'Export CSV'}</button><button className={styles.primary} type="button" onClick={() => setCreating(true)}><Plus size={16}/> Create assignment</button></div>} />
        {error ? <ApplicationState kind="error" title="Unable to complete the request" description={error} /> : null}
        <section className={styles.metrics} aria-label="Assignment overview">
          <MetricCard label="Total" value={overview?.totalAssignments as number ?? null} loading={loading} icon={ClipboardCheck} />
          <MetricCard label="Active" value={overview?.activeAssignments as number ?? null} loading={loading} icon={CalendarClock} variant="success" />
          <MetricCard label="Pending" value={overview?.pendingSubmissions as number ?? null} loading={loading} icon={CalendarClock} variant="warning" />
          <MetricCard label="Overdue" value={overview?.overdueSubmissions as number ?? null} loading={loading} icon={AlertTriangle} variant="danger" />
          <MetricCard label="Awaiting review" value={overview?.awaitingReview as number ?? null} loading={loading} icon={CheckCircle2} />
          <MetricCard label="Completed" value={overview?.completedAssignments as number ?? null} loading={loading} icon={CheckCircle2} variant="success" />
        </section>
        <SectionCard title="Assignments" description="Authorized assignments and recipient evidence">
          <div className={styles.toolbar}>
            <input aria-label="Search assignments" value={search} onChange={(event) => {setSearch(event.target.value);setPage(1)}} placeholder="Search assignments…" />
            <select aria-label="Filter grade" value={grade} onChange={(event) => {setGrade(event.target.value);setPage(1)}}><option value="">All grades</option>{options?.grades.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select>
            <select aria-label="Filter classroom" value={className} onChange={(event) => {setClassName(event.target.value);setPage(1)}}><option value="">All classrooms</option>{options?.classrooms.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select>
            <select aria-label="Sort assignments" value={sort} onChange={(event)=>{setSort(event.target.value as typeof sort);setPage(1)}}><option value="newest">Newest first</option><option value="due_soon">Due soon</option><option value="title">Title</option></select>
            <button className={styles.secondary} type="button" onClick={() => setReload((value) => value + 1)}><RefreshCw size={16}/> Refresh</button>
          </div>
          <div className={styles.tabs} role="tablist">
            {([['all','All'],['draft','Draft'],['scheduled','Scheduled'],['published','Active'],['closed','Completed'],['archived','Archived']] as [Tab,string][]).map(([id,label]) =>
              <button type="button" key={id} className={tab === id ? styles.active : ''} onClick={() => {setTab(id);setPage(1)}}>{label}</button>)}
          </div>
          {loading ? <div className={styles.empty}>Loading assignments…</div> : rows.length === 0 ? <div className={styles.empty}>No assignments match this view.</div> : (
            <div className={styles.tableWrap}><table className={styles.table}>
              <thead><tr><th>Assignment</th><th>Grade / class</th><th>Due</th><th>Recipients</th><th>Submitted</th><th>Pending</th><th>Status</th><th>Action</th></tr></thead>
              <tbody>{rows.map((row) => <tr key={row.id}>
                <td><b>{row.title}</b></td><td>{row.grade === 0 ? 'KG' : `Grade ${row.grade}`} · {row.className || 'All'}</td>
                <td>{new Date(row.dueAt).toLocaleString()}</td><td>{row.eligibleCount}</td><td>{row.submittedCount}</td><td>{row.pendingCount}</td><td>{row.status}</td>
                <td><button className={styles.secondary} type="button" onClick={() => void openDetail(row.id)}>Open</button></td>
              </tr>)}</tbody>
            </table></div>
          )}
          {pagination && pagination.pages > 1 ? <div className={styles.actions}><button className={styles.secondary} type="button" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</button><span>Page {page} of {pagination.pages} · {pagination.total} assignments</span><button className={styles.secondary} type="button" disabled={page >= pagination.pages} onClick={() => setPage((value) => Math.min(pagination.pages, value + 1))}>Next</button></div> : null}
        </SectionCard>

        {creating ? <SectionCard title="Create assignment" description="Recipients are limited to your authorized classrooms">
          <form className={styles.form} onSubmit={create}>
            <label>Title<input name="title" required minLength={3} maxLength={160}/></label>
            <label>Assignment type<select name="assignmentType" defaultValue="written_response"><option value="curriculum_practice">Curriculum practice</option><option value="reading">Reading</option><option value="vocabulary">Vocabulary</option><option value="written_response">Written response</option><option value="worksheet">Worksheet reference</option></select></label>
            <label className={styles.wide}>Description<textarea name="description" maxLength={5000}/></label>
            <label className={styles.wide}>Instructions<textarea name="instructions" required maxLength={10000}/></label>
            <label className={styles.wide}>Submission instructions<textarea name="submissionInstructions" maxLength={5000}/></label>
            <label>Grade<select name="grade" required>{options?.grades.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
            <label>Classroom<select name="className"><option value="">Not specified</option>{options?.classrooms.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
            <label>Due date<input name="dueAt" type="datetime-local" required/></label>
            <label>Maximum marks<input name="maxMarks" type="number" min={0} max={1000}/></label>
            <label className={styles.wide}>Eligible students<select name="studentIds" multiple required size={Math.min(8, options?.students.length || 3)}>{options?.students.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
            <div className={`${styles.actions} ${styles.wide}`}><button className={styles.primary} type="submit">Save draft</button><button className={styles.secondary} type="button" onClick={() => setCreating(false)}>Cancel</button></div>
          </form>
        </SectionCard> : null}

        {detail ? <SectionCard title={detail.title} description="Assignment details and recipient submissions">
          <div className={styles.detail}>
            <div className={styles.card}><b>Instructions</b><p>{detail.instructions}</p>{detail.submissionInstructions ? <><b>Submission</b><p>{detail.submissionInstructions}</p></> : null}
              <div className={styles.actions}>
                {detail.status === 'draft' ? <button className={styles.secondary} type="button" onClick={() => setEditing((value) => !value)}>{editing?'Cancel editing':'Edit draft'}</button> : null}
                {detail.status === 'draft' ? <button className={styles.primary} type="button" onClick={() => void transition(detail.id, 'publish')}>Publish</button> : null}
                {detail.status === 'scheduled' ? <><button className={styles.primary} type="button" onClick={() => void transition(detail.id, 'publish')}>Publish now</button><button className={styles.secondary} type="button" onClick={() => void transition(detail.id, 'cancel')}>Cancel schedule</button></> : null}
                {detail.status === 'draft' ? <><input aria-label="Schedule publication" type="datetime-local" value={publishAt} onChange={(event)=>setPublishAt(event.target.value)}/><button className={styles.secondary} type="button" disabled={!publishAt} onClick={() => void transition(detail.id, 'schedule', {publishAt:new Date(publishAt).toISOString()})}>Schedule</button></> : null}
                {detail.status === 'published' ? <button className={styles.secondary} type="button" onClick={() => void transition(detail.id, 'close')}>Close</button> : null}
                {detail.status !== 'archived' ? <button className={styles.secondary} type="button" onClick={() => void transition(detail.id, 'archive')}>Archive</button> : null}
                {detail.status === 'draft' ? <button className={styles.danger} type="button" onClick={async () => { await teacherEvaluationService.deleteAssignment(detail.id); setDetail(null); setReload((value) => value + 1) }}>Delete draft</button> : null}
              </div>
            </div>
            {editing && detail.status === 'draft' ? <form className={styles.form} onSubmit={saveDraft}>
              <label>Title<input name="title" defaultValue={detail.title} required minLength={3} maxLength={160}/></label>
              <label>Grade<select name="grade" defaultValue={String(detail.grade)}>{options?.grades.map((item)=><option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
              <label className={styles.wide}>Description<textarea name="description" defaultValue={detail.description||''} maxLength={5000}/></label>
              <label className={styles.wide}>Instructions<textarea name="instructions" defaultValue={detail.instructions} required maxLength={10000}/></label>
              <label className={styles.wide}>Submission instructions<textarea name="submissionInstructions" defaultValue={detail.submissionInstructions||''} maxLength={5000}/></label>
              <label>Classroom<select name="className" defaultValue={detail.className||''}><option value="">Not specified</option>{options?.classrooms.map((item)=><option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
              <label>Due date<input name="dueAt" type="datetime-local" defaultValue={dateTimeLocal(detail.dueAt)} required/></label>
              <label>Maximum marks<input name="maxMarks" type="number" min={0} max={1000} defaultValue={detail.maxMarks??''}/></label>
              <label className={styles.wide}>Eligible students<select name="studentIds" multiple required size={Math.min(8, options?.students.length || 3)} defaultValue={detail.eligibleStudentIds?.map(String)}>{options?.students.map((item)=><option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
              <div className={styles.wide}><button className={styles.primary} type="submit">Save draft</button></div>
            </form> : null}
            <div className={styles.card}><b>Recipients & submissions</b><div className={styles.recipients}>
              {detail.recipients?.map((recipient: any) => {
                const submission = recipient.submission
                return <div className={styles.recipient} key={recipient.studentId}><div><b>{recipient.name}</b><br/><small>{submission.status}{submission.submittedAt ? ` · ${new Date(submission.submittedAt).toLocaleString()}` : ''}</small></div>
                  {submission.responseText ? <blockquote>{submission.responseText}</blockquote> : null}
                  {submission.score !== undefined ? <small>Mark: {submission.score}{detail.maxMarks ? ` / ${detail.maxMarks}` : ''}</small> : null}
                  {submission.feedback ? <p>Feedback: {submission.feedback}</p> : null}
                  {submission.history?.length > 1 ? <details><summary>Submission history</summary>{submission.history.map((item: any, index: number) => <p key={`${item.submittedAt}-${index}`}>{new Date(item.submittedAt).toLocaleString()}: {item.responseText}</p>)}</details> : null}
                  {submission.reviewHistory?.length ? <details><summary>Review history ({submission.reviewHistory.length})</summary>{submission.reviewHistory.map((item: any, index: number) => <p key={`${item.reviewedAt}-${index}`}>{new Date(item.reviewedAt).toLocaleString()} · {item.action}{item.score !== undefined ? ` · ${item.score} marks` : ''}{item.feedback ? ` · ${item.feedback}` : ''}</p>)}</details> : null}
                  {submission.status === 'submitted' ? <form className={styles.actions} onSubmit={(event) => {
                    event.preventDefault()
                    const form = new FormData(event.currentTarget)
                    const scoreValue = String(form.get('score') || '')
                    void review(recipient.studentId, 'review', scoreValue ? Number(scoreValue) : undefined, String(form.get('feedback') || '') || undefined)
                  }}>
                    {detail.maxMarks !== undefined ? <label>Mark (0–{detail.maxMarks})<input name="score" type="number" min={0} max={detail.maxMarks} step="any" required /></label> : null}
                    <label>Feedback<textarea name="feedback" maxLength={5000} /></label>
                    <button className={styles.primary} type="submit">Save review</button>
                    <button className={styles.secondary} type="button" onClick={() => {
                      const feedback = window.prompt('Feedback for the requested revision') || ''
                      void review(recipient.studentId, 'revision', undefined, feedback || undefined)
                    }}>Request revision</button>
                  </form> : null}
                  {submission.revisionRequested ? <small>Revision requested; waiting for a new submission.</small> : null}
                </div>
              })}
            </div></div>
          </div>
          <button className={styles.secondary} type="button" onClick={() => setDetail(null)}>Close details</button>
        </SectionCard> : null}
        <TeacherAnnouncementPanel />
      </main>
    </SchoolShell>
  )
}
