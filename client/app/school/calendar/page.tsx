'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useSearchParams } from 'next/navigation'
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronDown,
  Clock3,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import { SchoolShell } from '@/components/school/school-shell'
import { schoolEventsService, type SchoolEvent, type SchoolEventCategory, type SchoolEventInput } from '@/services/school-events-service'
import styles from './calendar.module.css'

type CalendarView = 'month' | 'week' | 'day'
type EventDraft = {
  title: string
  description: string
  category: SchoolEventCategory
  startDate: string
  startTime: string
  endDate: string
  endTime: string
  targetGrades: number[]
}

const categories: { value: SchoolEventCategory; label: string }[] = [
  { value: 'school_event', label: 'School event' },
  { value: 'examination', label: 'Examination' },
  { value: 'holiday', label: 'Holiday' },
  { value: 'parent_teacher_meeting', label: 'Parent-teacher meeting' },
]
const categoryLabels: Record<SchoolEventCategory, string> = {
  school_event: 'School event',
  examination: 'Examination',
  holiday: 'Holiday',
  parent_teacher_meeting: 'Parent-teacher meeting',
}
const grades = Array.from({ length: 11 }, (_, index) => index)
const weekdayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function startOfWeek(date: Date) {
  const start = startOfDay(date)
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7))
  return start
}

function addDays(date: Date, count: number) {
  const result = new Date(date)
  result.setDate(result.getDate() + count)
  return result
}

function getCalendarRange(date: Date, view: CalendarView) {
  if (view === 'day') {
    const start = startOfDay(date)
    return { start, end: addDays(start, 1), dates: [start] }
  }
  if (view === 'week') {
    const start = startOfWeek(date)
    return { start, end: addDays(start, 7), dates: Array.from({ length: 7 }, (_, index) => addDays(start, index)) }
  }
  const firstDay = new Date(date.getFullYear(), date.getMonth(), 1)
  const start = startOfWeek(firstDay)
  return { start, end: addDays(start, 42), dates: Array.from({ length: 42 }, (_, index) => addDays(start, index)) }
}

function toLocalDateTimeValue(value: Date) {
  const local = new Date(value.getTime() - value.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 16)
}

function getDraft(date: Date, event?: SchoolEvent): EventDraft {
  const start = event ? new Date(event.startsAt) : new Date(date.getFullYear(), date.getMonth(), date.getDate(), 9)
  const end = event ? new Date(event.endsAt) : new Date(date.getFullYear(), date.getMonth(), date.getDate(), 10)
  return {
    title: event?.title ?? '',
    description: event?.description ?? '',
    category: event?.category ?? 'school_event',
    startDate: dateKey(start),
    startTime: toLocalDateTimeValue(start).slice(11),
    endDate: dateKey(end),
    endTime: toLocalDateTimeValue(end).slice(11),
    targetGrades: event?.targetGrades ?? [],
  }
}

function formatMonth(date: Date) {
  return new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(date)
}

function formatDate(date: Date, options: Intl.DateTimeFormatOptions = { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) {
  return new Intl.DateTimeFormat(undefined, options).format(date)
}

function eventOccursOn(event: SchoolEvent, day: Date) {
  const nextDay = addDays(day, 1)
  return new Date(event.startsAt) < nextDay && new Date(event.endsAt) >= day
}

function classNameForGrade(grade: number) {
  return grade === 0 ? 'KG' : `Class ${grade}`
}

function eventStatus(event: SchoolEvent) {
  const now = Date.now()
  if (new Date(event.endsAt).getTime() < now) return 'Completed'
  if (new Date(event.startsAt).getTime() <= now) return 'In progress'
  return 'Upcoming'
}

function formatEventTime(event: SchoolEvent) {
  const start = new Date(event.startsAt)
  const end = new Date(event.endsAt)
  const timeFormatter = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
  return start.toDateString() === end.toDateString()
    ? `${timeFormatter.format(start)} – ${timeFormatter.format(end)}`
    : `${formatDate(start, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} – ${formatDate(end, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`
}

function formatEventDate(event: SchoolEvent) {
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(event.startsAt))
}

