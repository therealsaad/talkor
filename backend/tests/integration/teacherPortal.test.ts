import request from 'supertest'
import { createApp } from '../../src/app'
import { AcademicEvent } from '../../src/models/AcademicEvent'
import { Activity } from '../../src/models/Activity'
import { CurriculumClass } from '../../src/models/CurriculumClass'
import { CurriculumMilestone } from '../../src/models/CurriculumMilestone'
import { KGClassAssignment } from '../../src/models/KGClassAssignment'
import { Lesson } from '../../src/models/Lesson'
import { Level } from '../../src/models/Level'
import { School } from '../../src/models/School'
import { Student } from '../../src/models/Student'
import { Teacher } from '../../src/models/Teacher'
import { TeacherResourceUsage } from '../../src/models/TeacherResourceUsage'
import { TeacherTeachingPlan } from '../../src/models/TeacherTeachingPlan'
import { TeacherTeachingSession } from '../../src/models/TeacherTeachingSession'
import { CurriculumMonitoringService } from '../../src/services/curriculum-monitoring.service'
import { signToken } from '../../src/utils/jwt'
import { clearTestDatabase, connectTestDatabase, disconnectTestDatabase } from './dbTestUtils'

const app = createApp()
let schoolSequence = 0

beforeAll(connectTestDatabase)
afterAll(disconnectTestDatabase)
afterEach(clearTestDatabase)

async function seedSchool() {
  return School.create({
    name: 'Teacher Portal Test School',
    code: `TP${String(++schoolSequence).padStart(6, '0')}`,
    passwordHash: 'test-school-password-hash',
    status: 'active',
  })
}

function teacherToken(teacherId: string, schoolId: string) {
  return signToken({ sub: teacherId, role: 'TEACHER', schoolId })
}

async function seedCurriculum(grade: number, status: 'active' | 'draft' = 'active') {
  const curriculumClass = await CurriculumClass.create({
    grade,
    name: grade === 0 ? 'Kindergarten' : `Class ${grade}`,
    order: grade,
    status: 'active',
  })
  const level = await Level.create({
    classId: curriculumClass._id,
    number: 1,
    term: 1,
    unitNumber: 1,
    unitType: 'CONVERSATION',
    visualTheme: 'Classroom',
    learningObjectives: ['Ask and answer a question'],
    speakingGoals: ['Share an idea'],
    sourcePages: [],
    curriculumVersion: 'teacher-portal-test',
    availability: status === 'active' ? 'PUBLISHED' : 'UPCOMING',
    title: `Level ${grade} teaching`,
    place: 'Classroom',
    order: 1,
    status,
  })
  const lesson = await Lesson.create({
    levelId: level._id,
    title: 'A published lesson',
    subtitle: 'A safe teacher-facing lesson',
    order: 1,
    estimatedMinutes: 20,
    teacherIntroduction: 'Welcome the class and introduce the topic.',
    status,
  })
  const activity = status === 'active'
    ? await Activity.create({
        lessonId: lesson._id,
        type: 'SPEAK_PROMPT',
        stage: 'SPEAK',
        title: 'Share an idea',
        prompt: 'What do you like?',
        instruction: 'Invite a short response.',
        teacherPrompt: 'Offer a model, then invite the class to respond.',
        order: 1,
        answer: 'private answer',
        answerConfig: { secret: 'private configuration' },
        content: {
          assetKey: 'pizza',
          items: [{ assetKey: 'mango' }, { assetKey: 'private-url' }],
          mediaUrl: 'https://private.example/answer-audio.mp3',
        },
      })
    : null
  return { curriculumClass, level, lesson, activity }
}

