import { afterAll, beforeAll, beforeEach, describe, expect, it } from '@jest/globals'
import request from 'supertest'
import { createApp } from '../../src/app'
import { School } from '../../src/models/School'
import { SchoolEvent } from '../../src/models/SchoolEvent'
import { Teacher } from '../../src/models/Teacher'
import { clearTestDatabase, connectTestDatabase, disconnectTestDatabase } from './dbTestUtils'
import { signToken } from '../../src/utils/jwt'

const app = createApp()

beforeAll(connectTestDatabase)
afterAll(disconnectTestDatabase)
beforeEach(clearTestDatabase)

const eventInput = (overrides: Record<string, unknown> = {}) => ({
  title: 'Family learning evening',
  description: 'Meet teachers and review class learning.',
  category: 'parent_teacher_meeting',
  startsAt: '2026-12-10T12:00:00.000Z',
  endsAt: '2026-12-10T14:00:00.000Z',
  targetGrades: [1, 2],
  ...overrides,
})

async function createSchool(code: string) {
  return School.create({ name: `${code} School`, code, passwordHash: 'hash', status: 'active' })
}

describe('Principal academic calendar events', () => {
  it('creates, lists, edits, and deletes events with class targeting', async () => {
    const school = await createSchool('EVENT01')
    const token = signToken({
      sub: school._id.toString(),
      role: 'SCHOOL_ADMIN',
      schoolId: school._id.toString(),
    })

    const created = await request(app)
      .post('/api/schools/events')
      .set('Authorization', `Bearer ${token}`)
      .send(eventInput())
      .expect(201)
    expect(created.body.data).toEqual(expect.objectContaining({
      title: 'Family learning evening',
      category: 'parent_teacher_meeting',
      targetGrades: [1, 2],
    }))

    const range = '?from=2026-12-01T00:00:00.000Z&to=2027-01-01T00:00:00.000Z'
    const listed = await request(app)
      .get(`/api/schools/events${range}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
    expect(listed.body.data).toHaveLength(1)
    expect(listed.body.data[0].id).toBe(created.body.data.id)

    const updated = await request(app)
      .patch(`/api/schools/events/${created.body.data.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send(eventInput({ title: 'Updated learning evening', targetGrades: [] }))
      .expect(200)
    expect(updated.body.data).toEqual(expect.objectContaining({
      title: 'Updated learning evening',
      targetGrades: [],
    }))

    await request(app)
      .delete(`/api/schools/events/${created.body.data.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200, { success: true, data: { id: created.body.data.id, deleted: true } })
    expect(await SchoolEvent.countDocuments({ schoolId: school._id })).toBe(0)
  })

  it('keeps events isolated by school and restricts event management to school admins', async () => {
    const school = await createSchool('EVENT02')
    const otherSchool = await createSchool('EVENT03')
    const adminToken = signToken({
      sub: school._id.toString(),
      role: 'SCHOOL_ADMIN',
      schoolId: school._id.toString(),
    })
    const otherAdminToken = signToken({
      sub: otherSchool._id.toString(),
      role: 'SCHOOL_ADMIN',
      schoolId: otherSchool._id.toString(),
    })
    const teacher = await Teacher.create({
      schoolId: school._id,
      name: 'Calendar Teacher',
      email: 'calendar-teacher@school.test',
      passwordHash: 'hash',
      status: 'active',
    })
    const teacherToken = signToken({
      sub: teacher._id.toString(),
      role: 'TEACHER',
      schoolId: school._id.toString(),
    })
    const created = await request(app)
      .post('/api/schools/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(eventInput())
      .expect(201)

    const range = '?from=2026-12-01T00:00:00.000Z&to=2027-01-01T00:00:00.000Z'
    const otherSchoolList = await request(app)
      .get(`/api/schools/events${range}`)
      .set('Authorization', `Bearer ${otherAdminToken}`)
      .expect(200)
    expect(otherSchoolList.body.data).toEqual([])

    await request(app)
      .patch(`/api/schools/events/${created.body.data.id}`)
      .set('Authorization', `Bearer ${otherAdminToken}`)
      .send(eventInput({ title: 'Cross-school edit attempt' }))
      .expect(404)
    await request(app)
      .delete(`/api/schools/events/${created.body.data.id}`)
      .set('Authorization', `Bearer ${otherAdminToken}`)
      .expect(404)
    await request(app)
      .get(`/api/schools/events${range}`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .expect(403)
    await request(app).get(`/api/schools/events${range}`).expect(401)
    expect(await SchoolEvent.countDocuments({ schoolId: school._id })).toBe(1)
  })

  it('rejects invalid time ranges, class targets, IDs, and oversized list ranges', async () => {
    const school = await createSchool('EVENT04')
    const token = signToken({
      sub: school._id.toString(),
      role: 'SCHOOL_ADMIN',
      schoolId: school._id.toString(),
    })

    await request(app)
      .post('/api/schools/events')
      .set('Authorization', `Bearer ${token}`)
      .send(eventInput({ endsAt: '2026-12-10T11:00:00.000Z' }))
      .expect(400)
    await request(app)
      .post('/api/schools/events')
      .set('Authorization', `Bearer ${token}`)
      .send(eventInput({ targetGrades: [1, 11] }))
      .expect(400)
    await request(app)
      .post('/api/schools/events')
      .set('Authorization', `Bearer ${token}`)
      .send(eventInput({ targetGrades: [1, 1] }))
      .expect(400)
    await request(app)
      .patch('/api/schools/events/not-an-object-id')
      .set('Authorization', `Bearer ${token}`)
      .send(eventInput())
      .expect(404)
    await request(app)
      .get('/api/schools/events?from=2026-01-01T00:00:00.000Z&to=2027-02-01T00:00:00.000Z')
      .set('Authorization', `Bearer ${token}`)
      .expect(400)

    expect(await SchoolEvent.countDocuments({ schoolId: school._id })).toBe(0)
  })
})