export default function AcademicCalendarPage() {
  const searchParams = useSearchParams()
  const requestedDate = searchParams.get('date')
  const initialDate = requestedDate && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate)
    ? new Date(`${requestedDate}T12:00:00`)
    : new Date()
  const [cursor, setCursor] = useState(initialDate)
  const [view, setView] = useState<CalendarView>('month')
  const [events, setEvents] = useState<SchoolEvent[]>([])
  const [selectedEventId, setSelectedEventId] = useState('')
  const [selectedGrade, setSelectedGrade] = useState('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [mutationError, setMutationError] = useState('')
  const [reload, setReload] = useState(0)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingEventId, setEditingEventId] = useState('')
  const [draft, setDraft] = useState<EventDraft>(() => getDraft(initialDate))
  const [saving, setSaving] = useState(false)
  const range = useMemo(() => getCalendarRange(cursor, view), [cursor, view])
  const visibleEvents = events.filter((event) => selectedGrade === 'all' || event.targetGrades.length === 0 || event.targetGrades.includes(Number(selectedGrade)))
  const selectedEvent = visibleEvents.find((event) => event.id === selectedEventId) ?? null

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    void schoolEventsService.list(range.start, range.end)
      .then((result) => {
        if (!active) return
        setEvents(result)
        setSelectedEventId((current) => result.some((event) => event.id === current) ? current : '')
      })
      .catch((reason) => {
        if (active) setError(reason instanceof Error ? reason.message : 'Calendar events could not be loaded.')
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [range, reload])

  useEffect(() => {
    if (!dialogOpen) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) setDialogOpen(false)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [dialogOpen, saving])

  function moveCursor(direction: number) {
    if (view === 'month') setCursor((date) => new Date(date.getFullYear(), date.getMonth() + direction, 1))
    else setCursor((date) => addDays(date, direction * (view === 'week' ? 7 : 1)))
  }

  function openCreate(date = cursor) {
    setEditingEventId('')
    setDraft(getDraft(date))
    setMutationError('')
    setDialogOpen(true)
  }

  function openEdit(event: SchoolEvent) {
    setEditingEventId(event.id)
    setDraft(getDraft(new Date(event.startsAt), event))
    setMutationError('')
    setDialogOpen(true)
  }

  function setGradeTarget(grade: number, checked: boolean) {
    setDraft((current) => ({
      ...current,
      targetGrades: checked
        ? [...current.targetGrades, grade]
        : current.targetGrades.filter((item) => item !== grade),
    }))
  }

  async function submitEvent(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault()
    setMutationError('')
    const startsAt = new Date(`${draft.startDate}T${draft.startTime}`)
    const endsAt = new Date(`${draft.endDate}T${draft.endTime}`)
    if (!Number.isFinite(startsAt.getTime()) || !Number.isFinite(endsAt.getTime()) || endsAt <= startsAt) {
      setMutationError('End date and time must be after the start date and time.')
      return
    }

    const input: SchoolEventInput = {
      title: draft.title.trim(),
      description: draft.description.trim(),
      category: draft.category,
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      targetGrades: draft.targetGrades,
    }
    setSaving(true)
    try {
      const saved = editingEventId
        ? await schoolEventsService.update(editingEventId, input)
        : await schoolEventsService.create(input)
      setDialogOpen(false)
      setCursor(new Date(saved.startsAt))
      setSelectedEventId(saved.id)
      setReload((value) => value + 1)
    } catch (reason) {
      setMutationError(reason instanceof Error ? reason.message : 'The event could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  async function deleteEvent(event: SchoolEvent) {
    if (!window.confirm(`Delete "${event.title}" from the academic calendar?`)) return
    setMutationError('')
    try {
      await schoolEventsService.delete(event.id)
      setSelectedEventId('')
      setReload((value) => value + 1)
    } catch (reason) {
      setMutationError(reason instanceof Error ? reason.message : 'The event could not be deleted.')
    }
  }

  const rangeTitle = view === 'month'
    ? formatMonth(cursor)
    : view === 'week'
      ? `${formatDate(range.start, { month: 'short', day: 'numeric' })} – ${formatDate(addDays(range.end, -1), { month: 'short', day: 'numeric', year: 'numeric' })}`
      : formatDate(cursor)

  return (
    <SchoolShell
      title="Academic Calendar"
      subtitle="Plan school events, examinations, holidays and family meetings."
      workspaceClassName={styles.calendarWorkspace}
    >
      <div className={styles.calendarPage}>
        <section className={styles.calendarHero}>
          <div className={styles.heroCopy}>
            <span className={styles.heroEyebrow}><CalendarDays size={14} /> SCHOOL PLANNING</span>
            <h2>Every important date, in one place.</h2>
            <p>Create school-wide or class-specific events and keep your community aligned.</p>
          </div>
          <button type="button" className={styles.primaryButton} onClick={() => openCreate()}>
            <Plus size={17} /> Add event
          </button>
        </section>

        <section className={styles.calendarSurface} aria-label="Academic calendar">
          <div className={styles.calendarToolbar}>
            <div className={styles.calendarNavigation}>
              <button type="button" className={styles.iconButton} aria-label="Previous period" onClick={() => moveCursor(-1)}><ArrowLeft size={17} /></button>
              <button type="button" className={styles.todayButton} onClick={() => setCursor(new Date())}>Today</button>
              <button type="button" className={styles.iconButton} aria-label="Next period" onClick={() => moveCursor(1)}><ArrowRight size={17} /></button>
              <h3>{rangeTitle}</h3>
            </div>
            <div className={styles.toolbarControls}>
              <label className={styles.gradeFilter}>
                <span>Class</span>
                <select aria-label="Filter events by class" value={selectedGrade} onChange={(event) => setSelectedGrade(event.target.value)}>
                  <option value="all">All classes</option>
                  {grades.map((grade) => <option key={grade} value={grade}>{classNameForGrade(grade)}</option>)}
                </select>
                <ChevronDown size={15} aria-hidden="true" />
              </label>
              <div className={styles.viewTabs} role="group" aria-label="Calendar view">
                {(['month', 'week', 'day'] as const).map((item) => (
                  <button type="button" key={item} className={view === item ? styles.activeView : ''} aria-pressed={view === item} onClick={() => setView(item)}>
                    {item[0].toUpperCase() + item.slice(1)}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {error ? (
            <div className={styles.errorState} role="alert">
              <strong>Calendar unavailable</strong>
              <span>{error}</span>
              <button type="button" className={styles.secondaryButton} onClick={() => setReload((value) => value + 1)}>Try again</button>
            </div>
          ) : (
            <>
              {view === 'month' ? (
                <div className={styles.monthGrid} aria-busy={loading}>
                  {weekdayNames.map((day) => <div className={styles.weekday} key={day}>{day}</div>)}
                  {range.dates.map((day) => {
                    const dayEvents = visibleEvents.filter((event) => eventOccursOn(event, day))
                    return (
                      <div className={`${styles.monthDay} ${day.getMonth() !== cursor.getMonth() ? styles.outsideMonth : ''} ${dateKey(day) === dateKey(new Date()) ? styles.currentDay : ''}`} key={dateKey(day)}>
                        <div className={styles.dayHeader}>
                          <span>{day.getDate()}</span>
                          <button type="button" aria-label={`Add event on ${formatDate(day)}`} onClick={() => openCreate(day)}><Plus size={14} /></button>
                        </div>
                        <div className={styles.dayEvents}>
                          {dayEvents.slice(0, 3).map((event) => (
                            <button type="button" key={event.id} className={`${styles.eventChip} ${styles[`category_${event.category}`]} ${selectedEventId === event.id ? styles.selectedChip : ''}`} onClick={() => setSelectedEventId(event.id)} title={`${event.title} · ${categoryLabels[event.category]}`}>
                              {event.title}
                            </button>
                          ))}
                          {dayEvents.length > 3 ? <span className={styles.moreEvents}>+{dayEvents.length - 3} more</span> : null}
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <div className={`${styles.agendaList} ${view === 'day' ? styles.dayAgenda : ''}`} aria-busy={loading}>
                  {range.dates.map((day) => {
                    const dayEvents = visibleEvents.filter((event) => eventOccursOn(event, day))
                    return (
                      <section className={styles.agendaDay} key={dateKey(day)}>
                        <header><span>{formatDate(day, { weekday: 'short' })}</span><strong>{formatDate(day, { month: 'short', day: 'numeric' })}</strong><button type="button" aria-label={`Add event on ${formatDate(day)}`} onClick={() => openCreate(day)}><Plus size={14} /></button></header>
                        {dayEvents.length ? dayEvents.map((event) => (
                          <button type="button" className={`${styles.agendaEvent} ${selectedEventId === event.id ? styles.selectedAgendaEvent : ''}`} key={event.id} onClick={() => setSelectedEventId(event.id)}>
                            <span className={`${styles.eventCategoryMark} ${styles[`category_${event.category}`]}`} />
                            <span className={styles.agendaEventCopy}><strong>{event.title}</strong><small>{categoryLabels[event.category]} · {event.targetGrades.length ? event.targetGrades.map(classNameForGrade).join(', ') : 'All classes'}</small></span>
                            <time>{formatEventTime(event)}</time>
                          </button>
                        )) : <p className={styles.noDayEvents}>No events scheduled</p>}
                      </section>
                    )
                  })}
                </div>
              )}
              {loading ? <div className={styles.loadingOverlay} role="status">Loading calendar events…</div> : null}
              {!loading && visibleEvents.length === 0 ? (
                <div className={styles.emptyState}>
                  <span><CalendarDays size={22} /></span>
                  <strong>No events in this view</strong>
                  <p>Add an event or choose another date range to see the school calendar.</p>
                  <button type="button" className={styles.secondaryButton} onClick={() => openCreate()}>Create an event</button>
                </div>
              ) : null}
            </>
          )}
        </section>

        <div className={styles.belowCalendar}>
          <section className={styles.upcomingPanel}>
            <header className={styles.upcomingHeader}>
              <span className={styles.upcomingIcon}><Clock3 size={18} /></span>
              <div className={styles.upcomingHeading}><strong>Events in this view</strong><small>{visibleEvents.length} {visibleEvents.length === 1 ? 'event' : 'events'}</small></div>
            </header>
            {visibleEvents.length ? (
              <ul className={styles.upcomingList}>
                {visibleEvents.slice(0, 6).map((event) => (
                  <li className={styles.upcomingItem} key={event.id}>
                    <span className={`${styles.eventCategoryMark} ${styles[`category_${event.category}`]}`} />
                    <button className={styles.upcomingItemCopy} type="button" onClick={() => setSelectedEventId(event.id)}>
                      <strong>{event.title}</strong><span>{formatEventDate(event)}</span><small>{categoryLabels[event.category]} · {event.targetGrades.length ? event.targetGrades.map(classNameForGrade).join(', ') : 'All classes'}</small>
                    </button>
                  </li>
                ))}
              </ul>
            ) : <div className={styles.upcomingMessage}>There are no events in the selected date range.</div>}
          </section>

          <section className={styles.detailsPanel} aria-live="polite">
            {selectedEvent ? (
              <>
                <div className={styles.detailsTopline}><span className={`${styles.eventCategoryMark} ${styles[`category_${selectedEvent.category}`]}`} />{categoryLabels[selectedEvent.category]}<span className={`${styles.statusBadge} ${styles[`status_${eventStatus(selectedEvent).toLowerCase().replace(' ', '_')}`]}`}>{eventStatus(selectedEvent)}</span></div>
                <h3>{selectedEvent.title}</h3>
                <p className={styles.detailsTime}><Clock3 size={15} />{formatEventTime(selectedEvent)}</p>
                <p className={styles.detailsTarget}>{selectedEvent.targetGrades.length ? selectedEvent.targetGrades.map(classNameForGrade).join(', ') : 'All classes'}</p>
                {selectedEvent.description ? <p className={styles.detailsDescription}>{selectedEvent.description}</p> : <p className={styles.mutedText}>No additional description.</p>}
                {mutationError ? <p className={styles.inlineError} role="alert">{mutationError}</p> : null}
                <div className={styles.detailActions}>
                  <button type="button" className={styles.secondaryButton} onClick={() => openEdit(selectedEvent)}><Pencil size={14} /> Edit</button>
                  <button type="button" className={styles.deleteButton} onClick={() => void deleteEvent(selectedEvent)}><Trash2 size={14} /> Delete</button>
                </div>
              </>
            ) : (
              <div className={styles.detailsEmpty}>
                <span><CalendarDays size={20} /></span><strong>Event details</strong><p>Select an event on the calendar to see its details and management actions.</p>
              </div>
            )}
          </section>
        </div>
      </div>

      {dialogOpen ? (
        <div className={styles.dialogBackdrop} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setDialogOpen(false) }}>
          <section className={styles.eventDialog} role="dialog" aria-modal="true" aria-labelledby="event-dialog-title">
            <header className={styles.dialogHeader}>
              <div><span className={styles.dialogIcon}><CalendarDays size={18} /></span><div><h2 id="event-dialog-title">{editingEventId ? 'Edit event' : 'Add event'}</h2><p>Choose when it happens and who it applies to.</p></div></div>
              <button type="button" className={styles.iconButton} aria-label="Close dialog" disabled={saving} onClick={() => setDialogOpen(false)}><X size={18} /></button>
            </header>
            <form className={styles.eventForm} onSubmit={(event) => void submitEvent(event)}>
              <label className={styles.formField}>Event title<input autoFocus required maxLength={120} value={draft.title} onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))} placeholder="e.g. Science exhibition" /></label>
              <label className={styles.formField}>Category<select value={draft.category} onChange={(event) => setDraft((current) => ({ ...current, category: event.target.value as SchoolEventCategory }))}>{categories.map((category) => <option value={category.value} key={category.value}>{category.label}</option>)}</select></label>
              <div className={styles.dateFields}>
                <label className={styles.formField}>Starts<input type="date" required value={draft.startDate} onChange={(event) => setDraft((current) => ({ ...current, startDate: event.target.value }))} /></label>
                <label className={styles.formField}>At<input type="time" required value={draft.startTime} onChange={(event) => setDraft((current) => ({ ...current, startTime: event.target.value }))} /></label>
                <label className={styles.formField}>Ends<input type="date" required value={draft.endDate} onChange={(event) => setDraft((current) => ({ ...current, endDate: event.target.value }))} /></label>
                <label className={styles.formField}>At<input type="time" required value={draft.endTime} onChange={(event) => setDraft((current) => ({ ...current, endTime: event.target.value }))} /></label>
              </div>
              <label className={styles.formField}>Description <span className={styles.optional}>Optional</span><textarea rows={3} maxLength={2000} value={draft.description} onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))} placeholder="Add helpful details for the school community" /></label>
              <fieldset className={styles.gradeFieldset}>
                <legend>Applies to</legend>
                <p>Leave all classes unchecked to make this a school-wide event.</p>
                <div className={styles.gradeOptions}>
                  {grades.map((grade) => (
                    <label className={draft.targetGrades.includes(grade) ? styles.gradeChecked : ''} key={grade}>
                      <input type="checkbox" checked={draft.targetGrades.includes(grade)} onChange={(event) => setGradeTarget(grade, event.target.checked)} />
                      {classNameForGrade(grade)}
                    </label>
                  ))}
                </div>
              </fieldset>
              {mutationError ? <p className={styles.inlineError} role="alert">{mutationError}</p> : null}
              <footer className={styles.dialogFooter}>
                <button type="button" className={styles.secondaryButton} disabled={saving} onClick={() => setDialogOpen(false)}>Cancel</button>
                <button type="submit" className={styles.primaryButton} disabled={saving}>{saving ? 'Saving…' : <><Check size={16} /> {editingEventId ? 'Save changes' : 'Create event'}</>}</button>
              </footer>
            </form>
          </section>
        </div>
      ) : null}
    </SchoolShell>
  )
}
