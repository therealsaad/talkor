'use client'

import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CalendarCheck, Download, RotateCcw, Save, ShieldCheck } from 'lucide-react'
import { SchoolShell } from '@/components/school/school-shell'
import { classroomSelectionKey } from '@/lib/classroom-selection'
import {
  classroomAttendanceService,
  type AttendanceAnalytics,
  type AttendanceClassroom,
  type AttendanceRoster,
  type AttendanceSession,
  type AttendanceStatus,
  type AttendanceSummary,
} from '@/services/classroom-attendance-service'
import styles from './attendance.module.css'

type Tab = 'record' | 'history' | 'analytics'

const STATUS_OPTIONS: Array<{ value: AttendanceStatus; label: string }> = [
  { value: 'unmarked', label: 'Unmarked' },
  { value: 'present', label: 'Present' },
  { value: 'absent', label: 'Absent' },
  { value: 'late', label: 'Late' },
  { value: 'excused', label: 'Excused' },
]

function todayValue() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

function emptySummary(): AttendanceSummary {
  return { eligible: 0, present: 0, absent: 0, late: 0, excused: 0, unmarked: 0, attendanceRate: null }
}

export default function ClassroomAttendancePage() {
  const [tab, setTab] = useState<Tab>('record')
  const [classrooms, setClassrooms] = useState<AttendanceClassroom[]>([])
  const [selectedClassroomKey, setSelectedClassroomKey] = useState('')
  const [classId, setClassId] = useState('')
  const [division, setDivision] = useState<'A' | 'B' | 'C' | 'D' | ''>('')
  const [sectionName, setSectionName] = useState('')
  const [attendanceDate, setAttendanceDate] = useState(todayValue)
  const [teachingSessionId, setTeachingSessionId] = useState('')
  const [teachingPlanId, setTeachingPlanId] = useState('')
  const [roster, setRoster] = useState<AttendanceRoster | null>(null)
  const [session, setSession] = useState<AttendanceSession | null>(null)
  const [draftStatuses, setDraftStatuses] = useState<Record<string, AttendanceStatus>>({})
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({})
  const [dirty, setDirty] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [history, setHistory] = useState<AttendanceSession[]>([])
  const [historyStatus, setHistoryStatus] = useState<'' | 'draft' | 'finalized'>('')
  const [historyFrom, setHistoryFrom] = useState('')
  const [historyTo, setHistoryTo] = useState('')
  const [studentSearch, setStudentSearch] = useState('')
  const [analytics, setAnalytics] = useState<AttendanceAnalytics | null>(null)
  const [analyticsFrom, setAnalyticsFrom] = useState('')
  const [analyticsTo, setAnalyticsTo] = useState('')

  useEffect(() => {
    let active = true
    void classroomAttendanceService.getClassrooms()
      .then((items) => {
        if (!active) return
        setClassrooms(items)
        if (items[0]) {
          setSelectedClassroomKey(classroomSelectionKey(items[0]))
          setClassId(items[0].classId)
          setDivision(items[0].division || '')
          setSectionName(items[0].sectionName || '')
        }
      })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Assigned classrooms could not be loaded.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!classId) return
    let active = true
    setError('')
    void classroomAttendanceService.getRoster(classId, sectionName || undefined, division || undefined)
      .then((result) => { if (active) setRoster(result) })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'The classroom roster could not be loaded.') })
    return () => { active = false }
  }, [classId, division, sectionName])

  useEffect(() => {
    if (!dirty) return
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [dirty])

  async function loadDraft() {
    if (!classId) return
    if (dirty && !window.confirm('Discard unsaved attendance changes and reload this session?')) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const result = await classroomAttendanceService.createDraft({
        classId,
        ...(division ? { division } : {}),
        ...(sectionName ? { sectionName } : {}),
        attendanceDate,
        ...(teachingSessionId ? { teachingSessionId } : {}),
        ...(teachingPlanId ? { teachingPlanId } : {}),
      })
      setSession(result)
      setDraftStatuses(Object.fromEntries(result.records.map((record) => [record.studentId, record.status])))
      setDraftNotes(Object.fromEntries(result.records.map((record) => [record.studentId, record.note || ''])))
      setDirty(false)
      setNotice(result.status === 'draft' ? 'Attendance draft loaded. No all-students-present assumption was made.' : 'Finalized attendance loaded. Authorized corrections remain available.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Attendance could not be loaded.')
    } finally {
      setSaving(false)
    }
  }

  function setStudentStatus(studentId: string, status: AttendanceStatus) {
    setDraftStatuses((current) => ({ ...current, [studentId]: status }))
    setDirty(true)
  }

  function setStudentNote(studentId: string, note: string) {
    setDraftNotes((current) => ({ ...current, [studentId]: note }))
    setDirty(true)
  }

  function markAllPresent() {
    if (!session) return
    if (!window.confirm('Mark every eligible student in the roster present?')) return
    setDraftStatuses(Object.fromEntries(session.records.map((record) => [record.studentId, 'present'])))
    setDirty(true)
  }

  async function saveDraft() {
    if (!session) return
    setSaving(true)
    setError('')
    try {
      const records = session.records.map((record) => ({
        studentId: record.studentId,
        status: draftStatuses[record.studentId] || 'unmarked',
        note: draftNotes[record.studentId] || undefined,
      }))
      const updated = await classroomAttendanceService.updateRecords(session.id, session.revision, records)
      setSession(updated)
      setDraftStatuses(Object.fromEntries(updated.records.map((record) => [record.studentId, record.status])))
      setDraftNotes(Object.fromEntries(updated.records.map((record) => [record.studentId, record.note || ''])))
      setDirty(false)
      setNotice('Attendance draft saved.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The attendance draft could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  async function finalizeSavedAttendance() {
    if (!session || saving) return
    if (!window.confirm('Finalize this attendance? It will be included in analytics.')) return
    setSaving(true)
    setError('')
    try {
      const finalized = await classroomAttendanceService.finalize(session.id, session.revision)
      setSession(finalized)
      setNotice('Attendance finalized. Authorized corrections can still be made.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Attendance could not be finalized.')
    } finally {
      setSaving(false)
    }
  }

  async function loadHistory() {
    setLoading(true)
    setError('')
    try {
      const result = await classroomAttendanceService.list({
        ...(classId ? { classId } : {}),
        ...(division ? { division } : {}),
        ...(sectionName ? { sectionName } : {}),
        ...(historyStatus ? { status: historyStatus } : {}),
        ...(historyFrom ? { from: historyFrom } : {}),
        ...(historyTo ? { to: historyTo } : {}),
        page: 1,
        limit: 100,
      })
      setHistory(result.items)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Attendance history could not be loaded.')
    } finally {
      setLoading(false)
    }
  }

  async function loadAnalytics() {
    setLoading(true)
    setError('')
    try {
      setAnalytics(await classroomAttendanceService.getAnalytics({
        ...(classId ? { classId } : {}),
        ...(division ? { division } : {}),
        ...(sectionName ? { sectionName } : {}),
        ...(analyticsFrom ? { from: analyticsFrom } : {}),
        ...(analyticsTo ? { to: analyticsTo } : {}),
      }))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Attendance analytics could not be loaded.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (tab === 'history') void loadHistory()
    if (tab === 'analytics') void loadAnalytics()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab])

  const selectedSummary = session?.summary || emptySummary()
  const filteredStudents = useMemo(() => {
    if (!session) return []
    const search = studentSearch.trim().toLowerCase()
    if (!search) return session.records
    return session.records.filter((record) =>
      record.fullName.toLowerCase().includes(search) ||
      record.rollNumber.toLowerCase().includes(search),
    )
  }, [session, studentSearch])

  async function exportHistory() {
    try {
      await classroomAttendanceService.downloadCsv({
        ...(classId ? { classId } : {}),
        ...(division ? { division } : {}),
        ...(sectionName ? { sectionName } : {}),
        ...(historyFrom ? { from: historyFrom } : {}),
        ...(historyTo ? { to: historyTo } : {}),
      })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The attendance report could not be exported.')
    }
  }

  async function openHistorySession(id: string) {
    setError('')
    try {
      const result = await classroomAttendanceService.getSession(id)
      setSession(result)
      setDraftStatuses(Object.fromEntries(result.records.map((record) => [record.studentId, record.status])))
      setDraftNotes(Object.fromEntries(result.records.map((record) => [record.studentId, record.note || ''])))
      setClassId(result.classId)
      setDivision(result.division || '')
      setSectionName(result.sectionName || '')
      setAttendanceDate(result.attendanceDate)
      setDirty(false)
      setTab('record')
      setNotice(result.status === 'draft'
        ? 'Draft attendance opened for review.'
        : 'Finalized attendance opened for authorized correction.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The attendance session could not be opened.')
    }
  }

  const assignedClassroom = classrooms.find((item) => classroomSelectionKey(item) === selectedClassroomKey)

  return (
    <SchoolShell title="Classroom Attendance" subtitle="Record Talkora session participation without changing student learning progress.">
      <main className={styles.page}>
        {error && <div className={styles.alert} role="alert"><AlertTriangle size={16} /> {error}</div>}
        {notice && <div className={styles.notice} role="status">{notice}</div>}

        <header className={styles.headerActions}>
          <div>
            <h2>Classroom participation</h2>
            <p>Separate from assessments, mastery, XP and level completion.</p>
          </div>
          <div className={styles.actions}>
            <button type="button" className={styles.secondaryButton} onClick={() => setTab('record')}><CalendarCheck size={16} /> Record Attendance</button>
            <button type="button" className={styles.primaryButton} onClick={() => void exportHistory()}><Download size={16} /> Export Report</button>
          </div>
        </header>

        <section className={styles.metrics} aria-label="Attendance summary">
          {[
            ['Eligible', selectedSummary.eligible],
            ['Present', selectedSummary.present],
            ['Absent', selectedSummary.absent],
            ['Late', selectedSummary.late],
            ['Excused', selectedSummary.excused],
            ['Unmarked', selectedSummary.unmarked],
            ['Attendance rate', selectedSummary.attendanceRate === null ? 'Unavailable' : `${selectedSummary.attendanceRate}%`],
          ].map(([label, value]) => <article className={styles.metric} key={String(label)}>
            <span>{label}</span><strong>{value}</strong>
          </article>)}
        </section>

        <nav className={styles.tabs} aria-label="Attendance sections">
          {([
            ['record', 'Record Attendance'],
            ['history', 'Attendance History'],
            ['analytics', 'Attendance Analytics'],
          ] as const).map(([key, label]) => <button type="button" key={key} className={tab === key ? styles.activeTab : ''} aria-selected={tab === key} onClick={() => setTab(key)}>{label}</button>)}
        </nav>

        {tab === 'record' && <section className={styles.panel}>
          <div className={styles.filters}>
            <label>Assigned classroom
              <select value={selectedClassroomKey} onChange={(event) => {
                const classroom = classrooms.find((item) => classroomSelectionKey(item) === event.target.value)
                if (!classroom) return
                setSelectedClassroomKey(classroomSelectionKey(classroom))
                setClassId(classroom.classId)
                setDivision(classroom.division || '')
                setSectionName(classroom.sectionName || '')
                setSession(null)
                setDirty(false)
              }}>
                {classrooms.map((classroom) => <option key={classroomSelectionKey(classroom)} value={classroomSelectionKey(classroom)}>{classroom.grade === 0 ? 'Kindergarten' : `Grade ${classroom.grade}`} · {classroom.className}{classroom.division ? ` · Division ${classroom.division}` : ''}{classroom.sectionName ? ` · ${classroom.sectionName}` : ''}</option>)}
              </select>
            </label>
            <label>Classroom section
              <select value={sectionName} disabled={Boolean(assignedClassroom?.sectionName)} onChange={(event) => { setSectionName(event.target.value); setSession(null); setDirty(false) }}>
                <option value="">All assigned sections</option>
                {(assignedClassroom?.sectionOptions || []).map((section) => <option key={section} value={section}>{section}</option>)}
              </select>
            </label>
            <label>Attendance date
              <input type="date" value={attendanceDate} onChange={(event) => { setAttendanceDate(event.target.value); setSession(null); setDirty(false) }} />
            </label>
            <label>Teaching session
              <select value={teachingSessionId} onChange={(event) => { setTeachingSessionId(event.target.value); setSession(null); setDirty(false) }}>
                <option value="">Standalone Talkora session</option>
                {(roster?.teachingSessions || []).map((item) => <option key={item._id} value={item._id}>{item.status} · {new Date(item.startedAt).toLocaleString()}</option>)}
              </select>
            </label>
            <label>Teaching plan
              <select value={teachingPlanId} onChange={(event) => { setTeachingPlanId(event.target.value); setSession(null); setDirty(false) }}>
                <option value="">No linked plan</option>
                {(roster?.teachingPlans || []).map((item) => <option key={item._id} value={item._id}>{item.title}</option>)}
              </select>
            </label>
          </div>
          <div className={styles.actions}>
            <button type="button" className={styles.primaryButton} onClick={() => void loadDraft()} disabled={loading || saving || !classId}>
              <RotateCcw size={16} /> {session ? 'Reload attendance' : 'Load attendance'}
            </button>
          </div>

          {session && <>
            <div className={styles.rosterHeading}>
              <div>
                <span className={session.status === 'draft' ? styles.draftBadge : styles.finalizedBadge}>{session.status}</span>
                <h3>{session.className}{session.division ? ` · Division ${session.division}` : ''}{session.sectionName ? ` · ${session.sectionName}` : ''}</h3>
                <p>{session.eligibleRoster.length} eligible students · revision {session.revision}</p>
              </div>
              <div className={styles.actions}>
                <label className={styles.searchField}>Student search
                  <input value={studentSearch} onChange={(event) => setStudentSearch(event.target.value)} placeholder="Name or roll number" />
                </label>
                <button type="button" className={styles.secondaryButton} onClick={markAllPresent} disabled={saving}>Mark all present</button>
              </div>
            </div>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead><tr><th>Student</th><th>Roll number</th><th>Status</th><th>Note</th></tr></thead>
                <tbody>
                  {filteredStudents.map((record) => <tr key={record.studentId}>
                    <td><strong>{record.fullName}</strong></td>
                    <td>{record.rollNumber}</td>
                    <td>
                      <div className={styles.statusControls} role="group" aria-label={`Attendance status for ${record.fullName}`}>
                        {STATUS_OPTIONS.map((option) => <button
                          type="button"
                          key={option.value}
                          className={draftStatuses[record.studentId] === option.value ? styles.statusActive : ''}
                          aria-pressed={draftStatuses[record.studentId] === option.value}
                          onClick={() => setStudentStatus(record.studentId, option.value)}
                        >{option.label}</button>)}
                      </div>
                    </td>
                    <td><input className={styles.noteInput} maxLength={1000} value={draftNotes[record.studentId] || ''} onChange={(event) => setStudentNote(record.studentId, event.target.value)} placeholder="Optional note" /></td>
                  </tr>)}
                </tbody>
              </table>
            </div>
            <div className={styles.reviewActions}>
              <div>
                {dirty ? <span className={styles.unsaved}><AlertTriangle size={14} /> Unsaved changes</span> : <span className={styles.saved}><ShieldCheck size={14} /> Saved or finalized</span>}
              </div>
              <div className={styles.actions}>
                <button type="button" className={styles.secondaryButton} onClick={() => void saveDraft()} disabled={saving || !dirty}><Save size={16} /> {session.status === 'finalized' ? 'Save correction' : 'Save draft'}</button>
                <button type="button" className={styles.primaryButton} onClick={() => void finalizeSavedAttendance()} disabled={saving || dirty || session.status === 'finalized'}>
                  <ShieldCheck size={16} /> {session.status === 'finalized' ? 'Finalized' : 'Finalize attendance'}
                </button>
              </div>
            </div>
          </>}
        </section>}

        {tab === 'history' && <section className={styles.panel}>
          <div className={styles.filters}>
            <label>From<input type="date" value={historyFrom} onChange={(event) => setHistoryFrom(event.target.value)} /></label>
            <label>To<input type="date" value={historyTo} onChange={(event) => setHistoryTo(event.target.value)} /></label>
            <label>Status<select value={historyStatus} onChange={(event) => setHistoryStatus(event.target.value as '' | 'draft' | 'finalized')}><option value="">All statuses</option><option value="draft">Draft</option><option value="finalized">Finalized</option></select></label>
            <button type="button" className={styles.primaryButton} onClick={() => void loadHistory()} disabled={loading}>Apply filters</button>
          </div>
          {history.length ? <div className={styles.tableWrap}><table className={styles.table}>
            <thead><tr><th>Date</th><th>Classroom</th><th>Eligible</th><th>Present</th><th>Absent</th><th>Late</th><th>Excused</th><th>Unmarked</th><th>Rate</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>{history.map((item) => <tr key={item.id}>
              <td>{item.attendanceDate}</td><td>{item.className}{item.division ? ` · Division ${item.division}` : ''}{item.sectionName ? ` · ${item.sectionName}` : ''}</td>
              <td>{item.summary.eligible}</td><td>{item.summary.present}</td><td>{item.summary.absent}</td><td>{item.summary.late}</td>
              <td>{item.summary.excused}</td><td>{item.summary.unmarked}</td><td>{item.summary.attendanceRate === null ? 'Unavailable' : `${item.summary.attendanceRate}%`}</td>
              <td><span className={item.status === 'draft' ? styles.draftBadge : styles.finalizedBadge}>{item.status}</span></td>
              <td><button type="button" className={styles.secondaryButton} onClick={() => void openHistorySession(item.id)}>Open</button></td>
            </tr>)}</tbody>
          </table></div> : <div className={styles.empty}>No attendance sessions match these filters.</div>}
        </section>}

        {tab === 'analytics' && <section className={styles.panel}>
          <div className={styles.filters}>
            <label>From<input type="date" value={analyticsFrom} onChange={(event) => setAnalyticsFrom(event.target.value)} /></label>
            <label>To<input type="date" value={analyticsTo} onChange={(event) => setAnalyticsTo(event.target.value)} /></label>
            <button type="button" className={styles.primaryButton} onClick={() => void loadAnalytics()} disabled={loading}>Apply filters</button>
          </div>
          {analytics ? <>
            <div className={styles.analyticsSummary}>
              <article><span>Finalized sessions</span><strong>{analytics.sessionsIncluded}</strong></article>
              <article><span>Observations</span><strong>{analytics.observationsIncluded}</strong></article>
              <article><span>Attendance rate</span><strong>{analytics.totals.attendanceRate === null ? 'Unavailable' : `${analytics.totals.attendanceRate}%`}</strong></article>
            </div>
            <p className={styles.metricDefinition}>{analytics.metricDefinition}</p>
            <h3>Daily finalized attendance trends</h3>
            {analytics.dailyTrends.length ? <div className={styles.trendGrid}>{analytics.dailyTrends.map((day) => <article key={String(day.date)}><span>{day.date}</span><strong>{day.attendanceRate === null ? 'Unavailable' : `${day.attendanceRate}%`}</strong></article>)}</div> : <div className={styles.empty}>No eligible finalized attendance records for this range.</div>}
            <h3>Individual attendance summaries</h3>
            {analytics.studentSummaries.length ? <div className={styles.tableWrap}><table className={styles.table}>
              <thead><tr><th>Student</th><th>Observations</th><th>Present</th><th>Absent</th><th>Late</th><th>Excused</th><th>Unmarked</th><th>Rate</th></tr></thead>
              <tbody>{analytics.studentSummaries.map((student) => <tr key={student.studentId}>
                <td><strong>{student.fullName}</strong><br /><small>{student.rollNumber}</small></td><td>{student.observations}</td><td>{student.present}</td><td>{student.absent}</td><td>{student.late}</td><td>{student.excused}</td><td>{student.unmarked}</td><td>{student.attendanceRate === null ? 'Unavailable' : `${student.attendanceRate}%`}</td>
              </tr>)}</tbody>
            </table></div> : <div className={styles.empty}>No student observations are available.</div>}
          </> : <div className={styles.empty}>Loading attendance analytics…</div>}
        </section>}
      </main>
    </SchoolShell>
  )
}
