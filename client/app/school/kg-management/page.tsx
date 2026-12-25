'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  GraduationCap,
  LoaderCircle,
  MailPlus,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react'
import { SchoolShell } from '@/components/school/school-shell'
import { ClassManagementInsights } from '@/components/school/class-management-insights'
import { schoolService, type KGARosterMigrationPreview, type KGClassAdminView } from '@/services/school-service'
import { GradeCurriculumLevels } from '@/features/lessons/GradeCurriculumLevels'
import './kg-management.css'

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
    <SchoolShell title="KG Class" subtitle="Manage the Kindergarten roster, teaching assignments, and learning progress.">
      <main className="school-page-content kg-class" aria-busy={!data && !error}>
        <section className="kg-class__hero" aria-label="KG class summary">
          <div className="kg-class__hero-copy">
            <span className="kg-class__eyebrow"><Sparkles size={14} aria-hidden="true" /> EARLY LEARNING · KINDERGARTEN</span>
            <h2>A bright start for every learner.</h2>
            <p>Keep the KG-A roster, teaching assignments, and verified learning records together in one clear view.</p>
            <div className="kg-class__hero-badges">
              <span className="kg-class__badge"><GraduationCap size={14} aria-hidden="true" /> KG learning records</span>
              {data ? (
                <span className={`kg-class__badge ${data.assignmentStatus === 'assigned' ? 'kg-class__badge--ready' : 'kg-class__badge--pending'}`}>
                  {data.assignmentStatus === 'assigned' ? <BadgeCheck size={14} aria-hidden="true" /> : <ShieldCheck size={14} aria-hidden="true" />}
                  {data.assignmentStatus === 'assigned'
                    ? 'Primary teacher assigned'
                    : data.assignmentStatus === 'teacher_unavailable'
                      ? 'Teacher unavailable'
                      : 'Teacher confirmation pending'}
                </span>
              ) : null}
            </div>
          </div>
          <div className="kg-class__hero-stat" role="group" aria-label="KG-A student count">
            <span className="kg-class__hero-stat-icon"><Users size={17} aria-hidden="true" /></span>
            <span className="kg-class__hero-stat-label">KG-A roster</span>
            <strong>{data ? data.studentCount : '—'}</strong>
            <small>{data ? 'students recorded in this class' : error ? 'Roster unavailable' : 'Loading class roster'}</small>
          </div>
          <div className="kg-class__hero-orb kg-class__hero-orb--one" aria-hidden="true" />
          <div className="kg-class__hero-orb kg-class__hero-orb--two" aria-hidden="true" />
        </section>
        {error && (
          <div className="kg-class__notice kg-class__notice--error" role="alert">
            <AlertTriangle size={17} aria-hidden="true" />
            <span>{error}</span>
            <button type="button" onClick={() => void load()}>Try again</button>
          </div>
        )}
        {message && (
          <div className="kg-class__notice kg-class__notice--success" role="status">
            <CheckCircle2 size={17} aria-hidden="true" />
            <span>{message}</span>
          </div>
        )}
        <div className="kg-class__insights"><ClassManagementInsights grade={0} /></div>
        <GradeCurriculumLevels grade={0} />
        <section className="kg-class__panel kg-class__panel--assignment" aria-labelledby="kg-assignment-heading">
          <header className="kg-class__section-heading">
            <span className="kg-class__section-icon kg-class__section-icon--indigo"><GraduationCap size={20} aria-hidden="true" /></span>
            <div>
              <span className="kg-class__eyebrow">CLASS PLACEMENT</span>
              <h2 id="kg-assignment-heading">KG-A assignment</h2>
              <p>Review the primary teacher and confirm any roster changes before applying them.</p>
            </div>
            <span className={`kg-class__assignment-state${data?.assignmentStatus === 'assigned' ? ' kg-class__assignment-state--ready' : ''}`}>
              {data?.assignmentStatus === 'assigned' ? 'Assigned' : data?.assignmentStatus === 'teacher_unavailable' ? 'Needs attention' : data ? 'Pending confirmation' : error ? 'Unavailable' : 'Loading'}
            </span>
          </header>
          <div className="kg-class__assignment-summary">
            <span className="kg-class__assignment-summary-icon"><ShieldCheck size={17} aria-hidden="true" /></span>
            <p>
              {!data
                ? 'Loading the current KG-A assignment…'
                : data.assignmentStatus === 'assigned'
                  ? `Assigned to ${data.primaryTeacher?.name} (${data.primaryTeacher?.email}).`
                  : data.assignmentStatus === 'teacher_unavailable'
                    ? 'The recorded KG-A primary teacher is unavailable. Confirm an active dedicated teacher to restore access.'
                    : 'Pending confirmation: no active KG-A primary teacher has been confirmed.'}
            </p>
          </div>
          {data?.migrationRecovery && <div className="kg-class__migration-alert" role="alert">
            <AlertTriangle size={18} aria-hidden="true" />
            <p>
              An interrupted migration is safely pending: {data.migrationRecovery.completedCount} of {data.migrationRecovery.plannedCount} students committed;
              {' '}{data.migrationRecovery.pendingCount} remain pending. Preview and apply the selected plan to resume.
            </p>
          </div>}
          <p className="kg-class__section-copy">Preview the exact roster changes first. Unassigned students and students assigned to a previous official KG teacher are transferred automatically. Other teacher assignments are preserved unless you explicitly authorize reassignment.</p>
          <form onSubmit={assign} className="kg-class__form">
            <label className="kg-class__field">
              <span>Active dedicated KG teachers</span>
              <select value={teacherId} onChange={(event) => { setTeacherId(event.target.value); invalidatedPreview() }} required>
                <option value="">Select teacher</option>
                {activeTeachers.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.name} — {teacher.email}</option>)}
              </select>
            </label>
            <label className="kg-class__consent">
              <input
                type="checkbox"
                checked={reassignAssignedStudents}
                onChange={(event) => { setReassignAssignedStudents(event.target.checked); invalidatedPreview() }}
              />
              <span>I explicitly authorize reassigning KG-A students currently assigned to other teachers in this school. This changes their teacherId and removes those teachers&apos; roster access.</span>
            </label>
            <div className="kg-class__form-actions">
              <button type="button" className="kg-class__button kg-class__button--secondary" disabled={busy || !teacherId} onClick={() => void previewRoster()}>
                {busy ? <LoaderCircle size={17} className="kg-class__spinner" aria-hidden="true" /> : <ShieldCheck size={17} aria-hidden="true" />}
                {busy ? 'Working…' : 'Preview roster changes'}
              </button>
              <button type="submit" className="kg-class__button kg-class__button--primary" disabled={busy || !teacherId || !preview}>
                {busy ? <LoaderCircle size={17} className="kg-class__spinner" aria-hidden="true" /> : <CheckCircle2 size={17} aria-hidden="true" />}
                {busy ? 'Applying…' : 'Apply assignment and roster migration'}
                {!busy ? <ArrowRight size={15} aria-hidden="true" /> : null}
              </button>
            </div>
          </form>
          {data && !activeTeachers.length && <p className="kg-class__empty-note" role="status">No active dedicated KG teacher is available. Invite one below and wait for activation.</p>}
          {preview && <div className="kg-class__preview" role="region" aria-label="KG-A roster migration preview">
            <header className="kg-class__preview-heading">
              <div>
                <span className="kg-class__eyebrow">REVIEW BEFORE APPLYING</span>
                <h3>Preview for {activeTeachers.find((teacher) => teacher.id === preview.targetTeacherId)?.name}</h3>
              </div>
              <span className="kg-class__badge kg-class__badge--ready"><CheckCircle2 size={14} aria-hidden="true" /> Preview ready</span>
            </header>
            <p className="kg-class__preview-summary">
              Total KG-A students: {preview.totalStudents} · Already assigned: {preview.alreadyAssignedCount} ·
              Unassigned: {preview.unassignedCount} · Assigned elsewhere: {preview.assignedElsewhereCount} ·
              Invalid records: {preview.invalidRecordCount} · Planned changes: {preview.plannedCount}
            </p>
            {preview.plannedStudents.length > 0 && <div className="kg-class__table-wrap">
              <h4>Students that will be assigned</h4>
              <table className="kg-class__table">
                <thead><tr><th scope="col">Student</th><th scope="col">Roll number</th><th scope="col">Current teacher</th></tr></thead>
                <tbody>{preview.plannedStudents.map((student) => <tr key={student.id}>
                  <td>{student.fullName}</td><td>{student.rollNumber}</td><td>{student.teacherName || 'Unassigned'}</td>
                </tr>)}</tbody>
              </table>
            </div>}
            {preview.assignedElsewhereStudents.length > 0 && <div className="kg-class__table-wrap">
              <h4>Currently assigned to another teacher</h4>
              <p>{reassignAssignedStudents
                ? 'These students will be reassigned to the selected KG-A teacher.'
                : 'These assignments will remain unchanged unless you authorize reassignment.'}</p>
              <table className="kg-class__table">
                <thead><tr><th scope="col">Student</th><th scope="col">Roll number</th><th scope="col">Current teacher</th><th scope="col">Action</th></tr></thead>
                <tbody>{preview.assignedElsewhereStudents.map((student) => <tr key={student.id}>
                  <td>{student.fullName}</td><td>{student.rollNumber}</td><td>{student.teacherName || 'Unknown teacher'}</td>
                  <td>{reassignAssignedStudents ? 'Reassign' : 'Leave unchanged'}</td>
                </tr>)}</tbody>
              </table>
            </div>}
            {preview.invalidRecords.length > 0 && <div className="kg-class__invalid-records" role="alert">
              <h4>Invalid records excluded from this operation</h4>
              <ul>{preview.invalidRecords.map((record) => <li key={record.id}>
                {record.fullName} (roll {record.rollNumber}): {record.reason}
              </li>)}</ul>
            </div>}
          </div>}
        </section>

        <section className="kg-class__panel kg-class__panel--invite" aria-labelledby="kg-invite-heading">
          <header className="kg-class__section-heading">
            <span className="kg-class__section-icon kg-class__section-icon--teal"><MailPlus size={19} aria-hidden="true" /></span>
            <div>
              <span className="kg-class__eyebrow">GROW YOUR TEACHING TEAM</span>
              <h2 id="kg-invite-heading">Invite a dedicated KG teacher</h2>
              <p>Send a secure one-time setup link to an official school email.</p>
            </div>
          </header>
          <form onSubmit={invite} className="kg-class__invite-form">
            <label className="kg-class__field">
              <span>Full name</span>
              <input required minLength={2} maxLength={100} value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" />
            </label>
            <label className="kg-class__field">
              <span>Official email</span>
              <input required type="email" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" />
            </label>
            <button type="submit" className="kg-class__button kg-class__button--primary" disabled={busy}>
              {busy ? <LoaderCircle size={17} className="kg-class__spinner" aria-hidden="true" /> : <MailPlus size={17} aria-hidden="true" />}
              {busy ? 'Sending invitation…' : 'Send setup invitation'}
            </button>
          </form>
          <p className="kg-class__helper"><ShieldCheck size={15} aria-hidden="true" /> The teacher sets their own password through a one-time link that expires after 24 hours. No password is created or shown here.</p>
        </section>

        <section className="kg-class__panel kg-class__panel--roster" aria-labelledby="kg-roster-heading">
          <header className="kg-class__section-heading kg-class__section-heading--roster">
            <span className="kg-class__section-icon kg-class__section-icon--violet"><Users size={19} aria-hidden="true" /></span>
            <div>
              <span className="kg-class__eyebrow">STUDENT DIRECTORY</span>
              <h2 id="kg-roster-heading">KG-A roster</h2>
              <p>Students and current teacher assignments recorded for this class.</p>
            </div>
            <span className="kg-class__roster-count">{data?.studentCount ?? '—'} <small>students</small></span>
          </header>
          <div className="kg-class__roster-toolbar">
            <span><Users size={15} aria-hidden="true" /> {data ? `${data.studentCount} students` : 'Loading roster'}</span>
            <button type="button" className="kg-class__button kg-class__button--utility" disabled={busy} onClick={() => void reconcileAudits()}>
              <ShieldCheck size={16} aria-hidden="true" /> Repair assignment audit history
            </button>
          </div>
          {data?.students.length ? <div className="kg-class__table-wrap">
            <table className="kg-class__table kg-class__table--roster">
              <thead><tr><th scope="col">Student</th><th scope="col">Roll number</th><th scope="col">Assigned teacher</th><th scope="col">Status</th></tr></thead>
              <tbody>{data.students.map((student) => (
                <tr key={student.id}>
                  <td><span className="kg-class__student-name">{student.fullName}</span></td>
                  <td>{student.rollNumber}</td>
                  <td>{student.teacherName || 'Unassigned'}</td>
                  <td><span className={`kg-class__student-status${student.status === 'active' ? ' kg-class__student-status--active' : ''}`}>{student.status}</span></td>
                </tr>
              ))}</tbody>
            </table>
          </div> : (
            <div className="kg-class__empty-state" role="status">
              <span className="kg-class__empty-icon"><Users size={19} aria-hidden="true" /></span>
              <p>{data ? 'No students are currently recorded in KG-A.' : 'Loading KG-A roster…'}</p>
            </div>
          )}
          {data?.invalidRecords.length ? <div className="kg-class__invalid-records kg-class__invalid-records--roster" role="alert">
            <strong>{data.invalidRecordCount} Grade 0 record(s) need review; they are not treated as KG-A students.</strong>
            <ul>{data.invalidRecords.map((record) => <li key={record.id}>
              {record.fullName} (roll {record.rollNumber}): {record.reason}
            </li>)}</ul>
          </div> : null}
          {data?.history.length ? <details className="kg-class__history">
            <summary><ShieldCheck size={16} aria-hidden="true" /> Recent assignment history <ArrowRight size={15} aria-hidden="true" /></summary>
            <ul>{data.history.map((event) => <li key={event.id}>
              <span>{event.action.replace(/_/g, ' ')}</span>
              <time dateTime={event.createdAt}>{new Date(event.createdAt).toLocaleString()}</time>
            </li>)}</ul>
          </details> : null}
        </section>
      </main>
    </SchoolShell>
  )
}