describe('Teacher Portal APIs', () => {
  it('scopes curriculum and plans to current assignments and only returns safe published lesson fields', async () => {
    const school = await seedSchool()
    const assigned = await seedCurriculum(1)
    const unassigned = await seedCurriculum(2)
    const teacher = await Teacher.create({
      schoolId: school._id,
      name: 'Assigned teacher',
      email: 'teacher-portal@school.test',
      passwordHash: 'test-hash',
      assignedClasses: [{
        classId: assigned.curriculumClass._id,
        grade: 1,
        className: assigned.curriculumClass.name,
        sectionName: '1A',
      }],
    })
    const token = teacherToken(teacher._id.toString(), school._id.toString())
    const adminToken = signToken({ sub: school._id.toString(), role: 'SCHOOL_ADMIN', schoolId: school._id.toString() })

    const curriculum = await request(app)
      .get(`/api/teacher/classroom-studio/curriculum?classId=${assigned.curriculumClass._id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
    expect(curriculum.body.data).toHaveLength(1)
    expect(curriculum.body.data[0].levels.map((item: { title: string }) => item.title)).toEqual(['Level 1 teaching'])

    const lesson = await request(app)
      .get(`/api/teacher/classroom-studio/lessons/${assigned.lesson._id}?classId=${assigned.curriculumClass._id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
    const activity = lesson.body.data.lesson.activities[0]
    expect(activity).toMatchObject({ id: assigned.activity?._id.toString(), title: 'Share an idea' })
    expect(activity).not.toHaveProperty('assetKeys')
    expect(activity).not.toHaveProperty('answer')
    expect(activity).not.toHaveProperty('answerConfig')
    expect(activity).not.toHaveProperty('content')
    expect(JSON.stringify(lesson.body.data)).not.toContain('private.example')
    expect(JSON.stringify(lesson.body.data)).not.toContain('private-url')

    await request(app)
      .get(`/api/teacher/classroom-studio/curriculum?classId=${unassigned.curriculumClass._id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(403)

    await request(app)
      .post('/api/teacher/teaching-planner/plans')
      .set('Authorization', `Bearer ${token}`)
      .send({
        classId: unassigned.curriculumClass._id.toString(),
        title: 'Cross-class plan',
        plannedAt: '2026-10-13T10:00:00.000Z',
        durationMinutes: 30,
        status: 'scheduled',
      })
      .expect(403)

    const plan = await request(app)
      .post('/api/teacher/teaching-planner/plans')
      .set('Authorization', `Bearer ${token}`)
      .send({
        classId: assigned.curriculumClass._id.toString(),
        sectionName: '1A',
        levelId: assigned.level._id.toString(),
        lessonId: assigned.lesson._id.toString(),
        title: 'A real teaching plan',
        plannedAt: '2026-10-13T10:00:00.000Z',
        durationMinutes: 30,
        status: 'scheduled',
      })
      .expect(201)
    expect(await TeacherTeachingPlan.countDocuments({ schoolId: school._id, teacherId: teacher._id })).toBe(1)
    const completedPlan = await request(app)
      .patch(`/api/teacher/teaching-planner/plans/${plan.body.data.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'completed' })
      .expect(200)
    expect(completedPlan.body.data.status).toBe('completed')
    await request(app)
      .patch(`/api/teacher/teaching-planner/plans/${plan.body.data.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Should not change' })
      .expect(409)
    expect(await TeacherTeachingSession.countDocuments({ schoolId: school._id })).toBe(0)

    await request(app)
      .get('/api/teacher/classroom-studio/classrooms')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(403)
  })

  it('persists teacher-controlled sessions, keeps progress untouched, and reports only explicit delivery confirmations', async () => {
    const school = await seedSchool()
    const seeded = await seedCurriculum(1)
    const teacher = await Teacher.create({
      schoolId: school._id,
      name: 'Studio teacher',
      email: 'studio@school.test',
      passwordHash: 'test-hash',
      assignedClasses: [{
        classId: seeded.curriculumClass._id,
        grade: 1,
        className: seeded.curriculumClass.name,
        sectionName: '1A',
      }],
    })
    const token = teacherToken(teacher._id.toString(), school._id.toString())

    const start = await request(app)
      .post('/api/teacher/classroom-studio/sessions')
      .set('Authorization', `Bearer ${token}`)
      .send({
        classId: seeded.curriculumClass._id.toString(),
        sectionName: '1A',
        lessonId: seeded.lesson._id.toString(),
      })
      .expect(201)
    expect(start.body.data.status).toBe('active')
    expect(start.body.data.reportedCoverage).toBe(false)
    expect(await Student.countDocuments({ schoolId: school._id })).toBe(0)

    await request(app)
      .patch(`/api/teacher/classroom-studio/sessions/${start.body.data.id}/position`)
      .set('Authorization', `Bearer ${token}`)
      .send({ activityId: '64b000000000000000000099' })
      .expect(400)

    const savedNotes = await request(app)
      .patch(`/api/teacher/classroom-studio/sessions/${start.body.data.id}/notes`)
      .set('Authorization', `Bearer ${token}`)
      .send({ notes: '  Use the visual prompt.  ' })
      .expect(200)
    expect(savedNotes.body.data.notes).toBe('Use the visual prompt.')

    const otherSchool = await seedSchool()
    const otherTeacher = await Teacher.create({
      schoolId: otherSchool._id,
      name: 'Other school teacher',
      email: 'other-studio@school.test',
      passwordHash: 'test-hash',
    })
    await request(app)
      .get(`/api/teacher/classroom-studio/sessions/${start.body.data.id}`)
      .set('Authorization', `Bearer ${teacherToken(otherTeacher._id.toString(), otherSchool._id.toString())}`)
      .expect(404)

    await request(app)
      .post(`/api/teacher/classroom-studio/sessions/${start.body.data.id}/complete`)
      .set('Authorization', `Bearer ${token}`)
      .send({})
      .expect(400)

    await request(app)
      .post(`/api/teacher/classroom-studio/sessions/${start.body.data.id}/complete`)
      .set('Authorization', `Bearer ${token}`)
      .send({ reportedCoverage: true })
      .expect(200)

    const completed = await TeacherTeachingSession.findOne({ _id: start.body.data.id }).lean()
    expect(completed?.reportedCoverage).toBe(true)
    expect(completed?.notes).toBe('Use the visual prompt.')
    await request(app)
      .post(`/api/teacher/classroom-studio/sessions/${start.body.data.id}/complete`)
      .set('Authorization', `Bearer ${token}`)
      .send({ reportedCoverage: true })
      .expect(404)
    expect(await TeacherTeachingSession.countDocuments({ schoolId: school._id, status: 'completed' })).toBe(1)
    expect(await Student.countDocuments({ schoolId: school._id })).toBe(0)
    const monitoring = await CurriculumMonitoringService.gradeDetail(school._id.toString(), 1)
    expect(monitoring.deliveryTracking.reportedSessions).toBe(1)
    expect(monitoring.levels[0].teacherReportedSessions).toBe(1)
    expect(monitoring.deliveryTracking.metric).toContain('not independently verified')
  })

  it('revalidates assignments before teacher-reported delivery and permits ending without a report', async () => {
    const school = await seedSchool()
    const seeded = await seedCurriculum(1)
    const teacher = await Teacher.create({
      schoolId: school._id,
      name: 'Reassigned teacher',
      email: 'reassigned@school.test',
      passwordHash: 'test-hash',
      assignedClasses: [{
        classId: seeded.curriculumClass._id,
        grade: 1,
        className: seeded.curriculumClass.name,
        sectionName: '1A',
      }],
    })
    const token = teacherToken(teacher._id.toString(), school._id.toString())
    const start = await request(app)
      .post('/api/teacher/classroom-studio/sessions')
      .set('Authorization', `Bearer ${token}`)
      .send({ classId: seeded.curriculumClass._id.toString(), sectionName: '1A', lessonId: seeded.lesson._id.toString() })
      .expect(201)

    teacher.assignedClasses = []
    await teacher.save()
    await request(app)
      .post(`/api/teacher/classroom-studio/sessions/${start.body.data.id}/complete`)
      .set('Authorization', `Bearer ${token}`)
      .send({ reportedCoverage: true })
      .expect(403)
    await request(app)
      .post(`/api/teacher/classroom-studio/sessions/${start.body.data.id}/cancel`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
    expect(await TeacherTeachingSession.countDocuments({ schoolId: school._id, status: 'completed' })).toBe(0)
    expect(await TeacherTeachingSession.countDocuments({ schoolId: school._id, status: 'cancelled' })).toBe(1)
  })

  it('keeps KG-A on its separately assigned primary-teacher workflow', async () => {
    const school = await seedSchool()
    const seeded = await seedCurriculum(0)
    const kgTeacher = await Teacher.create({
      schoolId: school._id,
      name: 'KG-A teacher',
      email: 'kg-studio@school.test',
      passwordHash: 'test-hash',
      teacherScope: 'KG_A',
    })
    const unrelatedTeacher = await Teacher.create({
      schoolId: school._id,
      name: 'Unassigned KG teacher',
      email: 'kg-unassigned@school.test',
      passwordHash: 'test-hash',
      teacherScope: 'KG_A',
    })
    const kgToken = teacherToken(kgTeacher._id.toString(), school._id.toString())
    const unrelatedToken = teacherToken(unrelatedTeacher._id.toString(), school._id.toString())

    await request(app)
      .get('/api/teacher/classroom-studio/classrooms')
      .set('Authorization', `Bearer ${unrelatedToken}`)
      .expect(200, { success: true, data: [] })
    await request(app)
      .get(`/api/teacher/classroom-studio/curriculum?classId=${seeded.curriculumClass._id}`)
      .set('Authorization', `Bearer ${unrelatedToken}`)
      .expect(403)

    await KGClassAssignment.create({
      schoolId: school._id,
      grade: 0,
      className: 'KG-A',
      primaryTeacherId: kgTeacher._id,
    })
    const classroomResponse = await request(app)
      .get('/api/teacher/classroom-studio/classrooms')
      .set('Authorization', `Bearer ${kgToken}`)
      .expect(200)
    expect(classroomResponse.body.data).toHaveLength(1)
    expect(classroomResponse.body.data[0]).toMatchObject({ grade: 0, sectionName: 'KG-A' })
    await request(app)
      .get(`/api/teacher/classroom-studio/curriculum?classId=${seeded.curriculumClass._id}`)
      .set('Authorization', `Bearer ${kgToken}`)
      .expect(200)
  })

  it('stores favorites and recent use per teacher and filters calendar events to the assigned section', async () => {
    const school = await seedSchool()
    const seeded = await seedCurriculum(1)
    const teacher = await Teacher.create({
      schoolId: school._id,
      name: 'Resource teacher',
      email: 'resource@school.test',
      passwordHash: 'test-hash',
      assignedClasses: [{
        classId: seeded.curriculumClass._id,
        grade: 1,
        className: seeded.curriculumClass.name,
        sectionName: '1A',
      }],
    })
    const otherTeacher = await Teacher.create({
      schoolId: school._id,
      name: 'Second resource teacher',
      email: 'resource-second@school.test',
      passwordHash: 'test-hash',
      assignedClasses: [{
        classId: seeded.curriculumClass._id,
        grade: 1,
        className: seeded.curriculumClass.name,
        sectionName: '1A',
      }],
    })
    const token = teacherToken(teacher._id.toString(), school._id.toString())
    const otherToken = teacherToken(otherTeacher._id.toString(), school._id.toString())
    await AcademicEvent.create({
      schoolId: school._id,
      title: 'Assigned section assembly',
      category: 'school',
      startsAt: new Date('2026-10-13T09:00:00.000Z'),
      endsAt: new Date('2026-10-13T10:00:00.000Z'),
      allDay: false,
      status: 'scheduled',
      grades: [],
      sections: [{ grade: 1, className: '1A' }],
      teacherIds: [],
      createdBy: school._id,
      updatedBy: school._id,
    })
    await CurriculumMilestone.create({
      schoolId: school._id,
      title: 'Assigned section target',
      grade: 1,
      classId: seeded.curriculumClass._id,
      levelId: seeded.level._id,
      sectionName: '1A',
      targetDate: new Date('2026-10-13T00:00:00.000Z'),
      status: 'planned',
      createdBy: teacher._id,
      updatedBy: teacher._id,
    })
    await CurriculumMilestone.create({
      schoolId: school._id,
      title: 'Other section target',
      grade: 1,
      classId: seeded.curriculumClass._id,
      levelId: seeded.level._id,
      sectionName: '1B',
      targetDate: new Date('2026-10-13T00:00:00.000Z'),
      status: 'planned',
      createdBy: teacher._id,
      updatedBy: teacher._id,
    })
    await AcademicEvent.create({
      schoolId: school._id,
      title: 'Other section meeting',
      category: 'meeting',
      startsAt: new Date('2026-10-13T11:00:00.000Z'),
      endsAt: new Date('2026-10-13T12:00:00.000Z'),
      allDay: false,
      status: 'scheduled',
      grades: [],
      sections: [{ grade: 1, className: '1B' }],
      teacherIds: [],
      createdBy: school._id,
      updatedBy: school._id,
    })

    const key = `activity-${seeded.activity?._id.toString()}`
    await request(app)
      .patch(`/api/teacher/resource-library/${key}/favorite`)
      .set('Authorization', `Bearer ${token}`)
      .send({ favorite: true })
      .expect(200)
    await request(app)
      .patch(`/api/teacher/resource-library/${key}/favorite`)
      .set('Authorization', `Bearer ${token}`)
      .send({ favorite: true })
      .expect(200)
    expect(await TeacherResourceUsage.countDocuments({ schoolId: school._id, teacherId: teacher._id, resourceKey: key })).toBe(1)

    const opened = await request(app)
      .post(`/api/teacher/resource-library/${key}/open`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
    expect(opened.body.data.useCount).toBe(1)
    expect(opened.body.data.reference).toMatchObject({
      resourceKey: key,
      category: 'activity',
      publicationStatus: 'published',
      previewAvailable: true,
      downloadAvailable: false,
    })
    const reference = await request(app)
      .get(`/api/teacher/resource-library/${key}/reference`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
    expect(reference.body.data).toEqual(opened.body.data.reference)
    const favorites = await request(app)
      .get('/api/teacher/resource-library?collection=favorites')
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
    expect(favorites.body.data.items.filter((item: { resourceKey: string }) => item.resourceKey === key)).toHaveLength(1)
    expect((await request(app)
      .get(`/api/teacher/resource-library?lessonId=${seeded.lesson._id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200)).body.data.items.every((item: { lessonId: string }) => item.lessonId === seeded.lesson._id.toString())).toBe(true)
    const otherFavorites = await request(app)
      .get('/api/teacher/resource-library?collection=favorites')
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(200)
    expect(otherFavorites.body.data.items).toHaveLength(0)
    await request(app)
      .patch(`/api/teacher/resource-library/${key}/favorite`)
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ favorite: false })
      .expect(200)
    expect(await TeacherResourceUsage.findOne({ schoolId: school._id, teacherId: teacher._id, resourceKey: key }).lean()).toMatchObject({ favorite: true })

    const calendar = await request(app)
      .get('/api/teacher/teaching-planner/calendar?from=2026-10-13T00%3A00%3A00.000Z&to=2026-10-13T23%3A59%3A59.999Z')
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
    expect(calendar.body.data.events.map((event: { title: string }) => event.title)).toEqual(['Assigned section assembly'])
    expect(calendar.body.data.events[0].classroomKeys).toEqual([`${seeded.curriculumClass._id.toString()}::1A`])
    expect(calendar.body.data.milestones.map((milestone: { title: string }) => milestone.title)).toEqual(['Assigned section target'])
  })

  it('reports exact-section delivery and milestones in curriculum monitoring', async () => {
    const school = await seedSchool()
    const seeded = await seedCurriculum(1)
    const teacher = await Teacher.create({
      schoolId: school._id,
      name: 'Monitoring teacher',
      email: 'monitoring@school.test',
      passwordHash: 'test-hash',
    })
    const sessionBase = {
      schoolId: school._id,
      teacherId: teacher._id,
      classId: seeded.curriculumClass._id,
      grade: 1,
      className: seeded.curriculumClass.name,
      levelId: seeded.level._id,
      lessonId: seeded.lesson._id,
      status: 'completed' as const,
      reportedCoverage: true,
      startedAt: new Date('2026-10-13T09:00:00.000Z'),
      completedAt: new Date('2026-10-13T09:20:00.000Z'),
    }
    await TeacherTeachingSession.create([
      { ...sessionBase, sectionName: '1A' },
      { ...sessionBase, sectionName: '1B' },
      sessionBase,
    ])
    await CurriculumMilestone.create([
      {
        schoolId: school._id,
        title: 'Section 1A',
        grade: 1,
        classId: seeded.curriculumClass._id,
        levelId: seeded.level._id,
        sectionName: '1A',
        targetDate: new Date('2026-10-13T00:00:00.000Z'),
        createdBy: teacher._id,
        updatedBy: teacher._id,
      },
      {
        schoolId: school._id,
        title: 'Section 1B',
        grade: 1,
        classId: seeded.curriculumClass._id,
        levelId: seeded.level._id,
        sectionName: '1B',
        targetDate: new Date('2026-10-13T00:00:00.000Z'),
        createdBy: teacher._id,
        updatedBy: teacher._id,
      },
    ])
    await Student.create({
      schoolId: school._id,
      teacherId: teacher._id,
      fullName: 'Student 1A',
      rollNumber: '1A-01',
      grade: 1,
      className: '1A',
      studentCode: '1A01',
      passwordHash: 'test-hash',
      status: 'active',
    })
    const report = await CurriculumMonitoringService.levelDetail(
      school._id.toString(),
      seeded.level._id.toString(),
      '1A',
    )
    expect(report.deliveryTracking.reportedSessions).toBe(1)
    expect(report.milestones.map((milestone) => milestone.title)).toEqual(['Section 1A'])
  })
})
