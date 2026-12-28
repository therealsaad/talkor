'use client'

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowRight, CalendarDays, Check, Download, Plus, School, Settings2, Trash2 } from 'lucide-react'
import { PortalDialog } from '@/components/portal/portal-dialog'
import { SchoolShell } from '@/components/school/school-shell'
import { schoolService, type AcademicEventCategory, type AcademicEventStatus, type AcademicEventInput, type AcademicEventView, type AcademicPeriodInput, type AcademicPeriodView, type ClassroomAllocationView, type CurriculumGradeDetail, type CurriculumLevelDetail, type CurriculumMilestoneInput, type CurriculumMilestoneView, type TeacherListItem } from '@/services/school-service'
import styles from '../school-admin-modules.module.css'

type ViewMode = 'month' | 'week' | 'day'
type Tab = 'calendar' | 'milestones' | 'periods'

type EventDraft = {
  title: string
  description: string
  category: AcademicEventCategory
  allDay: boolean
  startDate: string
  startTime: string
  endDate: string
  endTime: string
  location: string
  periodId: string
  status: 'scheduled' | 'completed' | 'cancelled'
  grades: number[]
  sections: string[]
  teacherIds: string[]
}

type MilestoneDraft = {
  title: string
  description: string
  grade: number
  levelId: string
  lessonId: string
  sectionName: string
  targetDate: string
  periodId: string
  status: 'planned' | 'completed' | 'cancelled'
}

const categoryLabels: Record<AcademicEventCategory, string> = {
  academic: 'Academic',
  assessment: 'Assessment',
  holiday: 'Holiday',
  meeting: 'Meeting',
  school: 'School event',
  term: 'Academic term',
  examination: 'Examination',
  assignment_deadline: 'Assignment deadline',
  curriculum_milestone: 'Curriculum milestone',
  teacher_meeting: 'Teacher meeting',
  parent_meeting: 'Parent meeting',
  academic_review: 'Academic review',
  other: 'Other',
}

function localDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function fromDateKey(value: string) {
  return new Date(`${value}T00:00:00`)
}

function localDateTimeValue(value: string) {
  const date = new Date(value)
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return local.toISOString().slice(0, 16)
}

function rangeFor(date: Date, view: ViewMode) {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  if (view === 'month') {
    start.setDate(1)
    start.setDate(start.getDate() - start.getDay())
    const end = new Date(start)
    end.setDate(start.getDate() + 41)
    end.setHours(23, 59, 59, 999)
    return { start, end, count: 42 }
  }
  if (view === 'week') {
    start.setDate(start.getDate() - start.getDay())
    const end = new Date(start)
    end.setDate(start.getDate() + 6)
    end.setHours(23, 59, 59, 999)
    return { start, end, count: 7 }
  }
  const end = new Date(start)
  end.setHours(23, 59, 59, 999)
  return { start, end, count: 1 }
}

function blankEventDraft(date: string): EventDraft {
  return {
    title: '',
    description: '',
    category: 'academic',
    allDay: false,
    startDate: date,
    startTime: '09:00',
    endDate: date,
    endTime: '10:00',
    location: '',
    periodId: '',
    status: 'scheduled',
    grades: [],
    sections: [],
    teacherIds: [],
  }
}

function draftFromEvent(event: AcademicEventView): EventDraft {
  const start = event.allDay ? event.startsAt.slice(0, 10) : localDateTimeValue(event.startsAt)
  const end = event.allDay ? event.endsAt.slice(0, 10) : localDateTimeValue(event.endsAt)
  return {
    title: event.title,
    description: event.description,
    category: event.category,
    allDay: event.allDay,
    startDate: event.allDay ? start : start.slice(0, 10),
    startTime: event.allDay ? '09:00' : start.slice(11, 16),
    endDate: event.allDay ? end : end.slice(0, 10),
    endTime: event.allDay ? '10:00' : end.slice(11, 16),
    location: event.location,
    periodId: event.periodId || '',
    status: event.status === 'archived' ? 'cancelled' : event.status,
    grades: event.grades,
    sections: event.sections.map((section) => JSON.stringify(section)),
    teacherIds: event.teacherIds,
  }
}

function blankMilestoneDraft(date: string, periodId: string, grade: number): MilestoneDraft {
  return {
    title: '',
    description: '',
    grade,
    levelId: '',
    lessonId: '',
    sectionName: '',
    targetDate: date,
    periodId,
    status: 'planned',
  }
}

function draftFromMilestone(milestone: CurriculumMilestoneView): MilestoneDraft {
  return {
    title: milestone.title,
    description: milestone.description || '',
    grade: milestone.grade,
    levelId: milestone.levelId || '',
    lessonId: milestone.lessonId || '',
    sectionName: milestone.sectionName || '',
    targetDate: milestone.targetDate,
    periodId: milestone.periodId || '',
    status: milestone.status,
  }
}

