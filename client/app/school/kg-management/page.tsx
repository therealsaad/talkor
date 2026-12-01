'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { AlertTriangle, CheckCircle2, LoaderCircle, MailPlus, Users } from 'lucide-react'
import { SchoolShell } from '@/components/school/school-shell'
import { schoolService, type KGARosterMigrationPreview, type KGClassAdminView } from '@/services/school-service'

export default function KGManagementPage() {
  const [data, setData] = useState<KGClassAdminView | null>(null)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [teacherId, setTeacherId] = useState('')
  const [reassignAssignedStudents, setReassignAssignedStudents] = useState(false)
  const [preview, setPreview] = useState<KGARosterMigrationPreview | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const load = useCallback(async () => {
    setError('')
    try {
      const current = await schoolService.getKGClass()
      setData(current)
      setTeacherId(current.migrationRecovery?.targetTeacherId || current.primaryTeacher?.id || '')
      setReassignAssignedStudents(current.migrationRecovery?.reassignAssignedStudents ?? false)
      setPreview(null)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'KG-A class details could not be loaded.')
    }
  }, [])

  useEffect(() => { void load() }, [load])

  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await schoolService.inviteKGTeacher({ name: name.trim(), email: email.trim() })
      setName('')
      setEmail('')
      setMessage('Invitation sent. The teacher must use the one-time setup link to activate their account.')
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The invitation could not be sent. Check the email configuration and try again.')
    } finally {
      setBusy(false)
    }
  }

  async function reconcileAudits() {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const result = await schoolService.reconcileKGAAuditEvents()
      setMessage(`Assignment audit checked ${result.checked} event(s); repaired ${result.repaired} missing event(s).`)
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'KG-A assignment audit reconciliation failed.')
    } finally {
      setBusy(false)
    }
  }

  async function previewRoster() {
    if (!teacherId) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const current = await schoolService.previewKGARosterMigration(teacherId, reassignAssignedStudents)
      setPreview(current)
    } catch (reason) {
      setPreview(null)
      setError(reason instanceof Error ? reason.message : 'The KG-A roster could not be previewed.')
    } finally {
      setBusy(false)
    }
  }

  async function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!preview || preview.targetTeacherId !== teacherId ||
      preview.reassignAssignedStudents !== reassignAssignedStudents) {
      setError('Preview the current KG-A roster before applying changes.')
      return
    }
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const updated = await schoolService.assignKGTeacher({
        teacherId,
        reassignAssignedStudents,
        previewToken: preview.previewToken,
      })
      setData(updated)
      setPreview(null)
      setMessage(
        `KG-A assignment saved. ${updated.migration.assignedCount} students assigned; ` +
        `${updated.migration.skippedAssignedElsewhereCount} unrelated teacher assignments left unchanged; ` +
        `${updated.migration.invalidRecordCount} invalid records excluded.`,
      )
    } catch (reason) {
      setPreview(null)
      const message = reason instanceof Error
        ? reason.message
        : 'The KG-A assignment could not be saved. Preview again before retrying.'
      await load()
      setError(message)
    } finally {
      setBusy(false)
    }
  }

  const activeTeachers = data?.teachers.filter((teacher) => teacher.status === 'active') || []
  const invalidatedPreview = () => setPreview(null)

  return (
    <SchoolShell title="KG-A class management" subtitle="Invite a dedicated teacher, then confirm the primary KG-A assignment.">
      <main className="school-page-content" style={{ display: 'grid', gap: 20 }}>
        {error && <div role="alert" style={{ padding: 14, borderRadius: 12, background: '#fff1f2', color: '#9f1239' }}><AlertTriangle size={17} /> {error}</div>}
        {message && <div role="status" style={{ padding: 14, borderRadius: 12, background: '#ecfdf5', color: '#166534' }}><CheckCircle2 size={17} /> {message}</div>}
        <section style={{ padding: 24, borderRadius: 18, background: '#fff', boxShadow: '0 8px 28px rgba(15,23,42,.07)' }}>
          <h2 style={{ marginTop: 0 }}>KG-A assignment</h2>
          <p>
            {data?.assignmentStatus === 'assigned'
              ? `Assigned to ${data.primaryTeacher?.name} (${data.primaryTeacher?.email}).`
              : data?.assignmentStatus === 'teacher_unavailable'
                ? 'The recorded KG-A primary teacher is unavailable. Confirm an active dedicated teacher to restore access.'
                : 'Pending confirmation: no active KG-A primary teacher has been confirmed.'}
          </p>
          {data?.migrationRecovery && <div role="alert" style={{ padding: 12, borderRadius: 10, background: '#fffbeb', color: '#92400e' }}>
            An interrupted migration is safely pending: {data.migrationRecovery.completedCount} of {data.migrationRecovery.plannedCount} students committed;
            {' '}{data.migrationRecovery.pendingCount} remain pending. Preview and apply the selected plan to resume.
          </div>}
          <p>Preview the exact roster changes first. Unassigned students and students assigned to a previous official KG teacher are transferred automatically. Other teacher assignments are preserved unless you explicitly authorize reassignment.</p>
          <form onSubmit={assign} style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <label style={{ flex: '1 1 260px' }}>
              Active dedicated KG teachers
              <select value={teacherId} onChange={(event) => { setTeacherId(event.target.value); invalidatedPreview() }} required style={{ display: 'block', width: '100%', padding: 11, marginTop: 6 }}>
                <option value="">Select teacher</option>
                {activeTeachers.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.name} — {teacher.email}</option>)}
              </select>
            </label>
            <label style={{ flex: '1 1 100%', display: 'flex', gap: 8, alignItems: 'start' }}>
              <input
                type="checkbox"
                checked={reassignAssignedStudents}
                onChange={(event) => { setReassignAssignedStudents(event.target.checked); invalidatedPreview() }}
              />
              <span>I explicitly authorize reassigning KG-A students currently assigned to other teachers in this school. This changes their teacherId and removes those teachers&apos; roster access.</span>
            </label>
            <button type="button" disabled={busy || !teacherId} onClick={() => void previewRoster()} style={{ alignSelf: 'end', padding: '12px 18px' }}>
              {busy ? 'Working…' : 'Preview roster changes'}
            </button>
            <button type="submit" disabled={busy || !teacherId || !preview} style={{ alignSelf: 'end', padding: '12px 18px' }}>
              {busy ? 'Applying…' : 'Apply assignment and roster migration'}
            </button>
          </form>
          {!activeTeachers.length && <p role="status">No active dedicated KG teacher is available. Invite one below and wait for activation.</p>}
          {preview && <div role="region" aria-label="KG-A roster migration preview" style={{ marginTop: 20 }}>
            <h3>Preview for {activeTeachers.find((teacher) => teacher.id === preview.targetTeacherId)?.name}</h3>
            <p>
              Total KG-A students: {preview.totalStudents} · Already assigned: {preview.alreadyAssignedCount} ·
              Unassigned: {preview.unassignedCount} · Assigned elsewhere: {preview.assignedElsewhereCount} ·
              Invalid records: {preview.invalidRecordCount} · Planned changes: {preview.plannedCount}
            </p>
            {preview.plannedStudents.length > 0 && <div style={{ overflowX: 'auto' }}>
              <h4>Students that will be assigned</h4>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 450 }}>
                <thead><tr><th align="left">Student</th><th align="left">Roll number</th><th align="left">Current teacher</th></tr></thead>
                <tbody>{preview.plannedStudents.map((student) => <tr key={student.id}>
                  <td>{student.fullName}</td><td>{student.rollNumber}</td><td>{student.teacherName || 'Unassigned'}</td>
                </tr>)}</tbody>
              </table>
            </div>}
            {preview.assignedElsewhereStudents.length > 0 && <div style={{ overflowX: 'auto' }}>
              <h4>Currently assigned to another teacher</h4>
              <p>{reassignAssignedStudents
                ? 'These students will be reassigned to the selected KG-A teacher.'
                : 'These assignments will remain unchanged unless you authorize reassignment.'}</p>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 450 }}>
                <thead><tr><th align="left">Student</th><th align="left">Roll number</th><th align="left">Current teacher</th><th align="left">Action</th></tr></thead>
                <tbody>{preview.assignedElsewhereStudents.map((student) => <tr key={student.id}>
                  <td>{student.fullName}</td><td>{student.rollNumber}</td><td>{student.teacherName || 'Unknown teacher'}</td>
                  <td>{reassignAssignedStudents ? 'Reassign' : 'Leave unchanged'}</td>
                </tr>)}</tbody>
              </table>
            </div>}
            {preview.invalidRecords.length > 0 && <div role="alert" style={{ marginTop: 12, color: '#9f1239' }}>
              <h4>Invalid records excluded from this operation</h4>
              <ul>{preview.invalidRecords.map((record) => <li key={record.id}>
                {record.fullName} (roll {record.rollNumber}): {record.reason}
              </li>)}</ul>
            </div>}
          </div>}
        </section>

        <section style={{ padding: 24, borderRadius: 18, background: '#fff', boxShadow: '0 8px 28px rgba(15,23,42,.07)' }}>
          <h2 style={{ marginTop: 0 }}><MailPlus size={20} /> Invite a dedicated KG teacher</h2>
          <form onSubmit={invite} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
            <label>Full name<input required minLength={2} maxLength={100} value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" /></label>
            <label>Official email<input required type="email" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" /></label>
            <button type="submit" disabled={busy} style={{ alignSelf: 'end', padding: 12 }}>{busy ? <LoaderCircle size={16} /> : 'Send setup invitation'}</button>
          </form>
          <p>The teacher sets their own password through a one-time link that expires after 24 hours. No password is created or shown here.</p>
        </section>

        <section style={{ padding: 24, borderRadius: 18, background: '#fff', boxShadow: '0 8px 28px rgba(15,23,42,.07)' }}>
          <h2 style={{ marginTop: 0 }}><Users size={20} /> Existing KG-A roster ({data?.studentCount ?? '—'})</h2>
          <button type="button" disabled={busy} onClick={() => void reconcileAudits()} style={{ marginBottom: 12, padding: '9px 14px' }}>
            Repair assignment audit history
          </button>
          {data?.students.length ? <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 450 }}>
              <thead><tr><th align="left">Student</th><th align="left">Roll number</th><th align="left">Assigned teacher</th><th align="left">Status</th></tr></thead>
              <tbody>{data.students.map((student) => <tr key={student.id}>
                <td>{student.fullName}</td><td>{student.rollNumber}</td><td>{student.teacherName || 'Unassigned'}</td><td>{student.status}</td>
              </tr>)}</tbody>
            </table>
          </div> : <p>{data ? 'No students are currently recorded in KG-A.' : 'Loading roster…'}</p>}
          {data?.invalidRecords.length ? <div role="alert" style={{ marginTop: 12, color: '#9f1239' }}>
            <strong>{data.invalidRecordCount} Grade 0 record(s) need review; they are not treated as KG-A students.</strong>
            <ul>{data.invalidRecords.map((record) => <li key={record.id}>
              {record.fullName} (roll {record.rollNumber}): {record.reason}
            </li>)}</ul>
          </div> : null}
          {data?.history.length ? <details style={{ marginTop: 16 }}>
            <summary>Recent assignment history</summary>
            <ul>{data.history.map((event) => <li key={event.id}>
              {event.action.replace(/_/g, ' ')} — {new Date(event.createdAt).toLocaleString()}
            </li>)}</ul>
          </details> : null}
        </section>
      </main>
    </SchoolShell>
  )
}
