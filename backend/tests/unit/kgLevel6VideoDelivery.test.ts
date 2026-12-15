import { promises as fs } from 'node:fs'
import { resolve } from 'node:path'
import {
  isKGLevel6VideoAvailable,
  issueKGLevel6PlaybackTicket,
  openKGLevel6Video,
  verifyKGLevel6PlaybackTicket,
  verifyKGLevel6StreamTicket,
} from '../../src/services/kg-level6-video.service'

describe('KG Level 6 local video delivery', () => {
  it('uses the copied local MP4 and recognizes a valid MP4 signature', async () => {
    const path = resolve(__dirname, '../../private-media/kg/level-06/vowels-introduction.mp4')
    const stats = await fs.stat(path)
    expect(stats.isFile()).toBe(true)
    expect(stats.size).toBeGreaterThan(12)
    await expect(isKGLevel6VideoAvailable()).resolves.toBe(true)
  })

  it('supports a browser-compatible MP4 byte range', async () => {
    const result = await openKGLevel6Video('bytes=0-99')
    expect(result.statusCode).toBe(206)
    expect(result.headers).toMatchObject({
      'Accept-Ranges': 'bytes',
      'Content-Type': 'video/mp4',
      'Cross-Origin-Resource-Policy': 'cross-origin',
    })
    expect(result.headers['Content-Range']).toMatch(/^bytes 0-99\/\d+$/)
  })

  it('sets the cross-origin streaming policy on full video responses too', async () => {
    const result = await openKGLevel6Video()
    expect(result.statusCode).toBe(200)
    expect(result.headers).toMatchObject({
      'Accept-Ranges': 'bytes',
      'Content-Type': 'video/mp4',
      'Cross-Origin-Resource-Policy': 'cross-origin',
    })
  })

  it('rejects malformed and out-of-bounds ranges', async () => {
    await expect(openKGLevel6Video('items=0-99')).resolves.toMatchObject({ statusCode: 416 })
    await expect(openKGLevel6Video('bytes=999999999-999999999')).resolves.toMatchObject({ statusCode: 416 })
  })

  it('issues and verifies short-lived, role-bound student and staff tickets', () => {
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
    expect(verifyKGLevel6StreamTicket(student, 'STUDENT', now)).toBe(true)
    expect(verifyKGLevel6StreamTicket(student, 'TEACHER', now)).toBe(false)
  })
})
