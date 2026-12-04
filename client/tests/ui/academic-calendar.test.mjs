import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

const read = (file) => readFile(new URL(file, import.meta.url), 'utf8')
const page = await read('../../app/school/calendar/page.tsx')
const styles = await read('../../app/school/calendar/calendar.module.css')
const service = await read('../../services/school-events-service.ts')
const shell = await read('../../components/school/school-shell.tsx')
const layout = await read('../../app/school/layout.tsx')
const dashboard = await read('../../app/school/dashboard/page.tsx')
const upcomingPanel = await read('../../components/school/upcoming-events-panel.tsx')
const apiRoutes = await read('../../../backend/src/routes/school-events.routes.ts')
const eventService = await read('../../../backend/src/services/school-events.service.ts')
const eventSchema = await read('../../../backend/src/schemas/school-event.schema.ts')
const backendTest = await read('../../../backend/tests/integration/schoolEvents.test.ts')

test('principal calendar exposes month, week and day views with responsive event targeting', () => {
  assert.match(page, /type CalendarView = 'month' \| 'week' \| 'day'/)
  assert.match(page, /\['month', 'week', 'day'\]/)
  assert.match(page, /Filter events by class/)
  assert.match(page, /targetGrades\.includes\(Number\(selectedGrade\)\)/)
  assert.match(page, /value="all">All classes/)
  assert.match(page, /Array\.from\(\{ length: 11 \}/)
  assert.match(page, /Applies to/)
  assert.match(page, /school-wide event/)
  assert.match(styles, /@media \(max-width: 600px\)/)
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)/)
})

test('calendar uses live school event API for create, update, delete and date-range listing', () => {
  assert.match(service, /apiClient\(`\/schools\/events\?\$\{query\.toString\(\)\}`\)/)
  assert.match(service, /method: 'POST'/)
  assert.match(service, /method: 'PATCH'/)
  assert.match(service, /method: 'DELETE'/)
  assert.match(page, /schoolEventsService\.list\(range\.start, range\.end\)/)
  assert.match(page, /schoolEventsService\.create\(input\)/)
  assert.match(page, /schoolEventsService\.update\(editingEventId, input\)/)
  assert.match(page, /schoolEventsService\.delete\(event\.id\)/)
  assert.match(page, /End date and time must be after the start date and time/)
  assert.match(page, /categories:|parent_teacher_meeting/)
})

test('calendar navigation is administrator-only and dashboard preserves the AI assistant', () => {
  assert.match(shell, /href: '\/school\/calendar', label: 'Academic Calendar'/)
  assert.match(layout, /pathname\.startsWith\('\/school\/calendar'\)/)
  assert.match(dashboard, /<UpcomingEventsPanel compact \/>/)
  assert.match(upcomingPanel, /schoolEventsService\.list\(from, to\)/)
  assert.match(upcomingPanel, /No upcoming events/)
  assert.match(upcomingPanel, /role="alert"/)
  assert.match(shell, /Talkora AI/)
  assert.match(shell, /educatorAIService\.ask\(message\)/)
})

test('backend calendar endpoints enforce admin role, date validation, and school isolation', () => {
  assert.match(apiRoutes, /router\.use\(authenticate, requireRole\('SCHOOL_ADMIN'\)\)/)
  assert.match(apiRoutes, /router\.(get|post|patch|delete)/)
  assert.match(eventService, /schoolId,\s*startsAt:/)
  assert.match(eventService, /\{ _id: eventId, schoolId \}/)
  assert.match(eventSchema, /endsAt.*after|End time must be after start time/)
  assert.match(backendTest, /isolated by school/)
  assert.match(backendTest, /restricts event management to school admins/)
  assert.match(backendTest, /creates, lists, edits, and deletes events with class targeting/)
})
