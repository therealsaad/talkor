import { describe, expect, it } from '@jest/globals'
import {
  createTeachingPlanSchema,
  resourceListQuerySchema,
  startTeachingSessionSchema,
  teachingCalendarQuerySchema,
  updateTeachingPlanSchema,
  updateTeachingSessionNotesSchema,
} from '../../src/schemas/teacher-portal.schema'

const id = '64b000000000000000000001'

describe('Teacher Portal request contracts', () => {
  it('requires a level reference when a lesson is selected and bounds plan duration', () => {
    expect(createTeachingPlanSchema.safeParse({
      body: {
        classId: id,
        lessonId: id,
        title: 'Lesson plan',
        plannedAt: '2026-10-13T10:00:00.000Z',
        durationMinutes: 30,
        status: 'scheduled',
      },
    }).success).toBe(false)

    expect(createTeachingPlanSchema.safeParse({
      body: {
        classId: id,
        title: 'Lesson plan',
        plannedAt: '2026-10-13T10:00:00.000Z',
        durationMinutes: 300,
        status: 'scheduled',
      },
    }).success).toBe(false)
  })

  it('coerces resource paging parameters while rejecting unbounded page sizes', () => {
    const parsed = resourceListQuerySchema.parse({ query: { page: '2', limit: '40' } })
    expect(parsed.query).toMatchObject({ page: 2, limit: 40, type: 'all', collection: 'all' })
    expect(resourceListQuerySchema.safeParse({ query: { limit: '1000' } }).success).toBe(false)
  })

  it('accepts completed plans and lesson-specific resource filters while bounding session notes', () => {
    expect(updateTeachingPlanSchema.safeParse({
      params: { id },
      body: { status: 'completed' },
    }).success).toBe(true)
    expect(resourceListQuerySchema.parse({ query: { lessonId: id } }).query.lessonId).toBe(id)
    expect(updateTeachingSessionNotesSchema.safeParse({
      params: { id },
      body: { notes: '  Remember the visual prompt.  ' },
    })).toMatchObject({ success: true, data: { body: { notes: 'Remember the visual prompt.' } } })
    expect(updateTeachingSessionNotesSchema.safeParse({
      params: { id },
      body: { notes: 'x'.repeat(4001) },
    }).success).toBe(false)
  })

  it('validates calendar date ranges and includes completed plan status', () => {
    const from = '2026-10-13T00:00:00.000Z'
    const to = '2026-10-13T23:59:59.999Z'
    expect(teachingCalendarQuerySchema.safeParse({ query: { from, to, status: 'completed' } }).success).toBe(true)
    expect(teachingCalendarQuerySchema.safeParse({ query: { from: to, to: from } }).success).toBe(false)
  })

  it('keeps classroom session scope to a validated class and published lesson ID', () => {
    expect(startTeachingSessionSchema.safeParse({
      body: { classId: id, lessonId: id, sectionName: '1A' },
    }).success).toBe(true)
    expect(startTeachingSessionSchema.safeParse({
      body: { classId: 'not-an-id', lessonId: id },
    }).success).toBe(false)
  })
})
