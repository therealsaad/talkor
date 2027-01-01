// These HTTP contract fixtures use a signed active teacher without a database.
jest.mock('../../src/models/Teacher', () => ({
  Teacher: { findOne: () => ({ select: () => ({ lean: async () => ({ authVersion: 0 }) }) }) },
}))
import request from 'supertest'
import { createApp } from '../../src/app'
import { signToken } from '../../src/utils/jwt'

const app = createApp()

describe('lesson video route authentication', () => {
  it('rejects requests without a bearer token', async () => {
    await request(app)
      .get('/api/lesson-videos/kg-level-06-vowels-introduction/playback')
      .expect(401)
  })

  it('rejects authenticated non-student roles', async () => {
    const token = signToken({
      sub: '64b000000000000000000001',
      schoolId: '64b000000000000000000002',
      role: 'TEACHER',
      sv: 0,
    })
    await request(app)
      .get('/api/lesson-videos/kg-level-06-vowels-introduction/playback')
      .set('Authorization', 'Bearer ' + token)
      .expect(403)
  })
})
