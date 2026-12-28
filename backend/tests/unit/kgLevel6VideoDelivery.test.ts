import { promises as fs } from 'node:fs'
import { resolve } from 'node:path'
import {
  issueKGLevel6PlaybackTicket,
  verifyKGLevel6PlaybackTicket,
} from '../../src/services/kg-level6-video.service'

describe('KG Level 6 local video delivery', () => {
  it('uses the copied local MP4 and recognizes a valid MP4 signature', async () => {
    const path = resolve(__dirname, '../../../client/public/lessons/kg/level-06/vowels-introduction.mp4')
    const stats = await fs.stat(path)
    expect(stats.isFile()).toBe(true)
    expect(stats.size).toBeGreaterThan(12)
    expect((await fs.readFile(path)).toString('ascii', 4, 8)).toBe('ftyp')
  })

  it('binds completion to the student, school, role and expiry', () => {
    const now = 1_800_000_000_000
    const student = issueKGLevel6PlaybackTicket({
      subjectId: '64b000000000000000000001',
      schoolId: '64b000000000000000000002',
      role: 'STUDENT',
      level: 6,
    }, now)
    expect(verifyKGLevel6PlaybackTicket(student, {
      subjectId: '64b000000000000000000001',
      schoolId: '64b000000000000000000002',
      role: 'STUDENT',
    }, now)).toBe(true)
    const actor = { subjectId: '64b000000000000000000001', schoolId: '64b000000000000000000002', role: 'STUDENT' } as const
    expect(verifyKGLevel6PlaybackTicket(student, { ...actor, role: 'TEACHER' }, now)).toBe(false)
    expect(verifyKGLevel6PlaybackTicket(student, { ...actor, schoolId: 'other' }, now)).toBe(false)
    expect(verifyKGLevel6PlaybackTicket(student, actor, now + 301_000)).toBe(false)
  })
})
