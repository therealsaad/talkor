'use client'

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { Mail, Phone, Plus, Search, ShieldCheck, UserRoundCheck, Users, X } from 'lucide-react'
import { SchoolShell } from '@/components/school/school-shell'
import { useAuth } from '@/components/auth/auth-provider'
import { schoolService, type TeacherListItem } from '@/services/school-service'
import { curriculumService, type CurriculumClass } from '@/services/curriculum-service'
import './teachers.css'

type Teacher = TeacherListItem
type Assignment = { classId: string; grade?: number; sectionName?: string; division?: 'A' | 'B' | 'C' | 'D' }

type StatusFilter = 'all' | Teacher['status']

const initialForm = { name: '', email: '', contactNumber: '' }

export default function TeachersPage() {
  const { role } = useAuth()
  const [items, setItems] = useState<Teacher[]>([])
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [deliveryError, setDeliveryError] = useState('')
  const [form, setForm] = useState(initialForm)
  const [classes, setClasses] = useState<CurriculumClass[]>([])
  const [classesLoading, setClassesLoading] = useState(true)
  const [classesError, setClassesError] = useState('')
  const [editingAssignment, setEditingAssignment] = useState<Teacher | null>(null)
  const [kg, setKg] = useState(false)
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [formError, setFormError] = useState('')
  const original = items.find(item => item.id === editingAssignment?.id)
  const accessChanged = editingAssignment && editingAssignment.status !== 'pending' && original?.status !== editingAssignment.status
  const editBlocked = saving || (!assignments.length && (!accessChanged || !!original?.assignedClasses?.length))

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setItems(await schoolService.listTeachers())
    } catch (reason) {
      console.error('Failed to load teachers', reason)
      setError("We couldn't load teachers. Please try again.")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  useEffect(() => {
    let active = true
    setClassesLoading(true)
    curriculumService.getClasses()
      .then((items) => {
      if (active) setClasses(items.sort((a, b) => a.grade - b.grade))
      })
      .catch((reason) => {
        console.error('Failed to load classes', reason)
        if (active) setClassesError("We couldn't load available classes. Teacher assignment is unavailable.")
      })
      .finally(() => {
        if (active) setClassesLoading(false)
      })
    return () => { active = false }
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    if ((!kg && !assignments.length) || form.name.trim().length < 2 || !form.contactNumber.trim()) {
      setFormError('Enter a name, contact number and at least one class.')
      return
    }
    setFormError('')
    setSaving(true)
    setError('')
    setMessage('')
    try {
      const contact = {
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        contactNumber: form.contactNumber.trim(),
      }
      if (kg) await schoolService.inviteKGTeacher(contact)
      else await schoolService.inviteTeacher({ ...contact, assignedClasses: assignments })
      clearFilters()
      setOpen(false)
      setForm(initialForm)
      setMessage(kg ? 'Invitation accepted by the mail server. After activation, confirm the primary teacher in KG management.' :
        'Invitation accepted by the mail server. The setup link expires in 24 hours.')
      await load()
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : 'Invitation failed. Please try again.')
      await load()
    } finally {
      setSaving(false)
    }
  }

  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase()
    return items.filter((teacher) => {
      const matchesQuery = !needle || `${teacher.name} ${teacher.email}`.toLocaleLowerCase().includes(needle)
      return matchesQuery && (statusFilter === 'all' || teacher.status === statusFilter)
    })
  }, [items, query, statusFilter])

  const activeCount = items.filter((teacher) => teacher.status === 'active').length
  const pendingCount = items.filter((teacher) => teacher.status === 'pending').length
  const suspendedCount = items.filter((teacher) => teacher.status === 'suspended').length
  const hasFilters = query.trim().length > 0 || statusFilter !== 'all'
  const canAddTeacher = role === 'SCHOOL_ADMIN'

  function clearFilters() {
    setQuery('')
    setStatusFilter('all')
  }

  function classPicker() {
    return <fieldset className="school-teacher-modal-field" disabled={saving}>
      <legend>Classes and divisions</legend>
      <small>Leave divisions empty for the whole class. KG-A requires a dedicated teacher.</small>
      {classesLoading ? <small>Loading classes...</small> : null}
      {classesError && <small role="alert">{classesError}</small>}
      <div className="school-teachers__class-picker">
        {!editingAssignment && <label className={'school-teachers__class-option' + (kg ? ' is-selected' : '')}>
          <input type="checkbox" checked={kg} disabled={!!assignments.length} onChange={e => setKg(e.target.checked)}/>
          KG-A
        </label>}
        {Array.from({length:10}, (_, index) => {
          const grade = index + 1
          const id = classes.find(item => item.grade === grade)?.id
          const checked = assignments.some(a => a.classId === id || (!id && a.classId === '' && a.grade === grade))
          return <label key={grade} className={'school-teachers__class-option' + (checked ? ' is-selected' : '')}>
            <input type="checkbox" checked={checked} disabled={kg}
              onChange={() => setAssignments(checked
                ? assignments.filter(a => id ? a.classId !== id : a.grade !== grade)
                : [...assignments, id ? {classId:id} : {classId:'', grade} as Assignment])}/>
            Class {grade}
          </label>
        })}
      </div>
      {!classesLoading && !kg && <small>All classes can be assigned; curriculum publication does not affect enrollment access.</small>}
      {kg && <small>After activation, confirm this teacher in KG management before enrolling learners.</small>}
      {kg && <div className="school-teachers__division-row">
        <span>KG</span>
        <div className="school-teachers__divisions">
          <div className="school-teachers__division-buttons" role="group" aria-label="KG-A division">
            <button type="button" className="is-selected">KG-A</button>
          </div>
        </div>
      </div>}
      {Array.from({length:10}, (_, index) => {
        const grade = index + 1
        return { id: classes.find(item => item.grade === grade)?.id || '', grade }
      }).map(({ id, grade }) => {
        const selected = assignments.filter(a => id ? a.classId === id : a.grade === grade)
        if (!selected.length) return null
        return <div key={id} className="school-teachers__division-row">
          <span>Class {grade}</span>
          {selected.map((a, i) => <div key={i} className="school-teachers__divisions">
              {a.sectionName && <span>Section {a.sectionName}</span>}
              <div className="school-teachers__division-buttons" role="group" aria-label={'Class ' + grade + ' division'}>
                <button type="button" className={!a.division ? 'is-selected' : ''} onClick={() =>
                  setAssignments(assignments.map(row => row === a ? { ...row, division: undefined } : row))}>All</button>
                {(['A','B','C','D'] as const).map(d => (
                  <button
                    type="button"
                    key={d}
                    className={a.division === d ? 'is-selected' : ''}
                    disabled={selected.some(row => row !== a && row.division === d)}
                    onClick={() => setAssignments(assignments.map(row => row === a ? { ...row, division: d } : row))}
                  >{d}</button>
                ))}
              </div>
              {selected.length > 1 && <button type="button" className="school-teachers__remove-division" onClick={() => setAssignments(assignments.filter(row => row !== a))}>Remove</button>}
            </div>)}
            {selected.length > 0 && selected.length < 4 && selected.every(a => a.division && !a.sectionName) &&
              <button className="school-teachers__edit-assignment" type="button" onClick={() => {
                const division = (['A','B','C','D'] as const).find(d => !selected.some(a => a.division === d))
                if (division) setAssignments([...assignments, id ? { classId: id, division } : { classId: '', grade, division }])
              }}>Add division</button>}
          </div>
      })}
    </fieldset>
  }

  function assignmentLabel(assignment: { grade?: number; className?: string; sectionName?: string; division?: string }) {
    const grade = assignment.grade === 0 ? 'KG' : assignment.grade !== undefined ? `Class ${assignment.grade}` : ''
    const section = assignment.sectionName ? ` — Section ${assignment.sectionName}` : ''
    const name = assignment.grade !== 0 && assignment.className && assignment.className.toLowerCase() !== grade.toLowerCase() ? ` · ${assignment.className}` : ''
    if (assignment.grade === 0) return 'KG-A'
    return grade + name + section + (assignment.division ? ' / ' + assignment.division : '')
  }

  return (
    <SchoolShell title="Teachers" subtitle="Manage the teacher accounts connected to your school.">
      <main className="school-teachers" aria-label="Teacher management">
        <section className="school-teachers__stats" aria-label="Teacher account summary">
          <Stat icon={<Users size={18} />} label="Total teachers" value={items.length} />
          <Stat icon={<UserRoundCheck size={18} />} label="Active" value={activeCount} tone="active" />
          <Stat icon={<Mail size={18} />} label="Pending setup" value={pendingCount} />
          <Stat icon={<ShieldCheck size={18} />} label="Suspended" value={suspendedCount} tone="suspended" />
        </section>

        {deliveryError && <p role="alert" className="school-teachers__error">{deliveryError}</p>}
        {message ? <section role="status" style={{ padding: 14, borderRadius: 12, background: '#ecfdf5', color: '#166534' }}>{message}</section> : null}
        {error ? (
          <section className="school-teachers__error" role="alert">
            <p>{error}</p>
            {!open ? (
              <button type="button" onClick={() => void load()} disabled={loading}>
                {loading ? 'Retrying…' : 'Try again'}
              </button>
            ) : null}
          </section>
        ) : null}

        <section className="school-teachers__panel" aria-labelledby="school-teachers-list-heading">
          <header className="school-teachers__panel-header">
            <div className="school-teachers__panel-title">
              <h2 id="school-teachers-list-heading">Teacher directory</h2>
              {!loading && !error ? (
                <span className="school-teachers__result-count">
                  {filtered.length} of {items.length}
                </span>
              ) : null}
            </div>

            {canAddTeacher ? (
              <button
                className="school-teachers__add-button"
                type="button"
                disabled={saving}
                onClick={() => { setFormError(''); setForm(initialForm); setKg(false); setDeliveryError(''); setAssignments([]); setMessage(''); setOpen(true) }}
              >
                <Plus size={17} aria-hidden="true" />
                Invite teacher
              </button>
            ) : null}
            <div className="school-teachers__filters" aria-label="Filter teachers">
              <label className="school-teachers__search">
                <Search size={17} aria-hidden="true" />
                <span className="school-visually-hidden">Search teachers by name or email</span>
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search name or email"
                  autoComplete="off"
                />
                {query ? (
                  <button type="button" aria-label="Clear search" onClick={() => setQuery('')}>
                    <X size={15} aria-hidden="true" />
                  </button>
                ) : null}
              </label>

              <label className="school-teachers__status-filter">
                <span className="school-visually-hidden">Filter by teacher status</span>
                <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}>
                  <option value="all">All statuses</option>
                  <option value="active">Active</option>
                  <option value="pending">Pending setup</option>
                  <option value="suspended">Suspended</option>
                </select>
              </label>

              {hasFilters ? (
                <button className="school-teachers__clear-button" type="button" onClick={clearFilters}>
                  Clear filters
                </button>
              ) : null}
            </div>
          </header>

          {loading ? (
            <div className="school-teachers__loading" role="status" aria-busy="true">
              <span className="school-teachers__spinner" aria-hidden="true" />
              Loading teachers…
            </div>
          ) : error ? (
            <div className="school-teachers__empty" role="status">
              Teacher accounts are unavailable until the list can be loaded.
            </div>
          ) : filtered.length ? (
            <ul className="school-teachers__list" aria-label="Teacher accounts">
              {filtered.map((teacher) => (
                <li className="school-teachers__row" key={teacher.id}>
                  <span className="school-teachers__avatar" aria-hidden="true">
                    {teacher.name?.trim().slice(0, 1).toLocaleUpperCase() || <Users size={18} />}
                  </span>
                  <div className="school-teachers__identity">
                    <strong>{teacher.name?.trim() || 'Name unavailable'}</strong>
                    <span className="school-teachers__email">
                      <Mail size={13} aria-hidden="true" />
                      {teacher.email}
                    </span>
                    {teacher.contactNumber ? (
                      <span className="school-teachers__email">
                        <Phone size={13} aria-hidden="true" />
                        {teacher.contactNumber}
                      </span>
                    ) : null}
                  </div>
                  <span className="school-teachers__assignment">
                    <span>Assigned classes</span>
                    {(teacher.assignedClasses?.length
                      ? teacher.assignedClasses
                      : teacher.assignedClassName
                        ? [{ grade: teacher.assignedGrade, className: teacher.assignedClassName }]
                        : []
                    ).length ? (
                      <span className="school-teachers__assignment-chips">
                        {(teacher.assignedClasses?.length
                          ? teacher.assignedClasses
                          : [{ grade: teacher.assignedGrade, className: teacher.assignedClassName }]
                        ).map((assignment, index) => (
                          <strong key={`${assignment.classId || 'legacy'}-${index}`}>{assignmentLabel(assignment)}</strong>
                        ))}
                      </span>
                    ) : <strong>Not assigned</strong>}
                  </span>
                  <div className="school-teachers__actions">
                  {canAddTeacher && teacher.teacherScope === 'KG_A' && <Link className="school-teachers__edit-assignment" href="/school/kg-management">Manage KG-A</Link>}
                  {canAddTeacher && teacher.teacherScope !== 'KG_A' ? (
                    <button
                      type="button"
                      className="school-teachers__edit-assignment"
                      disabled={saving}
                      onClick={() => {
                        setFormError('')
                        setMessage('')
                        setEditingAssignment(teacher)
                        setAssignments(teacher.assignedClasses?.length
                          ? teacher.assignedClasses.flatMap(({classId, division, sectionName}) => classId ? [{classId, division, sectionName}] : [])
                          : teacher.assignedClassId ? [{classId:teacher.assignedClassId}] : [])
                      }}
                    >
                      Edit access
                    </button>
                  ) : null}
                  {canAddTeacher && teacher.status === 'pending' && (
                    <button type="button" className="school-teachers__edit-assignment" disabled={saving}
                      onClick={async () => {
                        setMessage('')
                        setDeliveryError('')
                        setSaving(true)
                        try {
                          if (teacher.teacherScope === 'KG_A') await schoolService.inviteKGTeacher({name:teacher.name,email:teacher.email})
                          else await schoolService.resendTeacherInvitation(teacher)
                          setMessage('Mail server accepted a new invitation. The previous link has expired.')
                        } catch (reason) {
                          setDeliveryError(reason instanceof Error ? reason.message : 'Could not resend the invitation.')
                        } finally {
                          setSaving(false)
                        }
                      }}>Resend invitation</button>
                  )}
                  </div>
                  <span className={`school-teachers__status school-teachers__status--${teacher.status}`}>
                    <span aria-hidden="true" />
                    {teacher.status}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="school-teachers__empty" role="status">
              <span className="school-teachers__empty-icon" aria-hidden="true"><Users size={20} /></span>
              <strong>{items.length === 0 ? 'No teachers added yet' : 'No matching teachers'}</strong>
              <p>
                {items.length === 0
                  ? 'Invite a teacher to give them a Talkora account for your school.'
                  : 'Try another name or email, or adjust the status filter.'}
              </p>
              {hasFilters ? (
                <button type="button" onClick={clearFilters}>Clear search and filters</button>
              ) : null}
            </div>
          )}
        </section>
      </main>

      {open && canAddTeacher ? (
        <div
          className="school-teacher-modal-overlay"
          onMouseDown={(event) => {
            if (event.currentTarget === event.target && !saving) setOpen(false)
          }}
        >
          <form
            className="school-teacher-modal-form"
            onSubmit={submit}
            role="dialog"
            aria-modal="true"
            aria-labelledby="school-teacher-modal-heading"
          >
            <div className="school-teacher-modal-header">
              <div>
                <span className="school-teachers__eyebrow">SCHOOL TEAM</span>
                <h2 id="school-teacher-modal-heading">Invite a teacher</h2>
                <p>The teacher will receive a one-time email link and set their own password.</p>
              </div>
              <button
                className="school-teacher-modal-close"
                type="button"
                aria-label="Close invite teacher dialog"
                disabled={saving}
                onClick={() => setOpen(false)}
              >
                <X size={19} aria-hidden="true" />
              </button>
            </div>

            <label className="school-teacher-modal-field">
              <span>Full name</span>
              <input
                required
                maxLength={100}
                type="text"
                autoComplete="name"
                value={form.name}
                onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
              />
            </label>
            <label className="school-teacher-modal-field">
              <span>Email address</span>
              <input
                required
                maxLength={254}
                type="email"
                autoComplete="email"
                value={form.email}
                onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
              />
            </label>
            <label className="school-teacher-modal-field">
              <span>Contact number</span>
              <input
                required
                maxLength={30}
                type="tel"
                autoComplete="tel"
                value={form.contactNumber}
                onChange={(event) => setForm((current) => ({ ...current, contactNumber: event.target.value }))}
                placeholder="e.g. +91 98765 43210"
              />
            </label>
            {classPicker()}
            {formError && <p role="alert" className="school-teachers__error">{formError}</p>}
            <div className="school-teacher-modal-actions">
              <button className="school-teacher-modal-cancel" type="button" disabled={saving} onClick={() => setOpen(false)}>
                Cancel
              </button>
              <button className="school-teacher-modal-submit" type="submit" disabled={saving || (!kg && (!assignments.length || classesLoading || !!classesError))}>
                {saving ? 'Sending…' : 'Send Invite'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
      {editingAssignment && canAddTeacher ? (
        <div
          className="school-teacher-modal-overlay"
          onMouseDown={(event) => {
            if (event.currentTarget === event.target && !saving) setEditingAssignment(null)
          }}
        >
          <form
            className="school-teacher-modal-form"
            role="dialog"
            aria-modal="true"
            aria-labelledby="school-teacher-edit-heading"
            onSubmit={async (event) => {
              event.preventDefault()
              if (editBlocked) return
              setFormError('')
              setSaving(true)
              setError('')
              try {
                await schoolService.updateTeacher(editingAssignment.id, {
                  name: editingAssignment.name,
                  email: editingAssignment.email,
                  contactNumber: editingAssignment.contactNumber,
                  ...(assignments.length ? { assignedClasses: assignments } : {}),
                  ...(accessChanged && editingAssignment.status !== 'pending' ? { status: editingAssignment.status } : {}),
                })
                setEditingAssignment(null)
                setMessage('Teacher access updated.')
                await load()
              } catch (reason) {
                setFormError(reason instanceof Error ? reason.message : 'The class assignment could not be changed.')
              } finally {
                setSaving(false)
              }
            }}
          >
            <div className="school-teacher-modal-header">
              <div>
                <span className="school-teachers__eyebrow">CLASS ASSIGNMENT</span>
                <h2 id="school-teacher-edit-heading">Edit {editingAssignment.name}</h2>
                <p>Review access and class assignments.</p>
              </div>
              <button
                className="school-teacher-modal-close"
                type="button"
                aria-label="Close edit class dialog"
                disabled={saving}
                onClick={() => setEditingAssignment(null)}
              >
                <X size={19} aria-hidden="true" />
              </button>
            </div>
            <label className="school-teacher-modal-field">
              <span>Contact number</span>
              <input
                maxLength={30}
                type="tel"
                autoComplete="tel"
                value={editingAssignment.contactNumber || ''}
                onChange={(event) => setEditingAssignment((current) => current ? {
                  ...current,
                  contactNumber: event.target.value,
                } : current)}
              />
            </label>
            <label className="school-teacher-modal-field">
              <span>Full name</span>
              <input
                required
                maxLength={100}
                type="text"
                value={editingAssignment.name}
                onChange={(event) => setEditingAssignment((current) => current ? {...current, name:event.target.value} : current)}
              />
            </label>
            <label className="school-teacher-modal-field">
              <span>Email address</span>
              <input
                required
                maxLength={254}
                type="email"
                value={editingAssignment.email}
                onChange={(event) => setEditingAssignment((current) => current ? {...current, email:event.target.value} : current)}
              />
            </label>
            {editingAssignment.status !== 'pending' && <label className="school-teacher-modal-field">Account access
              <select value={editingAssignment.status} onChange={e => setEditingAssignment({...editingAssignment, status:e.target.value as Teacher['status']})}>
                <option value="active">Active</option><option value="suspended">Suspended</option>
              </select>
            </label>}
            {classPicker()}
            {formError && <p role="alert" className="school-teachers__error">{formError}</p>}
            <div className="school-teacher-modal-actions">
              <button className="school-teacher-modal-cancel" type="button" disabled={saving} onClick={() => setEditingAssignment(null)}>Cancel</button>
              <button className="school-teacher-modal-submit" type="submit" disabled={editBlocked}>
                {saving ? 'Saving…' : 'Save assignment'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </SchoolShell>
  )
}

function Stat({ icon, label, value, tone = 'default' }: { icon: React.ReactNode; label: string; value: number; tone?: 'default' | 'active' | 'suspended' }) {
  return (
    <article className={`school-teachers__stat school-teachers__stat--${tone}`}>
      <span className="school-teachers__stat-icon" aria-hidden="true">{icon}</span>
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
      </div>
    </article>
  )
}
