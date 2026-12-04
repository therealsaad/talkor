import {
  createEventSchema,
  createMilestoneSchema,
  createPeriodSchema,
  updateEventSchema,
  updateMilestoneSchema,
} from '../../src/schemas/school-admin-modules.schema'

const id = '507f1f77bcf86cd799439011'

describe('School Admin module request schemas', () => {
  it('accepts a bounded academic period and rejects reversed or malformed dates', () => {
    expect(createPeriodSchema.safeParse({
      body: {
        label: 'Term 1',
        academicYear: '2026-27',
        startDate: '2026-09-01',
        endDate: '2027-01-31',
      },
    }).success).toBe(true)
    expect(createPeriodSchema.safeParse({
      body: {
        label: 'Term 1',
        academicYear: '2026-27',
        startDate: '2026-02-30',
        endDate: '2026-01-01',
      },
    }).success).toBe(false)
  })

  it('requires valid ISO event datetimes and constrained audience fields', () => {
    const body = {
      title: 'School assembly',
      category: 'school',
      startsAt: '2026-10-12T08:00:00.000Z',
      endsAt: '2026-10-12T09:00:00.000Z',
      allDay: false,
      grades: [1],
      sections: [{ grade: 1, className: '1A' }],
      teacherIds: [id],
    }
    expect(createEventSchema.safeParse({ body }).success).toBe(true)
    expect(createEventSchema.safeParse({
      body: { ...body, startsAt: 'next Monday' },
    }).success).toBe(false)
    expect(createEventSchema.safeParse({
      body: { ...body, teacherIds: ['invalid'] },
    }).success).toBe(false)
  })

  it('requires valid curriculum links and permits explicitly clearing optional edit links', () => {
    expect(createMilestoneSchema.safeParse({
      body: {
        title: 'Finish unit',
        grade: 2,
        targetDate: '2026-11-30',
        levelId: id,
      },
    }).success).toBe(true)
    expect(createMilestoneSchema.safeParse({
      body: { title: 'Bad grade', grade: 11, targetDate: '2026-11-30' },
    }).success).toBe(false)
    expect(updateMilestoneSchema.safeParse({
      params: { id },
      body: { levelId: null, lessonId: null, sectionName: null, periodId: null },
    }).success).toBe(true)
    expect(updateEventSchema.safeParse({
      params: { id },
      body: { periodId: null },
    }).success).toBe(true)
  })
})
