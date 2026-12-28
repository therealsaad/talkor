'use client'

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, Pencil, Plus, Trash2 } from 'lucide-react'
import Link from 'next/link'
import { SchoolShell } from '@/components/school/school-shell'
import { PortalDialog } from '@/components/portal/portal-dialog'
import { classroomSelectionKey, parseClassroomSelectionKey } from '@/lib/classroom-selection'
import {
  teacherPortalService,
  type TeacherCalendar,
  type TeacherCurriculum,
  type TeacherTeachingPlan,
} from '@/services/teacher-portal-service'
import styles from '../teacher-portal.module.css'

type PlanForm = {
  classId: string
  division: 'A' | 'B' | 'C' | 'D' | ''
  sectionName: string
  levelId: string
  lessonId: string
  periodId: string
  title: string
  objective: string
  notes: string
  plannedAt: string
  durationMinutes: number
  status: 'draft' | 'scheduled'
}

type CalendarView = 'day' | 'week' | 'month'

function localDateTimeValue(date: Date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 16)
}

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function calendarDays(month: Date) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1)
  const start = new Date(first)
  start.setDate(first.getDate() - first.getDay())
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start)
    date.setDate(start.getDate() + index)
    return date
  })
}

function defaultPlanForm(classId = '', division: PlanForm['division'] = '', sectionName = ''): PlanForm {
  const nextHour = new Date()
  nextHour.setMinutes(0, 0, 0)
  nextHour.setHours(nextHour.getHours() + 1)
  return {
    classId,
    division,
    sectionName,
    levelId: '',
    lessonId: '',
    periodId: '',
    title: '',
    objective: '',
    notes: '',
    plannedAt: localDateTimeValue(nextHour),
    durationMinutes: 30,
    status: 'scheduled',
  }
}

