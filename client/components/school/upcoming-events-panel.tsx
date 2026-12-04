'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, CalendarDays, RotateCw } from 'lucide-react'
import { schoolEventsService, type SchoolEvent, type SchoolEventCategory } from '@/services/school-events-service'
import styles from '@/app/school/calendar/calendar.module.css'

const categoryLabels: Record<SchoolEventCategory, string> = {
  school_event: 'School event',
  examination: 'Examination',
  holiday: 'Holiday',
  parent_teacher_meeting: 'Parent-teacher meeting',
}

function classLabel(grade: number) {
  return grade === 0 ? 'KG' : `Class ${grade}`
}

function formatEventDate(event: SchoolEvent) {
  const start = new Date(event.startsAt)
  const end = new Date(event.endsAt)
  const date = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(start)
  const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
  return start.toDateString() === end.toDateString()
    ? `${date} · ${time.format(start)}–${time.format(end)}`
    : `${new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(start)} – ${new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(end)}`
}

export function UpcomingEventsPanel({ compact = false }: { compact?: boolean }) {
  const [events, setEvents] = useState<SchoolEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let active = true
    const from = new Date()
    const to = new Date(from)
    to.setDate(to.getDate() + 90)
    setLoading(true)
    setError('')
    void schoolEventsService.list(from, to)
      .then((result) => { if (active) setEvents(result) })
      .catch((reason) => {
        if (active) setError(reason instanceof Error ? reason.message : 'Upcoming events could not be loaded.')
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [reload])

  return (
    <section className={`${styles.upcomingPanel} ${compact ? styles.upcomingPanelCompact : ''}`} aria-label="Upcoming school events" aria-busy={loading}>
      <header className={styles.upcomingHeader}>
        <span className={styles.upcomingIcon} aria-hidden="true"><CalendarDays size={18} /></span>
        <div className={styles.upcomingHeading}>
          <strong>Upcoming events</strong>
          <small>Next 90 days</small>
        </div>
        <Link className={styles.calendarLink} href="/school/calendar">
          Academic calendar <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </header>

      {loading ? (
        <div className={styles.upcomingMessage} role="status">Loading upcoming events…</div>
      ) : error ? (
        <div className={`${styles.upcomingMessage} ${styles.upcomingError}`} role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => setReload((value) => value + 1)}>
            <RotateCw size={14} aria-hidden="true" /> Retry
          </button>
        </div>
      ) : events.length === 0 ? (
        <div className={styles.upcomingMessage} role="status">
          <strong>No upcoming events</strong>
          <span>Events added to the academic calendar will appear here.</span>
        </div>
      ) : (
        <ul className={styles.upcomingList}>
          {events.slice(0, compact ? 4 : 6).map((event) => (
            <li className={styles.upcomingItem} key={event.id}>
              <span className={`${styles.eventCategoryMark} ${styles[`category_${event.category}`]}`} aria-hidden="true" />
              <div className={styles.upcomingItemCopy}>
                <strong>{event.title}</strong>
                <span>{formatEventDate(event)}</span>
                <small>{categoryLabels[event.category]} · {event.targetGrades.length ? event.targetGrades.map(classLabel).join(', ') : 'All classes'}</small>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
