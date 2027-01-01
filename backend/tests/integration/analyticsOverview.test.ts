import { afterAll, beforeAll, beforeEach, describe, expect, it } from '@jest/globals'
import mongoose from 'mongoose'
import { LearningEvent } from '../../src/models/LearningEvent'
import { VoiceSession } from '../../src/models/VoiceSession'
import { recordSpokenReportEvent } from '../../src/services/spoken-report-event'
import { ActivityAttempt } from '../../src/models/ActivityAttempt'
import { Student } from '../../src/models/Student'
import { CurriculumClass } from '../../src/models/CurriculumClass'
import { Level } from '../../src/models/Level'
import { Progress } from '../../src/models/Progress'
import { MistakeRecord } from '../../src/models/MistakeRecord'
import { learningTimePulse, measuredTimeByStudent } from '../../src/services/learning-time.service'
import { evidenceReport } from '../../src/services/reporting-evidence.service'
import { AnalyticsService } from '../../src/services/analytics.service'
import { StudentService } from '../../src/services/student.service'
import { Teacher } from '../../src/models/Teacher'
import { clearTestDatabase, connectTestDatabase, disconnectTestDatabase } from './dbTestUtils'

describe('Educator grade reports', () => {
  beforeAll(connectTestDatabase)
  afterAll(disconnectTestDatabase)
  beforeEach(clearTestDatabase)

  it('shows no attempts separately from a low score and scopes teacher data', async () => {
    const schoolId = new mongoose.Types.ObjectId()
    const teacherId = new mongoose.Types.ObjectId()
    await Teacher.create({
      _id: teacherId, schoolId, name: 'Sana Teacher', email: 'sana-teacher@school.test',
      passwordHash: 'hash', status: 'active',
    })
    const [attempted] = await Student.create([
      { schoolId, teacherId, fullName: 'Sana', rollNumber: '1', passwordHash: 'hash', grade: 4, avatarType: 'GIRL' },
      { schoolId, fullName: 'Saad', rollNumber: '2', passwordHash: 'hash', grade: 4, avatarType: 'BOY' },
      { schoolId, fullName: 'Ali', rollNumber: '3', passwordHash: 'hash', grade: 5, avatarType: 'BOY' },
    ])
    const now = new Date()
    await ActivityAttempt.create({
      studentId: attempted._id,
      activityId: new mongoose.Types.ObjectId(),
      lessonId: new mongoose.Types.ObjectId(),
      levelId: new mongoose.Types.ObjectId(),
      classId: new mongoose.Types.ObjectId(),
      answer: 'I like cricket.',
      normalizedAnswer: 'i like cricket',
      correct: true,
      score: 80,
      attemptNumber: 1,
      startedAt: new Date(now.getTime() - 1000),
      submittedAt: now,
      timeTakenMs: 1000,
      hintsUsed: 0,
    })

    const school = await AnalyticsService.analyticsOverview(schoolId.toString())
    expect(school.totalAttempts).toBe(1)
    expect(school.gradeBreakdown).toEqual([
      expect.objectContaining({ grade: 4, studentCount: 2, attemptedStudentCount: 1, avgAccuracy: 80 }),
      expect.objectContaining({ grade: 5, studentCount: 1, attemptedStudentCount: 0, avgAccuracy: 0 }),
    ])

    const teacher = await AnalyticsService.analyticsOverview(schoolId.toString(), teacherId.toString())
    expect(teacher.gradeBreakdown).toEqual([
      expect.objectContaining({ grade: 4, studentCount: 1, attemptedStudentCount: 1, avgAccuracy: 80 }),
    ])
  })

  it('filters analytics and weakest skills by division without crossing school boundaries', async () => {
    const schoolId = new mongoose.Types.ObjectId()
    const otherSchoolId = new mongoose.Types.ObjectId()
    const [divisionA, divisionB, otherSchoolDivisionA] = await Student.create([
      { schoolId, fullName: 'Division A', rollNumber: 'A1', passwordHash: 'hash', grade: 4, division: 'A', avatarType: 'GIRL' },
      { schoolId, fullName: 'Division B', rollNumber: 'B1', passwordHash: 'hash', grade: 4, division: 'B', avatarType: 'BOY' },
      { schoolId: otherSchoolId, fullName: 'External Division A', rollNumber: 'A1', passwordHash: 'hash', grade: 4, division: 'A', avatarType: 'BOY' },
    ])
    const makeAttempt = (studentId: mongoose.Types.ObjectId, score: number) => ({
      studentId,
      activityId: new mongoose.Types.ObjectId(),
      lessonId: new mongoose.Types.ObjectId(),
      levelId: new mongoose.Types.ObjectId(),
      classId: new mongoose.Types.ObjectId(),
      answer: 'recorded answer',
      normalizedAnswer: 'recorded answer',
      correct: true,
      score,
      attemptNumber: 1,
      startedAt: new Date(Date.now() - 1000),
      submittedAt: new Date(),
      timeTakenMs: 1000,
      hintsUsed: 0,
    })
    await ActivityAttempt.create([
      makeAttempt(divisionA._id, 80),
      makeAttempt(divisionB._id, 60),
      makeAttempt(otherSchoolDivisionA._id, 100),
    ])
    await MistakeRecord.create([
      { studentId: divisionA._id, skill: 'division-a-skill', expected: 'correct', actual: 'wrong', lastOccurredAt: new Date() },
      { studentId: divisionB._id, skill: 'division-b-skill', expected: 'correct', actual: 'wrong', lastOccurredAt: new Date() },
      { studentId: otherSchoolDivisionA._id, skill: 'external-skill', expected: 'correct', actual: 'wrong', lastOccurredAt: new Date() },
    ])

    const selectedDivision = await AnalyticsService.analyticsOverview(schoolId.toString(), undefined, 4, 'A')
    expect(selectedDivision.totalAttempts).toBe(1)
    expect(selectedDivision.gradeBreakdown).toEqual([
      expect.objectContaining({ grade: 4, studentCount: 1, attemptedStudentCount: 1, avgAccuracy: 80 }),
    ])
    const gradeWide = await AnalyticsService.analyticsOverview(schoolId.toString(), undefined, 4)
    expect(gradeWide.totalAttempts).toBe(2)
    expect(gradeWide.gradeBreakdown).toEqual([
      expect.objectContaining({ grade: 4, studentCount: 2, attemptedStudentCount: 2 }),
    ])

    const divisionSkills = await AnalyticsService.weakestSkillsForSchool(schoolId.toString(), 5, undefined, 4, 'A')
    expect(divisionSkills.map((row) => row.skill)).toEqual(['division-a-skill'])
    const gradeWideSkills = await AnalyticsService.weakestSkillsForSchool(schoolId.toString(), 5, undefined, 4)
    expect(gradeWideSkills.map((row) => row.skill).sort()).toEqual(['division-a-skill', 'division-b-skill'])
    expect(gradeWideSkills.map((row) => row.skill)).not.toContain('external-skill')
  })

  it('calculates overview progress from the grade curriculum length', async () => {
    const schoolId = new mongoose.Types.ObjectId()
    const student = await Student.create({ schoolId, fullName: 'Sam', rollNumber: '1', passwordHash: 'hash', grade: 4, avatarType: 'BOY' })
    const klass = await CurriculumClass.create({ grade: 4, name: 'Class 4', order: 1 })
    const [first] = await Level.create([
      { classId: klass._id, number: 1, order: 1, title: 'First', place: 'School', status: 'active' },
      { classId: klass._id, number: 2, order: 2, title: 'Second', place: 'School', status: 'active' },
    ])
    await Progress.create({ studentId: student._id, classId: klass._id, levels: [{ levelId: first._id, status: 'completed', lessons: [] }] })

    const overview = await AnalyticsService.schoolOverview(schoolId.toString())
    expect(overview.averageProgress).toBe(50)
    const detail = await AnalyticsService.studentDetail(schoolId.toString(), student._id.toString())
    expect(detail?.progress.totalLevels).toBe(2)
    const listing = await StudentService.list({ schoolId: schoolId.toString(), page: 1, limit: 10 })
    expect(listing.students[0].progress.totalLevels).toBe(2)
  })
  it('credits server-observed slots once, totals class and division time, and authorizes parent reports', async () => {
    const schoolId = new mongoose.Types.ObjectId()
    const otherSchool = new mongoose.Types.ObjectId()
    const teacherId = new mongoose.Types.ObjectId()
    await Teacher.create({ _id: teacherId, schoolId, name: 'Reporting teacher', email: 'reporter@school.test', passwordHash: 'hash', status: 'active' })
    const [first, second, external] = await Student.create([
      { schoolId, teacherId, fullName: 'Learner A', rollNumber: 'A1', passwordHash: 'hash', grade: 4, division: 'A', avatarType: 'GIRL' },
      { schoolId, fullName: 'Learner B', rollNumber: 'B1', passwordHash: 'hash', grade: 4, division: 'B', avatarType: 'BOY' },
      { schoolId: otherSchool, fullName: 'Other school', rollNumber: 'A1', passwordHash: 'hash', grade: 4, division: 'A', avatarType: 'BOY' },
    ])
    const start = Date.now() - 120_000
    const sid = schoolId.toString()
    const a = first._id.toString()
    const b = second._id.toString()
    const receipt = await learningTimePulse(sid, a, null, start)
    expect(receipt.credited).toBe(false)
    const next = await learningTimePulse(sid, a, receipt.receipt, start + 30_000)
    await Promise.all([learningTimePulse(sid, a, receipt.receipt, start + 31_000), learningTimePulse(sid, a, receipt.receipt, start + 32_000)])
    await learningTimePulse(sid, a, next.receipt, start + 60_000)
    expect((await learningTimePulse(sid, b, receipt.receipt, start + 30_000)).credited).toBe(false)
    const own = await learningTimePulse(sid, b, null, start)
    await learningTimePulse(sid, b, own.receipt, start + 30_000)
    const measured = await measuredTimeByStudent(sid, [first._id, second._id, external._id])
    expect(measured.get(a)?.seconds).toBe(60)
    expect(measured.get(b)?.seconds).toBe(30)
    expect(measured.has(external._id.toString())).toBe(false)
    const all = await AnalyticsService.analyticsOverview(sid)
    expect(all.measuredLearningTime.seconds).toBe(90)
    expect(all.classBreakdown.map(row => [row.division, row.measuredLearningTime.seconds])).toEqual([['A',60],['B',30]])
    await LearningEvent.create({ studentId: first._id, type: 'voice_session_started' })
    await LearningEvent.create({ studentId: external._id, type: 'voice_session_started' })
    await LearningEvent.create({ studentId: first._id, type: 'login' })
    await VoiceSession.create({ studentId: first._id, status: 'completed', provider: 'test', startedAt: new Date(start), endedAt: new Date(start+5000), duration: 5000 })
    await VoiceSession.create({ studentId: external._id, status: 'completed', provider: 'test', startedAt: new Date(start), endedAt: new Date(start+10000), duration: 10000 })
    const actor = { id: a, role: 'STUDENT' }
    await recordSpokenReportEvent(actor, 'spoken-v2-g04-l01-s01', 'test-receipt')
    await recordSpokenReportEvent(actor, 'spoken-v2-g04-l01-s01', 'test-receipt')
    expect(await LearningEvent.countDocuments({ studentId: first._id, type: 'spoken_step_acknowledged' })).toBe(1)
    const report = await evidenceReport(sid, teacherId.toString(), 'TEACHER', { period: 'weekly', studentId: a })
    expect(report.trend.reduce((n,row) => n+row.lessonSeconds,0)).toBe(60)
    expect(report.trend.reduce((n,row) => n+row.voiceSessions,0)).toBe(1)
    expect(report.trend.reduce((n,row) => n+row.voiceSeconds,0)).toBe(5)
    expect(report.trend.reduce((n,row) => n+row.classroomEvents,0)).toBe(2)
    expect(report.trend.reduce((n,row) => n+row.speakingSteps,0)).toBe(1)
    expect(report.cohorts).toEqual([expect.objectContaining({ grade: 4, division: 'A', enrolled: 1, active: 1, lessonTime: { seconds: 60, tracked: 1 } })])
    expect(report.metrics.learningTime.seconds).toBe(60)
    expect(report.metrics.correctRate).toBeNull()
    expect(report.metrics.enrolled).toBe(1)
    expect(report.student?.fullName).toBe('Learner A')
    await expect(evidenceReport(sid, teacherId.toString(), 'TEACHER', { period: 'weekly', studentId: b })).rejects.toThrow()
    await expect(evidenceReport(sid, teacherId.toString(), 'SCHOOL_ADMIN', { period: 'weekly', studentId: external._id.toString() })).rejects.toThrow()
  })

})