export default function AcademicPlannerPage() {
  const [activeTab, setActiveTab] = useState<Tab>('calendar')
  const [view, setView] = useState<ViewMode>('month')
  const [cursor, setCursor] = useState(() => new Date())
  const [periodFilter, setPeriodFilter] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [periods, setPeriods] = useState<AcademicPeriodView[]>([])
  const [events, setEvents] = useState<AcademicEventView[]>([])
  const [milestones, setMilestones] = useState<CurriculumMilestoneView[]>([])
  const [allocation, setAllocation] = useState<ClassroomAllocationView | null>(null)
  const [teachers, setTeachers] = useState<TeacherListItem[]>([])
  const [gradeOptions, setGradeOptions] = useState<Array<{ grade: number; className: string }>>([])
  const [gradeDetail, setGradeDetail] = useState<CurriculumGradeDetail | null>(null)
  const [selectedLevelDetail, setSelectedLevelDetail] = useState<CurriculumLevelDetail | null>(null)
  const [eventDraft, setEventDraft] = useState<EventDraft | null>(null)
  const [editingEvent, setEditingEvent] = useState<AcademicEventView | null>(null)
  const [selectedEvent, setSelectedEvent] = useState<AcademicEventView | null>(null)
  const [periodEditorOpen, setPeriodEditorOpen] = useState(false)
  const [milestoneDraft, setMilestoneDraft] = useState<MilestoneDraft | null>(null)
  const [editingMilestone, setEditingMilestone] = useState<CurriculumMilestoneView | null>(null)
  const [periodDraft, setPeriodDraft] = useState<AcademicPeriodInput>({
    label: '',
    academicYear: `${new Date().getFullYear()}-${String(new Date().getFullYear() + 1).slice(-2)}`,
    startDate: localDateKey(new Date()),
    endDate: localDateKey(new Date(new Date().getFullYear(), 11, 31)),
  })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const range = useMemo(() => rangeFor(cursor, view), [cursor, view])
  const eventsFrom = range.start.toISOString()
  const eventsTo = range.end.toISOString()
  const milestoneGrade = milestoneDraft?.grade
  const milestonePeriodId = milestoneDraft?.periodId
  const milestoneLevelId = milestoneDraft?.levelId

  const loadEvents = useCallback(async () => {
    try {
      setEvents(await schoolService.listAcademicEvents({
        from: eventsFrom,
        to: eventsTo,
        category: categoryFilter ? categoryFilter as AcademicEventCategory : undefined,
        status: statusFilter ? statusFilter as 'scheduled' | 'completed' | 'cancelled' | 'archived' : undefined,
        periodId: periodFilter || undefined,
      }))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Academic events could not be loaded.')
    }
  }, [categoryFilter, eventsFrom, eventsTo, periodFilter, statusFilter])

  const loadMilestones = useCallback(async () => {
    try {
      setMilestones(await schoolService.listCurriculumMilestones({
        periodId: periodFilter || undefined,
      }))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Curriculum milestones could not be loaded.')
    }
  }, [periodFilter])

  useEffect(() => {
    let active = true
    async function loadReferenceData() {
      setLoading(true)
      setError('')
      try {
        const [periodList, allocationData, teacherList, monitoring] = await Promise.all([
          schoolService.listAcademicPeriods(),
          schoolService.getClassroomAllocation(),
          schoolService.listTeachers(),
          schoolService.getCurriculumMonitoringOverview(),
        ])
        if (!active) return
        setPeriods(periodList)
        setAllocation(allocationData)
        setTeachers(teacherList)
        setGradeOptions(monitoring.grades
          .filter((item) => item.curriculumStatus === 'active')
          .map((item) => ({ grade: item.grade, className: item.className })))
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : 'Planner reference data could not be loaded.')
      } finally {
        if (active) setLoading(false)
      }
    }
    void loadReferenceData()
    return () => { active = false }
  }, [])

  useEffect(() => { void loadEvents() }, [loadEvents])
  useEffect(() => { void loadMilestones() }, [loadMilestones])

  useEffect(() => {
    if (milestoneGrade === undefined) {
      setGradeDetail(null)
      return
    }
    let active = true
    void schoolService.getCurriculumGradeDetail(milestoneGrade, milestonePeriodId || undefined)
      .then((detail) => { if (active) setGradeDetail(detail) })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Curriculum options could not be loaded.') })
    return () => { active = false }
  }, [milestoneGrade, milestonePeriodId])

  useEffect(() => {
    if (!milestoneLevelId) {
      setSelectedLevelDetail(null)
      return
    }
    let active = true
    void schoolService.getCurriculumLevelDetail(milestoneLevelId)
      .then((detail) => { if (active) setSelectedLevelDetail(detail) })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Lesson options could not be loaded.') })
    return () => { active = false }
  }, [milestoneLevelId])

  const days = useMemo(() => Array.from({ length: range.count }, (_, index) => {
    const date = new Date(range.start)
    date.setDate(range.start.getDate() + index)
    return date
  }), [range])

  function eventsForDay(date: Date) {
    const key = localDateKey(date)
    const startOfDay = new Date(date.getFullYear(), date.getMonth(), date.getDate())
    const endOfDay = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999)
    return events.filter((event) => {
      const start = new Date(event.startsAt)
      const end = new Date(event.endsAt)
      if (event.allDay) return event.startsAt.slice(0, 10) <= key && event.endsAt.slice(0, 10) >= key
      return start <= endOfDay && end >= startOfDay
    })
  }

  function moveCursor(direction: number) {
    setCursor((current) => {
      const next = new Date(current)
      if (view === 'month') next.setMonth(next.getMonth() + direction)
      else if (view === 'week') next.setDate(next.getDate() + direction * 7)
      else next.setDate(next.getDate() + direction)
      return next
    })
  }

  function beginCreateEvent(date = localDateKey(cursor)) {
    setSelectedEvent(null)
    setEditingEvent(null)
    setEventDraft(blankEventDraft(date))
  }

  function beginEditEvent(event: AcademicEventView) {
    setSelectedEvent(null)
    setEditingEvent(event)
    setEventDraft(draftFromEvent(event))
  }

  async function saveEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!eventDraft || saving) return
    setSaving(true)
    setError('')
    setMessage('')
    try {
      const startsAt = eventDraft.allDay
        ? new Date(`${eventDraft.startDate}T00:00:00.000Z`).toISOString()
        : new Date(`${eventDraft.startDate}T${eventDraft.startTime}`).toISOString()
      const endsAt = eventDraft.allDay
        ? new Date(`${eventDraft.endDate}T23:59:59.000Z`).toISOString()
        : new Date(`${eventDraft.endDate}T${eventDraft.endTime}`).toISOString()
      const input: AcademicEventInput = {
        title: eventDraft.title.trim(),
        description: eventDraft.description.trim(),
        category: eventDraft.category,
        startsAt,
        endsAt,
        allDay: eventDraft.allDay,
        location: eventDraft.location.trim(),
        status: eventDraft.status,
        ...(eventDraft.periodId ? { periodId: eventDraft.periodId } : {}),
        grades: eventDraft.grades,
        sections: eventDraft.sections.map((value) => JSON.parse(value) as { grade: number; className: string }),
        teacherIds: eventDraft.teacherIds,
      }
      if (editingEvent) await schoolService.updateAcademicEvent(editingEvent.id, {
        ...input,
        periodId: eventDraft.periodId || null,
      })
      else await schoolService.createAcademicEvent(input)
      setMessage(editingEvent ? 'Academic event updated.' : 'Academic event created.')
      setEventDraft(null)
      setEditingEvent(null)
      await loadEvents()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The academic event could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  async function archiveEvent(event: AcademicEventView) {
    if (!window.confirm(`Archive "${event.title}"? It will remain in the school record but leave the active calendar.`)) return
    setSaving(true)
    setError('')
    try {
      await schoolService.archiveAcademicEvent(event.id)
      setSelectedEvent(null)
      setMessage('Event archived.')
      await loadEvents()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The event could not be archived.')
    } finally {
      setSaving(false)
    }
  }

  async function savePeriod(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setMessage('')
    try {
      const created = await schoolService.createAcademicPeriod(periodDraft)
      setPeriods((current) => [created, ...current])
      setPeriodDraft({
        label: '',
        academicYear: periodDraft.academicYear,
        startDate: periodDraft.startDate,
        endDate: periodDraft.endDate,
      })
      setMessage('Academic period created.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The academic period could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  async function togglePeriod(period: AcademicPeriodView) {
    setSaving(true)
    setError('')
    try {
      const updated = await schoolService.updateAcademicPeriod(period.id, {
        status: period.status === 'active' ? 'archived' : 'active',
      })
      setPeriods((current) => current.map((item) => item.id === updated.id ? updated : item))
      setMessage(`${period.label} ${updated.status === 'active' ? 'restored' : 'archived'}.`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The academic period could not be updated.')
    } finally {
      setSaving(false)
    }
  }

  function beginCreateMilestone() {
    setEditingMilestone(null)
    setMilestoneDraft(blankMilestoneDraft(localDateKey(cursor), periodFilter, gradeOptions[0]?.grade ?? 1))
  }

  async function saveMilestone(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!milestoneDraft || saving) return
    setSaving(true)
    setError('')
    setMessage('')
    try {
      const input: CurriculumMilestoneInput = {
        title: milestoneDraft.title.trim(),
        description: milestoneDraft.description.trim(),
        grade: milestoneDraft.grade,
        ...(milestoneDraft.levelId ? { levelId: milestoneDraft.levelId } : {}),
        ...(milestoneDraft.lessonId ? { lessonId: milestoneDraft.lessonId } : {}),
        ...(milestoneDraft.sectionName ? { sectionName: milestoneDraft.sectionName } : {}),
        targetDate: milestoneDraft.targetDate,
        ...(milestoneDraft.periodId ? { periodId: milestoneDraft.periodId } : {}),
        status: milestoneDraft.status,
      }
      if (editingMilestone) await schoolService.updateCurriculumMilestone(editingMilestone.id, {
        ...input,
        levelId: milestoneDraft.levelId || null,
        lessonId: milestoneDraft.lessonId || null,
        sectionName: milestoneDraft.sectionName || null,
        periodId: milestoneDraft.periodId || null,
      })
      else await schoolService.createCurriculumMilestone(input)
      setMilestoneDraft(null)
      setEditingMilestone(null)
      setMessage(editingMilestone ? 'Milestone updated.' : 'Milestone created.')
      await loadMilestones()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The milestone could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  async function cancelMilestone(milestone: CurriculumMilestoneView) {
    if (!window.confirm(`Cancel the planned milestone "${milestone.title}"?`)) return
    setSaving(true)
    setError('')
    try {
      await schoolService.cancelCurriculumMilestone(milestone.id)
      setMessage('Milestone cancelled.')
      await loadMilestones()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The milestone could not be cancelled.')
    } finally {
      setSaving(false)
    }
  }

  const activePeriods = periods.filter((period) => period.status === 'active')
  const activeTeachers = teachers.filter((teacher) => teacher.status === 'active')
  const academicSummary = {
    totalEvents: events.length,
    upcomingEvents: events.filter((event) => event.status === 'scheduled' && new Date(event.endsAt) >= new Date()).length,
    completedEvents: events.filter((event) => event.status === 'completed').length,
    activePeriods: activePeriods.length,
    pendingMilestones: milestones.filter((milestone) => milestone.status === 'planned').length,
  }
  const currentLabel = view === 'day'
    ? cursor.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
    : view === 'week'
      ? `${range.start.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${range.end.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`
      : cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })

  return (
    <SchoolShell title="Academic Planner" subtitle="Coordinate school events, academic periods, and grade-level instructional milestones.">
      <main className={styles.page}>
        {error ? <div className={styles.alert} role="alert">{error}</div> : null}
        {message ? <div className={styles.success} role="status">{message}</div> : null}
        <div className={`${styles.panel} ${styles.page}`}>
          <div className={styles.panelHeading}>
            <div>
              <h2>School planning workspace</h2>
              <p>Calendar records and curriculum targets are stored for this school and remain separate from learner progress evidence.</p>
            </div>
            <div className={styles.actions}>
              <button
                type="button"
                className={styles.buttonSecondary}
                onClick={() => {
                  setError('')
                  void schoolService.downloadAcademicScheduleCsv({
                    from: eventsFrom,
                    to: eventsTo,
                    ...(categoryFilter ? { category: categoryFilter as AcademicEventCategory } : {}),
                    ...(statusFilter ? { status: statusFilter as AcademicEventStatus } : {}),
                    ...(periodFilter ? { periodId: periodFilter } : {}),
                  }).catch((reason: unknown) => {
                    setError(reason instanceof Error ? reason.message : 'The academic schedule could not be exported.')
                  })
                }}
              ><Download size={15} /> Export CSV</button>
              <button type="button" className={styles.button} disabled={saving || (activeTab === 'milestones' && !gradeOptions.length)} onClick={() => activeTab === 'milestones' ? beginCreateMilestone() : beginCreateEvent()}>
                <Plus size={16} /> {activeTab === 'milestones' ? 'Add milestone' : 'Add event'}
              </button>
            </div>
          </div>
          <section className={styles.dataGrid} aria-label="Academic planning summary">
            {[
              ['Total events', academicSummary.totalEvents],
              ['Upcoming activities', academicSummary.upcomingEvents],
              ['Completed activities', academicSummary.completedEvents],
              ['Active periods', academicSummary.activePeriods],
              ['Pending milestones', academicSummary.pendingMilestones],
            ].map(([label, value]) => <div className={styles.metric} key={String(label)}><span className={styles.metricLabel}>{label}</span><strong className={styles.metricValue}>{value}</strong></div>)}
          </section>
          <div className={styles.tabList} role="tablist" aria-label="Academic planning sections">
            {([
              ['calendar', 'Calendar & Events'],
              ['milestones', 'Curriculum Milestones'],
              ['periods', 'Academic Periods'],
            ] as const).map(([key, label]) => (
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === key}
                className={`${styles.tab} ${activeTab === key ? styles.tabActive : ''}`}
                key={key}
                onClick={() => setActiveTab(key)}
              >
                {label}
              </button>
            ))}
          </div>

          {activeTab === 'calendar' ? (
            <section aria-label="School event calendar" style={{ paddingTop: 18 }}>
              <div className={styles.calendarToolbar}>
                <div className={styles.actions}>
                  <button type="button" className={styles.buttonQuiet} onClick={() => moveCursor(-1)} aria-label="Previous period"><ArrowLeft size={16} /></button>
                  <button type="button" className={styles.buttonSecondary} onClick={() => setCursor(new Date())}>Today</button>
                  <button type="button" className={styles.buttonQuiet} onClick={() => moveCursor(1)} aria-label="Next period"><ArrowRight size={16} /></button>
                  <h2>{currentLabel}</h2>
                </div>
                <div className={styles.actions} role="group" aria-label="Calendar view">
                  {(['month', 'week', 'day'] as const).map((mode) => (
                    <button key={mode} type="button" className={view === mode ? styles.button : styles.buttonSecondary} onClick={() => setView(mode)}>
                      {mode[0].toUpperCase()}{mode.slice(1)}
                    </button>
                  ))}
                </div>
              </div>
              <div className={styles.filters}>
                <label className={styles.label} style={{ minWidth: 180 }}>
                  Academic period
                  <select className={styles.select} value={periodFilter} onChange={(event) => setPeriodFilter(event.target.value)}>
                    <option value="">All periods</option>
                    {periods.map((period) => <option key={period.id} value={period.id}>{period.academicYear} · {period.label} ({period.status})</option>)}
                  </select>
                </label>
                <label className={styles.label} style={{ minWidth: 155 }}>
                  Category
                  <select className={styles.select} value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
                    <option value="">All categories</option>
                    {Object.entries(categoryLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
                <label className={styles.label} style={{ minWidth: 155 }}>
                  Status
                  <select className={styles.select} value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
                    <option value="">All statuses</option>
                    <option value="scheduled">Scheduled</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                    <option value="archived">Archived</option>
                  </select>
                </label>
              </div>
              {loading ? <div className={styles.empty} role="status">Loading planner reference data…</div> : null}
              <div className={styles.calendar} style={view === 'day' ? { gridTemplateColumns: 'minmax(0, 1fr)' } : undefined}>
                {(view === 'day' ? [cursor.toLocaleDateString(undefined, { weekday: 'long' })] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']).map((day) => <div className={styles.weekday} key={day}>{day}</div>)}
                {days.map((day) => {
                  const key = localDateKey(day)
                  const outsideMonth = view === 'month' && day.getMonth() !== cursor.getMonth()
                  return (
                    <div className={`${styles.day} ${outsideMonth ? styles.dayOutside : ''} ${key === localDateKey(new Date()) ? styles.dayToday : ''}`} key={key}>
                      <button className={styles.dayButton} type="button" onClick={() => {
                        setCursor(day)
                        setView('day')
                      }} aria-label={`Open ${day.toLocaleDateString()}`}>{day.getDate()}</button>
                      {eventsForDay(day).slice(0, view === 'month' ? 3 : 20).map((event) => (
                        <button
                          key={event.id}
                          className={styles.eventChip}
                          data-category={event.category}
                          type="button"
                          onClick={() => setSelectedEvent(event)}
                          title={`${event.title} · ${categoryLabels[event.category]}`}
                        >
                          {!event.allDay ? `${new Date(event.startsAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} ` : ''}{event.title}
                        </button>
                      ))}
                      {view === 'month' && eventsForDay(day).length > 3 ? <small className={styles.muted}>+{eventsForDay(day).length - 3} more</small> : null}
                    </div>
                  )
                })}
              </div>
            </section>
          ) : null}

          {activeTab === 'milestones' ? (
            <section style={{ paddingTop: 18 }}>
              <div className={styles.panelHeading}>
                <div><h2>Instructional milestones</h2><p>Planned targets are planning records only. Completion requires an explicit milestone update and is not inferred from student activity. Only grades with an active curriculum are available.</p></div>
                <button type="button" className={styles.button} disabled={saving || !gradeOptions.length} onClick={beginCreateMilestone}><Plus size={16} /> Add milestone</button>
              </div>
              <div className={styles.filters}>
                <label className={styles.label} style={{ minWidth: 220 }}>
                  Period
                  <select className={styles.select} value={periodFilter} onChange={(event) => setPeriodFilter(event.target.value)}>
                    <option value="">All periods</option>
                    {periods.map((period) => <option key={period.id} value={period.id}>{period.academicYear} · {period.label}</option>)}
                  </select>
                </label>
              </div>
              {milestones.length ? (
                <div className={styles.cards}>
                  {milestones.map((milestone) => (
                    <article className={styles.card} key={milestone.id}>
                      <div className={styles.panelHeading} style={{ marginBottom: 8 }}>
                        <div>
                          <h3>{milestone.title}</h3>
                          <p>{milestone.grade === 0 ? 'Kindergarten' : `Grade ${milestone.grade}`}{milestone.sectionName ? ` · ${milestone.sectionName}` : ''} · Target {fromDateKey(milestone.targetDate).toLocaleDateString()}</p>
                        </div>
                        <span className={`${styles.badge} ${milestone.status !== 'planned' ? styles.badgeMuted : ''}`}>{milestone.status}</span>
                      </div>
                      {milestone.description ? <p className={styles.muted}>{milestone.description}</p> : null}
                      <div className={styles.actions}>
                        <button type="button" className={styles.buttonSecondary} onClick={() => { setEditingMilestone(milestone); setMilestoneDraft(draftFromMilestone(milestone)) }}>Edit</button>
                        {milestone.status === 'planned' ? (
                          <>
                            <button type="button" className={styles.buttonSecondary} disabled={saving} onClick={() => {
                              void schoolService.updateCurriculumMilestone(milestone.id, { status: 'completed' })
                                .then(() => { setMessage('Milestone marked complete.'); return loadMilestones() })
                                .catch((reason) => setError(reason instanceof Error ? reason.message : 'The milestone could not be completed.'))
                            }}><Check size={14} /> Mark complete</button>
                            <button type="button" className={styles.buttonDanger} disabled={saving} onClick={() => void cancelMilestone(milestone)}>Cancel</button>
                          </>
                        ) : null}
                      </div>
                    </article>
                  ))}
                </div>
              ) : <div className={styles.empty}>No milestones match this period. Add a target date for a grade, class, level, or lesson.</div>}
            </section>
          ) : null}

          {activeTab === 'periods' ? (
            <section style={{ paddingTop: 18 }}>
              <div className={styles.panelHeading}>
                <div><h2>Academic periods</h2><p>Terms and school periods are scoped to this school. Archiving preserves historical event and milestone links.</p></div>
                <Settings2 size={20} color="#1687c7" />
              </div>
              <form className={styles.formGrid} style={{ marginBottom: 20 }} onSubmit={(event) => void savePeriod(event)}>
                <label className={styles.label}>Period label<input className={styles.field} required maxLength={100} value={periodDraft.label} onChange={(event) => setPeriodDraft((value) => ({ ...value, label: event.target.value }))} placeholder="Term 1" /></label>
                <label className={styles.label}>Academic year<input className={styles.field} required maxLength={20} value={periodDraft.academicYear} onChange={(event) => setPeriodDraft((value) => ({ ...value, academicYear: event.target.value }))} placeholder="2026-27" /></label>
                <label className={styles.label}>Starts<input className={styles.field} type="date" required value={periodDraft.startDate} onChange={(event) => setPeriodDraft((value) => ({ ...value, startDate: event.target.value }))} /></label>
                <label className={styles.label}>Ends<input className={styles.field} type="date" required value={periodDraft.endDate} onChange={(event) => setPeriodDraft((value) => ({ ...value, endDate: event.target.value }))} /></label>
                <div className={`${styles.actions} ${styles.fullWidth}`}>
                  <button type="submit" className={styles.button} disabled={saving}><Plus size={15} />{saving ? 'Saving…' : 'Add period'}</button>
                </div>
              </form>
              {periods.length ? (
                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <thead><tr><th>Academic year</th><th>Period</th><th>Dates</th><th>Status</th><th>Actions</th></tr></thead>
                    <tbody>{periods.map((period) => (
                      <tr key={period.id}>
                        <td>{period.academicYear}</td><td>{period.label}</td>
                        <td>{fromDateKey(period.startDate).toLocaleDateString()} – {fromDateKey(period.endDate).toLocaleDateString()}</td>
                        <td><span className={`${styles.badge} ${period.status === 'archived' ? styles.badgeMuted : ''}`}>{period.status}</span></td>
                        <td><button type="button" className={styles.buttonSecondary} disabled={saving} onClick={() => void togglePeriod(period)}>{period.status === 'active' ? 'Archive' : 'Restore'}</button></td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              ) : <div className={styles.empty}>No academic periods have been created yet.</div>}
            </section>
          ) : null}
        </div>

        <PortalDialog isOpen={Boolean(eventDraft)} onClose={() => { if (!saving) { setEventDraft(null); setEditingEvent(null) } }} title={editingEvent ? 'Edit academic event' : 'Create academic event'} subtitle="Set the event details and the staff or grade groups it applies to." maxWidth={720}>
          {eventDraft ? (
            <form className={styles.page} onSubmit={(event) => void saveEvent(event)}>
              <div className={styles.formGrid}>
                <label className={styles.label}>Event title<input className={styles.field} required maxLength={160} value={eventDraft.title} onChange={(event) => setEventDraft((draft) => draft ? { ...draft, title: event.target.value } : draft)} /></label>
                <label className={styles.label}>Category<select className={styles.select} value={eventDraft.category} onChange={(event) => setEventDraft((draft) => draft ? { ...draft, category: event.target.value as AcademicEventCategory } : draft)}>{Object.entries(categoryLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                <label className={styles.label}>Starts<input className={styles.field} type={eventDraft.allDay ? 'date' : 'datetime-local'} required value={eventDraft.allDay ? eventDraft.startDate : `${eventDraft.startDate}T${eventDraft.startTime}`} onChange={(event) => setEventDraft((draft) => draft ? draft.allDay ? { ...draft, startDate: event.target.value } : { ...draft, startDate: event.target.value.slice(0, 10), startTime: event.target.value.slice(11, 16) } : draft)} /></label>
                <label className={styles.label}>Ends<input className={styles.field} type={eventDraft.allDay ? 'date' : 'datetime-local'} required value={eventDraft.allDay ? eventDraft.endDate : `${eventDraft.endDate}T${eventDraft.endTime}`} onChange={(event) => setEventDraft((draft) => draft ? draft.allDay ? { ...draft, endDate: event.target.value } : { ...draft, endDate: event.target.value.slice(0, 10), endTime: event.target.value.slice(11, 16) } : draft)} /></label>
                <label className={styles.checkItem}><input type="checkbox" checked={eventDraft.allDay} onChange={(event) => setEventDraft((draft) => draft ? { ...draft, allDay: event.target.checked } : draft)} /> All-day event</label>
                <label className={styles.label}>Location<input className={styles.field} maxLength={200} value={eventDraft.location} onChange={(event) => setEventDraft((draft) => draft ? { ...draft, location: event.target.value } : draft)} /></label>
                <label className={styles.label}>Academic period<select className={styles.select} value={eventDraft.periodId} onChange={(event) => setEventDraft((draft) => draft ? { ...draft, periodId: event.target.value } : draft)}><option value="">No period</option>{periods.map((period) => <option key={period.id} value={period.id}>{period.academicYear} · {period.label}</option>)}</select></label>
                {editingEvent ? <label className={styles.label}>Status<select className={styles.select} value={eventDraft.status} onChange={(event) => setEventDraft((draft) => draft ? { ...draft, status: event.target.value as EventDraft['status'] } : draft)}><option value="scheduled">Scheduled</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select></label> : null}
                <label className={`${styles.label} ${styles.fullWidth}`}>Description<textarea className={styles.textarea} maxLength={4000} value={eventDraft.description} onChange={(event) => setEventDraft((draft) => draft ? { ...draft, description: event.target.value } : draft)} /></label>
              </div>
              <fieldset className={styles.page} style={{ border: 0, padding: 0 }}>
                <legend className={styles.label}>Grade audience <span className={styles.muted}>Leave empty for a school-wide event.</span></legend>
                <div className={styles.checkList}>{gradeOptions.map((item) => <label className={styles.checkItem} key={item.grade}>
                  <input type="checkbox" checked={eventDraft.grades.includes(item.grade)} onChange={(event) => setEventDraft((draft) => draft ? { ...draft, grades: event.target.checked ? [...draft.grades, item.grade] : draft.grades.filter((grade) => grade !== item.grade) } : draft)} />
                  {item.grade === 0 ? 'Kindergarten' : `Grade ${item.grade}`} · {item.className}
                </label>)}</div>
              </fieldset>
              <fieldset className={styles.page} style={{ border: 0, padding: 0 }}>
                <legend className={styles.label}>Classroom audience <span className={styles.muted}>Only sections already present in this school roster are selectable.</span></legend>
                <div className={styles.checkList}>{(allocation?.sections || []).filter((section) => section.className).map((section) => {
                  const value = JSON.stringify({ grade: section.grade, className: section.className })
                  return <label className={styles.checkItem} key={value}>
                    <input type="checkbox" checked={eventDraft.sections.includes(value)} onChange={(event) => setEventDraft((draft) => draft ? { ...draft, sections: event.target.checked ? [...draft.sections, value] : draft.sections.filter((item) => item !== value) } : draft)} />
                    Grade {section.grade} · {section.className} ({section.activeStudentCount} active)
                  </label>
                })}</div>
              </fieldset>
              <fieldset className={styles.page} style={{ border: 0, padding: 0 }}>
                <legend className={styles.label}>Active staff</legend>
                <div className={styles.checkList}>{activeTeachers.map((teacher) => <label className={styles.checkItem} key={teacher.id}>
                  <input type="checkbox" checked={eventDraft.teacherIds.includes(teacher.id)} onChange={(event) => setEventDraft((draft) => draft ? { ...draft, teacherIds: event.target.checked ? [...draft.teacherIds, teacher.id] : draft.teacherIds.filter((id) => id !== teacher.id) } : draft)} />
                  {teacher.name} · {teacher.teacherScope === 'KG_A' ? 'KG-A' : 'School'}
                </label>)}</div>
              </fieldset>
              <div className={styles.actions}>
                <button type="submit" className={styles.button} disabled={saving}>{saving ? 'Saving…' : editingEvent ? 'Save changes' : 'Create event'}</button>
                <button type="button" className={styles.buttonSecondary} disabled={saving} onClick={() => { setEventDraft(null); setEditingEvent(null) }}>Cancel</button>
              </div>
            </form>
          ) : null}
        </PortalDialog>

        <PortalDialog isOpen={Boolean(selectedEvent)} onClose={() => setSelectedEvent(null)} title={selectedEvent?.title || 'Event details'} subtitle="School calendar record">
          {selectedEvent ? <div className={styles.page}>
            <div className={styles.actions}>
              <span className={styles.badge}>{categoryLabels[selectedEvent.category]}</span>
              <span className={`${styles.badge} ${selectedEvent.status === 'cancelled' || selectedEvent.status === 'archived' ? styles.badgeMuted : ''}`}>{selectedEvent.status}</span>
            </div>
            <div className={styles.card}>
              <div><CalendarDays size={15} /> {new Date(selectedEvent.startsAt).toLocaleString()} – {new Date(selectedEvent.endsAt).toLocaleString()}</div>
              {selectedEvent.location ? <p><School size={15} /> {selectedEvent.location}</p> : null}
              {selectedEvent.description ? <p className={styles.muted}>{selectedEvent.description}</p> : null}
              <p className={styles.muted}>{selectedEvent.grades.length ? selectedEvent.grades.map((grade) => grade === 0 ? 'Kindergarten' : `Grade ${grade}`).join(', ') : 'School-wide'}{selectedEvent.sections.length ? ` · ${selectedEvent.sections.map((section) => `${section.grade}/${section.className}`).join(', ')}` : ''}</p>
            </div>
            <div className={styles.actions}>
              <button type="button" className={styles.button} onClick={() => beginEditEvent(selectedEvent)}>Edit event</button>
              {selectedEvent.status !== 'archived' ? <button type="button" className={styles.buttonDanger} disabled={saving} onClick={() => void archiveEvent(selectedEvent)}><Trash2 size={14} /> Archive</button> : null}
              <button type="button" className={styles.buttonSecondary} onClick={() => setSelectedEvent(null)}>Close</button>
            </div>
          </div> : null}
        </PortalDialog>

        <PortalDialog isOpen={Boolean(milestoneDraft)} onClose={() => { if (!saving) { setMilestoneDraft(null); setEditingMilestone(null) } }} title={editingMilestone ? 'Edit curriculum milestone' : 'Plan instructional milestone'} subtitle="This date is a school planning target, not a record of student completion." maxWidth={680}>
          {milestoneDraft ? (
            <form className={styles.page} onSubmit={(event) => void saveMilestone(event)}>
              <div className={styles.formGrid}>
                <label className={styles.label}>Milestone title<input className={styles.field} required maxLength={160} value={milestoneDraft.title} onChange={(event) => setMilestoneDraft((draft) => draft ? { ...draft, title: event.target.value } : draft)} /></label>
                <label className={styles.label}>Target date<input className={styles.field} type="date" required value={milestoneDraft.targetDate} onChange={(event) => setMilestoneDraft((draft) => draft ? { ...draft, targetDate: event.target.value } : draft)} /></label>
                <label className={styles.label}>Grade<select className={styles.select} value={milestoneDraft.grade} onChange={(event) => setMilestoneDraft((draft) => draft ? { ...draft, grade: Number(event.target.value), levelId: '', lessonId: '', sectionName: '' } : draft)}>{gradeOptions.map((item) => <option key={item.grade} value={item.grade}>{item.grade === 0 ? 'Kindergarten' : `Grade ${item.grade}`} · {item.className}</option>)}</select></label>
                <label className={styles.label}>Academic period<select className={styles.select} value={milestoneDraft.periodId} onChange={(event) => setMilestoneDraft((draft) => draft ? { ...draft, periodId: event.target.value } : draft)}><option value="">No period</option>{periods.map((period) => <option key={period.id} value={period.id}>{period.academicYear} · {period.label} ({period.status})</option>)}</select></label>
                <label className={styles.label}>Level (optional)<select className={styles.select} value={milestoneDraft.levelId} onChange={(event) => setMilestoneDraft((draft) => draft ? { ...draft, levelId: event.target.value, lessonId: '' } : draft)}><option value="">No level link</option>{gradeDetail?.levels.map((level) => <option key={level.id} value={level.id}>Level {level.number} · {level.title} ({level.curriculumStatus}/{level.availability})</option>)}</select></label>
                <label className={styles.label}>Lesson (optional)<select className={styles.select} disabled={!milestoneDraft.levelId} value={milestoneDraft.lessonId} onChange={(event) => setMilestoneDraft((draft) => draft ? { ...draft, lessonId: event.target.value } : draft)}><option value="">No lesson link</option>{selectedLevelDetail?.lessons.map((lesson) => <option key={lesson.id} value={lesson.id}>{lesson.order}. {lesson.title}</option>)}</select></label>
                <label className={styles.label}>Classroom section (optional)<select className={styles.select} value={milestoneDraft.sectionName} onChange={(event) => setMilestoneDraft((draft) => draft ? { ...draft, sectionName: event.target.value } : draft)}><option value="">All sections in grade</option>{(allocation?.sections || []).filter((section) => section.grade === milestoneDraft.grade && section.className).map((section) => <option key={section.className || ''} value={section.className || ''}>{section.className} ({section.activeStudentCount} active)</option>)}</select></label>
                {editingMilestone ? <label className={styles.label}>Status<select className={styles.select} value={milestoneDraft.status} onChange={(event) => setMilestoneDraft((draft) => draft ? { ...draft, status: event.target.value as MilestoneDraft['status'] } : draft)}><option value="planned">Planned</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select></label> : null}
                <label className={`${styles.label} ${styles.fullWidth}`}>Notes<textarea className={styles.textarea} maxLength={4000} value={milestoneDraft.description} onChange={(event) => setMilestoneDraft((draft) => draft ? { ...draft, description: event.target.value } : draft)} /></label>
              </div>
              <div className={styles.info}>A target date is a planning record. Verified learner progress is shown separately in Curriculum Monitoring.</div>
              <div className={styles.actions}><button type="submit" className={styles.button} disabled={saving}>{saving ? 'Saving…' : editingMilestone ? 'Save milestone' : 'Create milestone'}</button><button type="button" className={styles.buttonSecondary} disabled={saving} onClick={() => { setMilestoneDraft(null); setEditingMilestone(null) }}>Cancel</button></div>
            </form>
          ) : null}
        </PortalDialog>
      </main>
    </SchoolShell>
  )
}