export default function TeachingPlannerPage() {
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1))
  const [selectedDate, setSelectedDate] = useState(() => dateKey(new Date()))
  const [calendarView, setCalendarView] = useState<CalendarView>('month')
  const [classFilter, setClassFilter] = useState('')
  const [planStatus, setPlanStatus] = useState<TeacherTeachingPlan['status'] | 'all'>('all')
  const [calendar, setCalendar] = useState<TeacherCalendar | null>(null)
  const [periodId, setPeriodId] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<TeacherTeachingPlan | null>(null)
  const [form, setForm] = useState<PlanForm>(() => defaultPlanForm())
  const [curriculum, setCurriculum] = useState<TeacherCurriculum | null>(null)
  const [curriculumLoading, setCurriculumLoading] = useState(false)

  const days = useMemo(() => {
    if (calendarView === 'month') return calendarDays(month)
    const selected = new Date(`${selectedDate}T12:00:00`)
    if (calendarView === 'day') return [selected]
    const start = new Date(selected)
    start.setDate(selected.getDate() - selected.getDay())
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(start)
      date.setDate(start.getDate() + index)
      return date
    })
  }, [calendarView, month, selectedDate])
  const range = useMemo(() => ({
    from: new Date(days[0].getFullYear(), days[0].getMonth(), days[0].getDate()).toISOString(),
    to: new Date(days[days.length - 1].getFullYear(), days[days.length - 1].getMonth(), days[days.length - 1].getDate(), 23, 59, 59, 999).toISOString(),
  }), [days])

  const loadCalendar = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setCalendar(await teacherPortalService.getCalendar(
        range.from,
        range.to,
        periodId || undefined,
        planStatus === 'all' ? undefined : planStatus,
      ))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Your teaching calendar could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [periodId, planStatus, range])

  useEffect(() => { void loadCalendar() }, [loadCalendar])

  useEffect(() => {
    if (!dialogOpen || editing || !form.classId) {
      setCurriculum(null)
      return
    }
    let active = true
    setCurriculumLoading(true)
    void teacherPortalService.getCurriculum(form.classId, form.division || undefined)
      .then((items) => { if (active) setCurriculum(items[0] || null) })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Published lessons could not be loaded.') })
      .finally(() => { if (active) setCurriculumLoading(false) })
    return () => { active = false }
  }, [dialogOpen, editing, form.classId, form.division])

  const selectedClassroom = calendar?.classrooms.find((classroom) =>
    classroom.classId === form.classId &&
      classroom.division === (form.division || null) &&
      classroom.sectionName === (form.sectionName || null),
  ) || calendar?.classrooms.find((classroom) =>
    classroom.classId === form.classId &&
      classroom.division === (form.division || null) &&
      !classroom.sectionName,
  )
  const selectedLevel = curriculum?.levels.find((level) => level.id === form.levelId)
  const selectedDay = new Date(`${selectedDate}T12:00:00`)
  const classroomFilters = (calendar?.classrooms || []).flatMap((classroom) => {
    const label = `${classroom.grade === 0 ? 'Kindergarten' : `Grade ${classroom.grade}`} · ${classroom.className}${classroom.division ? ` · Division ${classroom.division}` : ''}`
    if (classroom.sectionName) return [{ value: classroomSelectionKey(classroom), label: `${label} · ${classroom.sectionName}` }]
    return [
      { value: classroomSelectionKey({ ...classroom, sectionName: null }), label: `${label} · All sections` },
      ...classroom.sectionOptions.map((section) => ({
        value: classroomSelectionKey({ ...classroom, sectionName: section }),
        label: `${label} · ${section}`,
      })),
    ]
  })

  function openCreate() {
    setEditing(null)
    setError('')
    setSuccess('')
    const firstClassroom = calendar?.classrooms[0]
    setForm(defaultPlanForm(
      firstClassroom?.classId || '',
      firstClassroom?.division || '',
      firstClassroom?.sectionName || '',
    ))
    setDialogOpen(true)
  }

  function moveCalendar(direction: -1 | 1) {
    const selected = new Date(`${selectedDate}T12:00:00`)
    if (calendarView === 'month') {
      const nextMonth = new Date(month.getFullYear(), month.getMonth() + direction, 1)
      setMonth(nextMonth)
      setSelectedDate(dateKey(new Date(nextMonth.getFullYear(), nextMonth.getMonth(), 1)))
      return
    }
    selected.setDate(selected.getDate() + direction * (calendarView === 'week' ? 7 : 1))
    setSelectedDate(dateKey(selected))
    setMonth(new Date(selected.getFullYear(), selected.getMonth(), 1))
  }

  async function markPlanCompleted(plan: TeacherTeachingPlan) {
    if (saving) return
    setSaving(true)
    setError('')
    setSuccess('')
    try {
      await teacherPortalService.updatePlan(plan.id, { status: 'completed' })
      setSuccess('Plan marked completed. This does not report lesson delivery.')
      await loadCalendar()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The plan could not be marked completed.')
    } finally {
      setSaving(false)
    }
  }

  function openEdit(plan: TeacherTeachingPlan) {
    setEditing(plan)
    setError('')
    setSuccess('')
    setForm({
      classId: plan.classId,
      division: plan.division || '',
      sectionName: plan.sectionName || '',
      levelId: plan.levelId || '',
      lessonId: plan.lessonId || '',
      periodId: plan.periodId || '',
      title: plan.title,
      objective: plan.objective,
      notes: plan.notes,
      plannedAt: localDateTimeValue(new Date(plan.plannedAt)),
      durationMinutes: plan.durationMinutes,
      status: plan.status === 'draft' ? 'draft' : 'scheduled',
    })
    setDialogOpen(true)
  }

  async function submitPlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || !form.title.trim() || !form.classId) return
    setSaving(true)
    setError('')
    try {
      const plannedAt = new Date(form.plannedAt).toISOString()
      if (editing) {
        await teacherPortalService.updatePlan(editing.id, {
          title: form.title.trim(),
          objective: form.objective.trim(),
          notes: form.notes.trim(),
          plannedAt,
          durationMinutes: form.durationMinutes,
        })
        setSuccess('Teaching plan updated.')
      } else {
        await teacherPortalService.createPlan({
          classId: form.classId,
          ...(form.division ? { division: form.division } : {}),
          ...(form.sectionName ? { sectionName: form.sectionName } : {}),
          ...(form.levelId ? { levelId: form.levelId } : {}),
          ...(form.lessonId ? { lessonId: form.lessonId } : {}),
          ...(form.periodId ? { periodId: form.periodId } : {}),
          title: form.title.trim(),
          objective: form.objective.trim(),
          notes: form.notes.trim(),
          plannedAt,
          durationMinutes: form.durationMinutes,
          status: form.status,
        })
        setSuccess('Teaching plan added to your calendar.')
      }
      setDialogOpen(false)
      await loadCalendar()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The teaching plan could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  async function archivePlan(plan: TeacherTeachingPlan) {
    setError('')
    setSuccess('')
    try {
      await teacherPortalService.updatePlan(plan.id, { status: 'cancelled' })
      setSuccess('Plan archived.')
      await loadCalendar()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The plan could not be archived.')
    }
  }

  async function deleteDraft(plan: TeacherTeachingPlan) {
    setError('')
    setSuccess('')
    try {
      await teacherPortalService.deleteDraft(plan.id)
      setSuccess('Draft deleted.')
      await loadCalendar()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The draft could not be deleted.')
    }
  }

  const entriesForDay = (day: Date) => {
    const key = dateKey(day)
    const classroomFilter = parseClassroomSelectionKey(classFilter)
    const filteredClassId = classroomFilter?.classId
    const filteredDivision = classroomFilter?.division || ''
    const filteredSectionName = classroomFilter?.sectionName || ''
    const plans = (calendar?.plans || []).filter((plan) =>
      dateKey(new Date(plan.plannedAt)) === key &&
      (!classFilter || (plan.classId === filteredClassId &&
        (plan.division || '') === filteredDivision &&
        (!filteredSectionName || !plan.sectionName || plan.sectionName === filteredSectionName))) &&
      (planStatus === 'all' || plan.status === planStatus),
    )
      .map((plan) => ({ id: plan.id, title: plan.title, kind: 'plan' as const, time: new Date(plan.plannedAt) }))
    const events = (calendar?.events || []).filter((event) => {
      if (classFilter) {
        const keyMatches = filteredSectionName
          ? event.classroomKeys.includes(`${filteredClassId}::${filteredSectionName}`)
          : event.classroomKeys.some((classroomKey) => classroomKey.startsWith(`${filteredClassId}::`))
        if (!keyMatches) return false
      }
      const start = new Date(event.startsAt)
      const end = new Date(event.endsAt)
      return start <= new Date(day.getFullYear(), day.getMonth(), day.getDate(), 23, 59, 59, 999) &&
        end >= new Date(day.getFullYear(), day.getMonth(), day.getDate())
    }).map((event) => ({ id: event.id, title: event.title, kind: 'event' as const, time: new Date(event.startsAt) }))
    const milestones = (calendar?.milestones || []).filter((item) =>
      item.targetDate.slice(0, 10) === key &&
      (!classFilter || (item.classId === filteredClassId &&
        (!filteredSectionName || !item.sectionName || item.sectionName === filteredSectionName))),
    )
      .map((item) => ({ id: item.id, title: item.title, kind: 'milestone' as const, time: new Date(`${item.targetDate.slice(0, 10)}T12:00:00`) }))
    return [...plans, ...events, ...milestones].sort((a, b) => a.time.getTime() - b.time.getTime())
  }

  const selectedEntries = entriesForDay(selectedDay)

  return (
    <SchoolShell title="Teaching Planner" subtitle="Plan lessons around your assigned classes, school events, academic periods, and curriculum milestones.">
      <main className={styles.page}>
        {error ? <div className={styles.alert} role="alert">{error}</div> : null}
        {success ? <div className={styles.success} role="status">{success}</div> : null}
        <section className={styles.panel}>
          <div className={styles.toolbar}>
            <div className={styles.actions}>
              <button type="button" className={styles.buttonSecondary} aria-label={`Previous ${calendarView}`} onClick={() => moveCalendar(-1)}><ChevronLeft size={16} /></button>
              <h2 style={{ margin: 0 }}>{calendarView === 'month'
                ? month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
                : calendarView === 'week'
                  ? `${days[0].toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${days[6].toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`
                  : new Date(`${selectedDate}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</h2>
              <button type="button" className={styles.buttonSecondary} aria-label={`Next ${calendarView}`} onClick={() => moveCalendar(1)}><ChevronRight size={16} /></button>
              <div className={styles.tabs} role="group" aria-label="Calendar view">
                {(['day', 'week', 'month'] as const).map((view) => <button
                  type="button"
                  key={view}
                  className={`${styles.tab} ${calendarView === view ? styles.tabActive : ''}`}
                  aria-pressed={calendarView === view}
                  onClick={() => setCalendarView(view)}
                >{view[0].toUpperCase() + view.slice(1)}</button>)}
              </div>
            </div>
            <div className={styles.actions}>
              <label className={styles.label}>Academic period
                <select className={styles.select} value={periodId} onChange={(event) => setPeriodId(event.target.value)}>
                  <option value="">All periods</option>
                  {(calendar?.periods || []).map((period) => <option key={period.id} value={period.id}>{period.academicYear} · {period.label}</option>)}
                </select>
              </label>
              <label className={styles.label}>Classroom
                <select className={styles.select} value={classFilter} onChange={(event) => setClassFilter(event.target.value)}>
                  <option value="">All assigned classrooms</option>
                  {classroomFilters.map((classroom) => <option key={classroom.value} value={classroom.value}>{classroom.label}</option>)}
                </select>
              </label>
              <label className={styles.label}>Plan status
                <select className={styles.select} value={planStatus} onChange={(event) => setPlanStatus(event.target.value as TeacherTeachingPlan['status'] | 'all')}>
                  <option value="all">All plans</option>
                  <option value="draft">Draft</option>
                  <option value="scheduled">Scheduled</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </label>
              <button type="button" className={styles.button} onClick={openCreate}><Plus size={16} /> New lesson plan</button>
            </div>
          </div>
          {!calendar?.classrooms.length && !loading ? (
            <div className={styles.info}>No active classrooms are assigned to your account yet. Ask your school administrator to confirm your assignment.</div>
          ) : null}
          <div className={styles.calendarGrid} aria-label={`${calendarView} teaching calendar`} style={calendarView === 'day' ? { gridTemplateColumns: 'minmax(0, 1fr)' } : undefined}>
            {days.map((day) => {
              const items = entriesForDay(day)
              const key = dateKey(day)
              const isSelected = key === selectedDate
              return <button
                type="button"
                key={key}
                className={styles.calendarDay}
                aria-pressed={isSelected}
                aria-label={`${day.toLocaleDateString()}, ${items.length} scheduled item${items.length === 1 ? '' : 's'}`}
                onClick={() => {
                  setSelectedDate(key)
                  if (day.getMonth() !== month.getMonth() || day.getFullYear() !== month.getFullYear()) {
                    setMonth(new Date(day.getFullYear(), day.getMonth(), 1))
                  }
                }}
                style={{
                  textAlign: 'left',
                  borderTop: isSelected ? '3px solid #168bff' : undefined,
                  background: day.getMonth() === month.getMonth() ? '#fff' : '#f8fbff',
                }}
              >
                <div className={styles.calendarDate}>{day.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })}</div>
                {items.slice(0, 3).map((item) => <span
                  key={`${item.kind}-${item.id}`}
                  className={`${styles.calendarItem} ${item.kind === 'event' ? styles.calendarItemEvent : item.kind === 'milestone' ? styles.calendarItemMilestone : ''}`}
                >{item.title}</span>)}
                {items.length > 3 ? <span className={styles.statusText}>+{items.length - 3} more</span> : null}
              </button>
            })}
          </div>
          {loading ? <p className={styles.statusText} role="status">Refreshing calendar…</p> : null}
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHeading}>
            <div><h2><CalendarDays size={18} /> {selectedDay.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</h2><p>Teacher plans, authorized school events, and relevant curriculum milestones.</p></div>
          </div>
          {selectedEntries.length ? <div className={styles.agenda}>
            {selectedEntries.map((entry) => {
              const plan = calendar?.plans.find((item) => item.id === entry.id)
              const event = calendar?.events.find((item) => item.id === entry.id)
              const milestone = calendar?.milestones.find((item) => item.id === entry.id)
              return <article className={styles.agendaItem} key={`${entry.kind}-${entry.id}`}>
                <div><strong>{entry.kind === 'plan' ? entry.time.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : entry.kind === 'event' ? (event?.allDay ? 'All day' : entry.time.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })) : 'Curriculum target'}</strong><div className={styles.statusText}>{entry.kind === 'plan' ? `${plan?.durationMinutes || 0} min` : entry.kind === 'event' ? event?.category : milestone?.sectionName || 'All assigned sections'}</div></div>
                <div><strong>{entry.title}</strong><p className={styles.muted}>{plan?.objective || event?.description || milestone?.description || `${plan?.className || ''}${plan?.sectionName ? ` · ${plan.sectionName}` : ''}`}</p>{plan ? <span className={styles.badge}>{plan.status}</span> : null}</div>
                {plan ? <div className={styles.actions}>
                  {plan.lessonId ? <Link className={styles.buttonQuiet} href={`/school/classroom-studio?classId=${encodeURIComponent(plan.classId)}&lessonId=${encodeURIComponent(plan.lessonId)}${plan.division ? `&division=${plan.division}` : ''}`}>Open in Studio</Link> : null}
                  {plan.status === 'draft' || plan.status === 'scheduled' ? <button type="button" className={styles.buttonQuiet} onClick={() => openEdit(plan)} aria-label={`Edit ${plan.title}`}><Pencil size={14} /> Edit</button> : null}
                  {plan.status === 'draft' ? <button type="button" className={styles.buttonDanger} onClick={() => void deleteDraft(plan)} aria-label={`Delete draft ${plan.title}`}><Trash2 size={14} /></button> : null}
                  {plan.status === 'scheduled' ? <button type="button" className={styles.buttonQuiet} onClick={() => void archivePlan(plan)}>Archive</button> : null}
                  {plan.status === 'scheduled' ? <button type="button" className={styles.buttonSecondary} onClick={() => markPlanCompleted(plan)}>Mark completed</button> : null}
                </div> : null}
              </article>
            })}
          </div> : <div className={styles.empty}>Nothing is scheduled for this date. Add a lesson plan or check another day.</div>}
        </section>

        <PortalDialog isOpen={dialogOpen} onClose={() => setDialogOpen(false)} title={editing ? 'Edit teaching plan' : 'Create teaching plan'} subtitle="Plans are private to your teacher account; completing a plan does not report lesson delivery." maxWidth={720}>
          <form onSubmit={(event) => void submitPlan(event)} className={styles.page}>
            {editing ? <div className={styles.info}>Classroom: {editing.className}{editing.division ? ` · Division ${editing.division}` : ''}{editing.sectionName ? ` · ${editing.sectionName}` : ''}</div> : (
              <div className={styles.formGrid}>
                <label className={styles.label}>Assigned class
                  <select className={styles.select} required value={selectedClassroom ? classroomSelectionKey(selectedClassroom) : ''} onChange={(event) => {
                    const classroom = calendar?.classrooms.find((item) => classroomSelectionKey(item) === event.target.value)
                    if (!classroom) return
                    setForm((value) => ({
                      ...value,
                      classId: classroom.classId,
                      division: classroom.division || '',
                      sectionName: classroom.sectionName || '',
                      levelId: '',
                      lessonId: '',
                    }))
                  }}>
                    <option value="">Choose a class</option>
                    {(calendar?.classrooms || []).map((classroom) => <option key={classroomSelectionKey(classroom)} value={classroomSelectionKey(classroom)}>{classroom.grade === 0 ? 'Kindergarten' : `Grade ${classroom.grade}`} · {classroom.className}{classroom.division ? ` · Division ${classroom.division}` : ''}{classroom.sectionName ? ` · ${classroom.sectionName}` : ''}</option>)}
                  </select>
                </label>
                {selectedClassroom && selectedClassroom.sectionOptions.length > 0 ? <label className={styles.label}>Section
                  <select className={styles.select} value={form.sectionName || selectedClassroom.sectionName || ''} disabled={Boolean(selectedClassroom.sectionName)} onChange={(event) => setForm((value) => ({ ...value, sectionName: event.target.value }))}>
                    {!selectedClassroom.sectionName ? <option value="">All assigned sections</option> : null}
                    {selectedClassroom.sectionOptions.map((section) => <option key={section} value={section}>{section}</option>)}
                  </select>
                </label> : null}
                <label className={styles.label}>Curriculum level (optional)
                  <select className={styles.select} value={form.levelId} disabled={!form.classId || curriculumLoading} onChange={(event) => setForm((value) => ({ ...value, levelId: event.target.value, lessonId: '' }))}>
                    <option value="">No curriculum link</option>
                    {(curriculum?.levels || []).map((level) => <option key={level.id} value={level.id}>Level {level.number} · {level.title}</option>)}
                  </select>
                </label>
                <label className={styles.label}>Published lesson (optional)
                  <select className={styles.select} value={form.lessonId} disabled={!selectedLevel} onChange={(event) => setForm((value) => ({ ...value, lessonId: event.target.value }))}>
                    <option value="">No specific lesson</option>
                    {(selectedLevel?.lessons || []).map((lesson) => <option key={lesson.id} value={lesson.id}>{lesson.order}. {lesson.title}</option>)}
                  </select>
                </label>
                <label className={styles.label}>Academic period
                  <select className={styles.select} value={form.periodId} onChange={(event) => setForm((value) => ({ ...value, periodId: event.target.value }))}>
                    <option value="">No period</option>
                    {(calendar?.periods || []).map((period) => <option key={period.id} value={period.id}>{period.academicYear} · {period.label}</option>)}
                  </select>
                </label>
                <label className={styles.label}>Save as
                  <select className={styles.select} value={form.status} onChange={(event) => setForm((value) => ({ ...value, status: event.target.value as PlanForm['status'] }))}>
                    <option value="scheduled">Scheduled</option>
                    <option value="draft">Draft</option>
                  </select>
                </label>
              </div>
            )}
            <div className={styles.formGrid}>
              <label className={styles.label}>Plan title
                <input className={styles.input} required maxLength={160} value={form.title} onChange={(event) => setForm((value) => ({ ...value, title: event.target.value }))} />
              </label>
              <label className={styles.label}>Date and time
                <input className={styles.input} type="datetime-local" required value={form.plannedAt} onChange={(event) => setForm((value) => ({ ...value, plannedAt: event.target.value }))} />
              </label>
              <label className={styles.label}>Duration (minutes)
                <input className={styles.input} type="number" min={5} max={240} step={5} required value={form.durationMinutes} onChange={(event) => setForm((value) => ({ ...value, durationMinutes: Number(event.target.value) }))} />
              </label>
              <label className={`${styles.label} ${styles.fullWidth}`}>Learning objective
                <textarea className={styles.textarea} maxLength={1000} value={form.objective} onChange={(event) => setForm((value) => ({ ...value, objective: event.target.value }))} />
              </label>
              <label className={`${styles.label} ${styles.fullWidth}`}>Teacher notes
                <textarea className={styles.textarea} maxLength={4000} value={form.notes} onChange={(event) => setForm((value) => ({ ...value, notes: event.target.value }))} />
              </label>
            </div>
            {curriculumLoading ? <p className={styles.statusText} role="status">Loading assigned published curriculum…</p> : null}
            <div className={styles.actions}>
              <button type="submit" className={styles.button} disabled={saving}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Create plan'}</button>
              <button type="button" className={styles.buttonSecondary} onClick={() => setDialogOpen(false)}>Cancel</button>
            </div>
          </form>
        </PortalDialog>
      </main>
    </SchoolShell>
  )
}
