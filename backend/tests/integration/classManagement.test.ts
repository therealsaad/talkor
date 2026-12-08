import { afterAll, beforeAll, beforeEach, describe, expect, it } from '@jest/globals'
import mongoose from 'mongoose'
import request from 'supertest'
import { createApp } from '../../src/app'
import { ActivityAttempt } from '../../src/models/ActivityAttempt'
import { KGClassAssignment } from '../../src/models/KGClassAssignment'
import { School } from '../../src/models/School'
import { Student } from '../../src/models/Student'
import { Teacher } from '../../src/models/Teacher'
import { clearTestDatabase, connectTestDatabase, disconnectTestDatabase } from './dbTestUtils'
import { signToken } from '../../src/utils/jwt'

const app = createApp()

beforeAll(connectTestDatabase)
afterAll(disconnectTestDatabase)
beforeEach(clearTestDatabase)

describe('Principal class management data', () => {
  it('filters assigned teachers by grade and returns only the KG-A primary assignment', async () => {
    const school = await School.create({
      name: 'Teacher Scope School', code: 'CLSMG01', passwordHash: 'hash', status: 'active',
    })
    const gradeOne = new mongoose.Types.ObjectId()
    const gradeTwo = new mongoose.Types.ObjectId()
    const mixed = await Teacher.create({
      schoolId: school._id, name: 'Mixed Teacher', email: 'mixed@school.test', passwordHash: 'hash',
      status: 'active', assignedClasses: [
        { classId: gradeOne, grade: 1, className: 'Class 1', sectionName: '1A' },
        { classId: gradeTwo, grade: 2, className: 'Class 2', sectionName: '2A' },
      ],
    })
    await Teacher.create({
      schoolId: school._id, name: 'Class 2 Teacher', email: 'class2@school.test', passwordHash: 'hash',
      status: 'active', assignedClasses: [{ classId: gradeTwo, grade: 2, className: 'Class 2' }],
    })
    await Teacher.create({
      schoolId: school._id, name: 'Legacy Class 1 Teacher', email: 'legacy@school.test', passwordHash: 'hash',
      status: 'active', assignedClassId: gradeOne, assignedGrade: 1, assignedClassName: 'Class 1',
    })
    const kgPrimary = await Teacher.create({
      schoolId: school._id, name: 'KG Primary', email: 'kg-primary@school.test', passwordHash: 'hash',
      status: 'active', teacherScope: 'KG_A',
    })
    await Teacher.create({
      schoolId: school._id, name: 'Unassigned KG Teacher', email: 'kg-other@school.test', passwordHash: 'hash',
      status: 'active', teacherScope: 'KG_A',
    })
    await KGClassAssignment.create({
      schoolId: school._id, grade: 0, className: 'KG-A', primaryTeacherId: kgPrimary._id,
    })

    const token = signToken({ sub: school._id.toString(), role: 'SCHOOL_ADMIN', schoolId: school._id.toString() })
    const classOne = await request(app)
      .get('/api/teachers?grade=1')
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
    expect(classOne.body.data.map((teacher: { id: string }) => teacher.id).sort()).toEqual(
      [mixed._id.toString(), (await Teacher.findOne({ email: 'legacy@school.test' }))!._id.toString()].sort(),
    )
    expect(classOne.body.data.find((teacher: { id: string }) => teacher.id === mixed._id.toString()).assignedClasses)
      .toEqual([expect.objectContaining({ grade: 1, className: 'Class 1' })])

    const kindergarten = await request(app)
      .get('/api/teachers?grade=0')
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
    expect(kindergarten.body.data).toEqual([
      expect.objectContaining({
        id: kgPrimary._id.toString(),
        assignedClasses: [{ grade: 0, className: 'KG-A' }],
      }),
    ])
    await request(app).get('/api/teachers?grade=11').set('Authorization', `Bearer ${token}`).expect(400)
  })

  it('filters learning activity and analytics by the requested grade on the server', async () => {
    const school = await School.create({
      name: 'Activity Scope School', code: 'CLSMG02', passwordHash: 'hash', status: 'active',
    })
    const adminToken = signToken({ sub: school._id.toString(), role: 'SCHOOL_ADMIN', schoolId: school._id.toString() })
    const teacher = await Teacher.create({
      schoolId: school._id, name: 'Class 1 Teacher', email: 'class1@school.test',
      passwordHash: 'hash', status: 'active', assignedClasses: [{
        classId: new mongoose.Types.ObjectId(), grade: 1, className: 'Class 1',
      }],
    })
    const teacherToken = signToken({ sub: teacher._id.toString(), role: 'TEACHER', schoolId: school._id.toString() })
    const classOneStudent = await Student.create({
      schoolId: school._id, teacherId: teacher._id, fullName: 'Class One Learner',
      rollNumber: '1', grade: 1, className: '1A', passwordHash: 'hash', avatarType: 'BOY',
    })
    const classTwoStudent = await Student.create({
      schoolId: school._id, fullName: 'Class Two Learner',
      rollNumber: '1', grade: 2, className: '2A', passwordHash: 'hash', avatarType: 'GIRL',
    })
    const otherSchool = await School.create({
      name: 'Other School', code: 'CLSMG03', passwordHash: 'hash', status: 'active',
    })
    await Student.create({
      schoolId: otherSchool._id, fullName: 'Other School Learner',
      rollNumber: '1', grade: 1, className: '1A', passwordHash: 'hash', avatarType: 'BOY',
    })
    const attempt = (studentId: mongoose.Types.ObjectId) => ({
      studentId,
      activityId: new mongoose.Types.ObjectId(),
      lessonId: new mongoose.Types.ObjectId(),
      levelId: new mongoose.Types.ObjectId(),
      classId: new mongoose.Types.ObjectId(),
      answer: 'recorded answer',
      normalizedAnswer: 'recorded answer',
      correct: true,
      score: 90,
      attemptNumber: 1,
      startedAt: new Date(Date.now() - 1000),
      submittedAt: new Date(),
      timeTakenMs: 1000,
      hintsUsed: 0,
    })
    await ActivityAttempt.create([attempt(classOneStudent._id), attempt(classTwoStudent._id)])

    const classOneActivities = await request(app)
      .get('/api/schools/classes/activities?grade=1')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200)
    expect(classOneActivities.body.data.map((activity: { studentName: string }) => activity.studentName))
      .toEqual(['Class One Learner'])

    const teacherActivities = await request(app)
      .get('/api/schools/classes/activities')
      .set('Authorization', `Bearer ${teacherToken}`)
      .expect(200)
    expect(teacherActivities.body.data.map((activity: { studentName: string }) => activity.studentName))
      .toEqual(['Class One Learner'])

    const progress = await request(app)
      .get('/api/analytics/learning-progress/overview?grade=1')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200)
    expect(progress.body.data.metrics.enrolledStudents).toBe(1)
    expect(progress.body.data.metrics.teacherCount).toBe(1)

    const analytics = await request(app)
      .get('/api/analytics/overview?grade=1')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200)
    expect(analytics.body.data.gradeBreakdown).toEqual([
      expect.objectContaining({ grade: 1, studentCount: 1, attemptedStudentCount: 1 }),
    ])
    expect(analytics.body.data.gradeBreakdown).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ grade: 2 })]),
    )

    await request(app).get('/api/schools/classes/activities?grade=3').set('Authorization', `Bearer ${adminToken}`)
      .expect(200, { success: true, data: [] })
    await request(app).get('/api/schools/classes/activities?grade=11').set('Authorization', `Bearer ${adminToken}`).expect(400)
    await request(app).get('/api/schools/classes/activities?grade=1').expect(401)
  })

  it('returns real class roster totals, excludes invalid KG labels, and protects the summary endpoint', async () => {
    const school = await School.create({
      name: 'Roster Summary School', code: 'CLSMG04', passwordHash: 'hash', status: 'active',
    })
    const adminToken = signToken({ sub: school._id.toString(), role: 'SCHOOL_ADMIN', schoolId: school._id.toString() })
    const teacher = await Teacher.create({
      schoolId: school._id, name: 'Teacher', email: 'teacher@summary.test', passwordHash: 'hash', status: 'active',
    })
    const teacherToken = signToken({ sub: teacher._id.toString(), role: 'TEACHER', schoolId: school._id.toString() })
    await Student.create([
      { schoolId: school._id, fullName: 'KG Learner', rollNumber: '1', grade: 0, className: 'KG-A', passwordHash: 'hash', avatarType: 'BOY' },
      { schoolId: school._id, fullName: 'Invalid KG Label', rollNumber: '2', grade: 0, className: 'Other', passwordHash: 'hash', avatarType: 'BOY' },
      { schoolId: school._id, fullName: 'Active Class 1', rollNumber: '1', grade: 1, className: '1A', passwordHash: 'hash', avatarType: 'GIRL', status: 'active' },
      { schoolId: school._id, fullName: 'Inactive Class 1', rollNumber: '2', grade: 1, className: '1A', passwordHash: 'hash', avatarType: 'BOY', status: 'inactive' },
      { schoolId: school._id, fullName: 'Class 2', rollNumber: '1', grade: 2, className: '2A', passwordHash: 'hash', avatarType: 'GIRL' },
    ])

    const summary = await request(app)
      .get('/api/schools/classes/summary')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200)
    expect(summary.body.data.totalStudents).toBe(4)
    expect(summary.body.data.classes).toEqual([
      { grade: 0, totalStudents: 1, activeStudents: 1, inactiveStudents: 0 },
      { grade: 1, totalStudents: 2, activeStudents: 1, inactiveStudents: 1 },
      { grade: 2, totalStudents: 1, activeStudents: 1, inactiveStudents: 0 },
    ])
    await request(app).get('/api/schools/classes/summary').set('Authorization', `Bearer ${teacherToken}`).expect(403)
    await request(app).get('/api/schools/classes/summary').expect(401)
  })
})
