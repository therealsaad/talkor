'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, BarChart3, CalendarCheck, Download, Users } from 'lucide-react'
import { SchoolShell } from '@/components/school/school-shell'
import { PortalDialog } from '@/components/portal/portal-dialog'
import {
  schoolService,
  type SchoolAttendanceFilterOptions,
  type SchoolAttendanceQuery,
  type SchoolAttendanceOverview,
  type SchoolAttendanceSessionDetail,
  type SchoolStudentAttendanceHistory,
} from '@/services/school-service'
import styles from '../school-admin-modules.module.css'

type RangePreset = 'today' | 'week' | 'month' | 'custom'

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function rangeFor(preset: RangePreset) {
  const today = new Date()
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  if (preset === 'today') return { from: dateKey(start), to: dateKey(start) }
  if (preset === 'week') {
    const monday = new Date(start)
    monday.setDate(start.getDate() - ((start.getDay() + 6) % 7))
    return { from: dateKey(monday), to: dateKey(start) }
  }
  if (preset === 'month') {
    return { from: dateKey(new Date(start.getFullYear(), start.getMonth(), 1)), to: dateKey(start) }
  }
  return { from: '', to: '' }
}

export default function SchoolAttendanceMonitoringPage() {
  const [filters, setFilters] = useState<SchoolAttendanceFilterOptions | null>(null)
  const [overview, setOverview] = useState<SchoolAttendanceOverview | null>(null)
  const [preset, setPreset] = useState<RangePreset>('month')
  const [range, setRange] = useState(() => rangeFor('month'))
  const [academicPeriodId, setAcademicPeriodId] = useState('')
  const [grade, setGrade] = useState('')
  const [division, setDivision] = useState('')
  const [classId, setClassId] = useState('')
  const [sectionName, setSectionName] = useState('')
  const [teacherId, setTeacherId] = useState('')
  const [sessionStatus, setSessionStatus] = useState('')
  const [attendanceStatus, setAttendanceStatus] = useState('')
  const [selectedSession, setSelectedSession] = useState<SchoolAttendanceSessionDetail | null>(null)
  const [studentId, setStudentId] = useState('')
  const [studentHistory, setStudentHistory] = useState<SchoolStudentAttendanceHistory | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const attendanceQuery = useMemo<SchoolAttendanceQuery>(() => ({
    ...(range.from ? { from: range.from } : {}),
    ...(range.to ? { to: range.to } : {}),
    ...(academicPeriodId ? { academicPeriodId } : {}),
    ...(grade ? { grade: Number(grade) } : {}),
    ...(division === 'A' || division === 'B' || division === 'C' || division === 'D' ? { division } : {}),
    ...(classId ? { classId } : {}),
    ...(sectionName ? { sectionName } : {}),
    ...(teacherId ? { teacherId } : {}),
    ...(sessionStatus === 'draft' || sessionStatus === 'finalized' ? { sessionStatus } : {}),
    ...(attendanceStatus === 'unmarked' || attendanceStatus === 'present' ||
      attendanceStatus === 'absent' || attendanceStatus === 'late' || attendanceStatus === 'excused'
      ? { attendanceStatus }
      : {}),
  }), [academicPeriodId, attendanceStatus, classId, division, grade, range, sectionName, sessionStatus, teacherId])

  useEffect(() => {
    let active = true
    void schoolService.getAttendanceFilters()
      .then((result) => { if (active) setFilters(result) })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Attendance filters could not be loaded.') })
    return () => { active = false }
  }, [])

  const refresh = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setOverview(await schoolService.getSchoolAttendanceOverview(attendanceQuery))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'School attendance could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [attendanceQuery])

  useEffect(() => { void refresh() }, [refresh])

  const totals = overview?.totals
  const statusDistribution = useMemo(() => totals ? [
    ['Present', totals.present],
    ['Absent', totals.absent],
    ['Late', totals.late],
    ['Excused', totals.excused],
    ['Unmarked', totals.unmarked],
  ] : [], [totals])

  function changePreset(next: RangePreset) {
    setPreset(next)
    setRange(next === 'custom' ? { from: '', to: '' } : rangeFor(next))
  }

  async function openSession(id: string) {
    setError('')
    try {
      setSelectedSession(await schoolService.getSchoolAttendanceSession(id))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Attendance session could not be loaded.')
    }
  }

  async function loadStudentHistory() {
    if (!studentId.trim()) return
    setError('')
    setNotice('')
    try {
      setStudentHistory(await schoolService.getSchoolAttendanceStudent(studentId.trim(), {
        ...(range.from ? { from: range.from } : {}),
        ...(range.to ? { to: range.to } : {}),
      }))
    } catch (reason) {
      setStudentHistory(null)
      setError(reason instanceof Error ? reason.message : 'Student attendance history could not be loaded.')
    }
  }

  return (
    <SchoolShell title="Attendance Monitoring" subtitle="Monitor teacher-finalized Talkora participation by school, classroom and student.">
      <main className={styles.page}>
        {error ? <div className={styles.alert} role="alert"><AlertTriangle size={16} /> {error}</div> : null}
        {notice ? <div className={styles.success} role="status">{notice}</div> : null}

        <section className={styles.panel}>
          <div className={styles.panelHeading}>
            <div><h2><CalendarCheck size={19} /> School attendance overview</h2><p>Finalized records drive totals and analytics. Draft sessions remain pending and are excluded from the attendance rate.</p></div>
            <button
              type="button"
              className={styles.buttonSecondary}
              onClick={() => {
                setError('')
                void schoolService.downloadSchoolAttendanceCsv(attendanceQuery).catch((reason: unknown) => {
                  setError(reason instanceof Error ? reason.message : 'School attendance could not be exported.')
                })
              }}
            ><Download size={15} /> Export CSV</button>
          </div>

          <div className={styles.filters}>
            {(['today', 'week', 'month', 'custom'] as RangePreset[]).map((item) => <button
              type="button"
              key={item}
              className={preset === item ? styles.button : styles.buttonSecondary}
              onClick={() => changePreset(item)}
            >{item === 'today' ? 'Today' : item[0].toUpperCase() + item.slice(1)}</button>)}
            {preset === 'custom' && <>
              <label className={styles.label}>From<input className={styles.field} type="date" value={range.from} onChange={(event) => setRange((current) => ({ ...current, from: event.target.value }))} /></label>
              <label className={styles.label}>To<input className={styles.field} type="date" value={range.to} onChange={(event) => setRange((current) => ({ ...current, to: event.target.value }))} /></label>
            </>}
            <label className={styles.label}>Academic period
              <select className={styles.select} value={academicPeriodId} onChange={(event) => setAcademicPeriodId(event.target.value)}>
                <option value="">All periods</option>
                {filters?.periods.map((period) => <option key={period.id} value={period.id}>{period.academicYear} · {period.label}</option>)}
              </select>
            </label>
            <label className={styles.label}>Grade
              <select className={styles.select} value={grade} onChange={(event) => { setGrade(event.target.value); setDivision(''); setClassId(''); setSectionName('') }}>
                <option value="">All grades</option>
                {[...new Set(filters?.classes.map((item) => item.grade) || [])].sort((a, b) => a - b).map((value) => <option key={value} value={value}>Grade {value}</option>)}
              </select>
            </label>
            <label className={styles.label}>Division
              <select className={styles.select} value={division} disabled={!grade || Number(grade) <= 0} onChange={(event) => { setDivision(event.target.value); setSectionName('') }}>
                <option value="">All divisions</option>
                {(filters?.divisions || []).map((value) => <option key={value} value={value}>Division {value}</option>)}
              </select>
            </label>
            <label className={styles.label}>Classroom
              <select className={styles.select} value={classId} onChange={(event) => { setClassId(event.target.value); setSectionName('') }}>
                <option value="">All classrooms</option>
                {filters?.classes.filter((item) => !grade || item.grade === Number(grade)).map((item) => <option key={item.id} value={item.id}>{item.grade === 0 ? 'Kindergarten' : `Grade ${item.grade}`} · {item.name}</option>)}
              </select>
            </label>
            <label className={styles.label}>Section
              <select className={styles.select} value={sectionName} onChange={(event) => setSectionName(event.target.value)}>
                <option value="">All sections</option>
                {filters?.sections.filter((item) => (!grade || item.grade === Number(grade)) && (!division || item.division === division)).map((item) => <option key={`${item.grade}-${item.className}-${item.division || 'unassigned'}`} value={item.className}>{item.grade}/{item.className}{item.division ? ` · Division ${item.division}` : ''}</option>)}
              </select>
            </label>
            <label className={styles.label}>Teacher
              <select className={styles.select} value={teacherId} onChange={(event) => setTeacherId(event.target.value)}>
                <option value="">All teachers</option>
                {filters?.teachers.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.name}</option>)}
              </select>
            </label>
            <label className={styles.label}>Session status
              <select className={styles.select} value={sessionStatus} onChange={(event) => setSessionStatus(event.target.value)}>
                <option value="">All sessions</option>
                <option value="draft">Pending draft</option>
                <option value="finalized">Finalized</option>
              </select>
            </label>
            <label className={styles.label}>Attendance status
              <select className={styles.select} value={attendanceStatus} onChange={(event) => setAttendanceStatus(event.target.value)}>
                <option value="">All statuses</option>
                {['present', 'absent', 'late', 'excused', 'unmarked'].map((status) => <option key={status} value={status}>{status[0].toUpperCase() + status.slice(1)}</option>)}
              </select>
            </label>
          </div>

          {loading && !overview ? <div className={styles.empty} role="status">Loading school attendance…</div> : null}
          {totals ? <div className={styles.dataGrid}>
            {[
              ['Present records', totals.present],
              ['Absent records', totals.absent],
              ['Late records', totals.late],
              ['Excused records', totals.excused],
              ['Unmarked records', totals.unmarked],
              ['Unique students', totals.uniqueStudents],
              ['Attendance rate', totals.attendanceRate === null ? 'Unavailable' : `${totals.attendanceRate}%`],
              ['Finalized sessions', totals.finalizedSessions],
              ['Pending drafts', totals.pendingSessions],
            ].map(([label, value]) => <div className={styles.metric} key={String(label)}><span className={styles.metricLabel}>{label}</span><strong className={styles.metricValue}>{value}</strong></div>)}
          </div> : null}
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHeading}><div><h2><Users size={19} /> Classroom summaries</h2><p>Finalized records are counted by responsible teacher and frozen classroom roster.</p></div></div>
          {overview?.classrooms.length ? <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead><tr><th>Classroom</th><th>Teachers</th><th>Finalized</th><th>Pending drafts</th><th>Present</th><th>Absent</th><th>Late</th><th>Excused</th><th>Unmarked</th><th>Rate</th></tr></thead>
              <tbody>{overview.classrooms.map((classroom) => <tr key={`${classroom.classId}::${classroom.sectionName || ''}`}>
                <td>{classroom.grade === 0 ? 'Kindergarten' : `Grade ${classroom.grade}`} · {classroom.className}{classroom.sectionName ? ` · ${classroom.sectionName}` : ''}</td>
                <td>{classroom.teacherNames.join(', ')}</td><td>{classroom.finalizedSessions}</td><td>{classroom.pendingSessions}</td>
                <td>{classroom.present}</td><td>{classroom.absent}</td><td>{classroom.late}</td><td>{classroom.excused}</td><td>{classroom.unmarked}</td>
                <td>{classroom.attendanceRate === null ? 'Unavailable' : `${classroom.attendanceRate}%`}</td>
              </tr>)}</tbody>
            </table>
          </div> : <div className={styles.empty}>No classroom attendance records match these filters.</div>}
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHeading}><div><h2><BarChart3 size={19} /> Attendance trends and status distribution</h2><p>Trends include finalized sessions only; unmarked and excused records are shown separately.</p></div></div>
          <div className={styles.dataGrid}>
            {statusDistribution.map(([label, value]) => <div className={styles.metric} key={String(label)}><span className={styles.metricLabel}>{label}</span><strong className={styles.metricValue}>{value}</strong></div>)}
          </div>
          {overview?.trends.length ? <div className={styles.tableWrap} style={{ marginTop: 16 }}>
            <table className={styles.table}>
              <thead><tr><th>Date</th><th>Present</th><th>Absent</th><th>Late</th><th>Excused</th><th>Unmarked</th><th>Rate</th></tr></thead>
              <tbody>{overview.trends.map((trend) => <tr key={trend.date}><td>{trend.date}</td><td>{trend.present}</td><td>{trend.absent}</td><td>{trend.late}</td><td>{trend.excused}</td><td>{trend.unmarked}</td><td>{trend.attendanceRate === null ? 'Unavailable' : `${trend.attendanceRate}%`}</td></tr>)}</tbody>
            </table>
          </div> : <div className={styles.empty} style={{ marginTop: 16 }}>No finalized attendance trend data is available for this range.</div>}
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHeading}><div><h2>Attendance sessions</h2><p>Open a frozen roster to inspect responsible teacher, revision and student records.</p></div></div>
          {overview?.sessions.length ? <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead><tr><th>Date</th><th>Classroom</th><th>Status</th><th>Eligible</th><th>Present</th><th>Absent</th><th>Late</th><th>Excused</th><th>Unmarked</th><th>Rate</th><th>Action</th></tr></thead>
              <tbody>{overview.sessions.map((session) => <tr key={session.id}>
                <td>{session.attendanceDate}</td><td>{session.className}{session.sectionName ? ` · ${session.sectionName}` : ''}</td>
                <td><span className={`${styles.badge} ${session.status === 'draft' ? styles.badgeWarning : ''}`}>{session.status}</span></td>
                <td>{session.eligibleStudents}</td><td>{session.summary.present}</td><td>{session.summary.absent}</td><td>{session.summary.late}</td><td>{session.summary.excused}</td><td>{session.summary.unmarked}</td>
                <td>{session.summary.attendanceRate === null ? 'Unavailable' : `${session.summary.attendanceRate}%`}</td>
                <td><button type="button" className={styles.buttonSecondary} onClick={() => void openSession(session.id)}>Inspect</button></td>
              </tr>)}</tbody>
            </table>
          </div> : <div className={styles.empty}>No attendance sessions match these filters.</div>}
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHeading}><div><h2>Student attendance history</h2><p>Enter a student ID from the frozen attendance roster or an authorized school student record.</p></div></div>
          <form className={styles.filters} onSubmit={(event) => { event.preventDefault(); void loadStudentHistory() }}>
            <label className={styles.label}>Student ID
              <input className={styles.field} value={studentId} onChange={(event) => setStudentId(event.target.value)} placeholder="MongoDB student ID" />
            </label>
            <button type="submit" className={styles.button}>Load history</button>
          </form>
          {studentHistory ? <>
            <div className={styles.info}>{studentHistory.student.fullName} · Roll {studentHistory.student.rollNumber} · Grade {studentHistory.student.grade}{studentHistory.student.className ? ` · ${studentHistory.student.className}` : ''}</div>
            <div className={styles.dataGrid} style={{ marginTop: 12 }}>
              {[
                ['Present', studentHistory.summary.present],
                ['Absent', studentHistory.summary.absent],
                ['Late', studentHistory.summary.late],
                ['Excused', studentHistory.summary.excused],
                ['Unmarked', studentHistory.summary.unmarked],
                ['Rate', studentHistory.summary.attendanceRate === null ? 'Unavailable' : `${studentHistory.summary.attendanceRate}%`],
              ].map(([label, value]) => <div className={styles.metric} key={String(label)}><span className={styles.metricLabel}>{label}</span><strong className={styles.metricValue}>{value}</strong></div>)}
            </div>
            {studentHistory.history.length ? <div className={styles.tableWrap} style={{ marginTop: 14 }}>
              <table className={styles.table}><thead><tr><th>Date</th><th>Classroom</th><th>Status</th><th>Note</th></tr></thead>
                <tbody>{studentHistory.history.map((item) => <tr key={item.sessionId}><td>{item.attendanceDate}</td><td>{item.className}{item.sectionName ? ` · ${item.sectionName}` : ''}</td><td>{item.status}</td><td>{item.note || '—'}</td></tr>)}</tbody>
              </table>
            </div> : <div className={styles.empty}>No finalized attendance history exists for this student.</div>}
          </> : null}
        </section>

        <PortalDialog isOpen={Boolean(selectedSession)} onClose={() => setSelectedSession(null)} title="Attendance session" subtitle={selectedSession ? `${selectedSession.attendanceDate} · ${selectedSession.className}${selectedSession.sectionName ? ` · ${selectedSession.sectionName}` : ''}` : undefined} maxWidth={920}>
          {selectedSession ? <div className={styles.page}>
            <div className={styles.info}>Responsible teacher: {selectedSession.teacherName} · Status: {selectedSession.status} · Revision: {selectedSession.revision}</div>
            <div className={styles.tableWrap}><table className={styles.table}>
              <thead><tr><th>Student</th><th>Roll number</th><th>Status</th><th>Note</th></tr></thead>
              <tbody>{selectedSession.records.map((record) => <tr key={record.studentId}><td>{record.fullName}</td><td>{record.rollNumber}</td><td>{record.status}</td><td>{record.note || '—'}</td></tr>)}</tbody>
            </table></div>
          </div> : null}
        </PortalDialog>
      </main>
    </SchoolShell>
  )
}
