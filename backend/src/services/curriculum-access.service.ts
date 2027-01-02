import { HEALTH_CLASSROOM_TITLE,isHealthDoctorStudentPublication } from '../config/student-classroom-publication'
// TALKORA_CLASS1_STUDENT_DEMO_ROUTE_V1
import mongoose from 'mongoose'
import {
  Student,
} from '../models/Student'

import {
  CurriculumClass,
} from '../models/CurriculumClass'

import {
  Level,
} from '../models/Level'

import {
  Lesson,
} from '../models/Lesson'

import {
  Activity,
} from '../models/Activity'

import {
  ApiError,
} from '../utils/ApiError'
import {
  KG_CURRICULUM_VERSION,
  isAuthorizedKGPilotStudent,
  isKGPilotLevel,
} from './kg-pilot-access'
import { isMissingKGPilotPicture } from './kg-pilot-presentation'
import {
  CLASS1_DEMO_LESSON_FILTER,
  CLASS1_DEMO_VERSION,
  isAuthorizedClass1DemoStudent,
  isClass1DemoActivity,
  isClass1DemoLesson,
  isClass1DemoLevel,
} from './class1-demo-access'
import { publishedHelloForStudent } from './spoken-v2-release'
import { assertFirstDayIntro } from './class1-intro-eligibility'
import {
  isAuthorizedClass2DraftAcceptanceStudent,
  isClass2DraftAcceptanceLevel,
  isClass2DraftAcceptanceLesson,
  parseClass2DraftAcceptanceContract,
} from './class2-draft-acceptance'
import { CLASS2_DRAFT_CURRICULUM_VERSION } from './class2-draft-curriculum'
import type { Class2LessonContract } from '../schemas/class2-lesson.schema'

/** Controlled, one-student demo; never opens draft Class 1 to the general student population. */
export { CLASS1_DEMO_VERSION }

export const CurriculumAccessService = {
  unpublishedCurriculumMessage(grade: number) {
    return grade === 0
      ? 'The Kindergarten (KG) curriculum has not been published with a playable lesson and activity yet. Please ask your school administrator to publish a complete KG lesson.'
      : `Published curriculum is not available for Class ${grade}`
  },

  async context(
    studentId: string,
  ) {
    const student =
      await Student.findById(
        studentId,
      )
        .select(
          'grade schoolId status className fullName authVersion',
        )
        .lean()

    if (
      !student ||
      student.status !== 'active'
    ) {
      throw ApiError.unauthorized(
        'Student profile is unavailable',
      )
    }

    const pilotAllowlisted = isAuthorizedKGPilotStudent({
      id: student._id.toString(),
      grade: student.grade,
      status: student.status,
    })

    const class1DemoAllowlisted = isAuthorizedClass1DemoStudent({
      id: student._id.toString(),
      grade: student.grade,
      status: student.status,
    })
    const class2DraftAllowlisted = isAuthorizedClass2DraftAcceptanceStudent({
      id: student._id.toString(),
      grade: student.grade,
      status: student.status,
      databaseHost: mongoose.connection.host,
      databaseName: mongoose.connection.name,
    })

    const curriculumClass =
      await CurriculumClass.findOne({
        grade: student.grade,
        status: pilotAllowlisted || class1DemoAllowlisted || class2DraftAllowlisted ? { $in: ['active', 'draft'] } : 'active',
      }).lean()

    if (!curriculumClass) {
      throw student.grade === 0
        ? ApiError.businessRule(this.unpublishedCurriculumMessage(student.grade))
        : ApiError.notFound(this.unpublishedCurriculumMessage(student.grade))
    }

    // Draft access is available only in development to the configured student,
    // or to all active Class 1 students when the explicit all-students flag is on.
    // Production students retain published-only access.
    const isKGPilot = pilotAllowlisted && curriculumClass.status === 'draft'
    // After Level 1 is genuinely published, development allowlist flags must
    // not force the student back into the retired draft-only resolver.
    const demoLevel = class1DemoAllowlisted && await Level.findOne({
      classId: curriculumClass._id,
      number: 1,
      curriculumVersion: CLASS1_DEMO_VERSION,
      status: 'draft',
      availability: 'UPCOMING',
    }).select('_id').lean()
    const isClass1Demo = Boolean(demoLevel)
    const isClass2DraftAcceptance = class2DraftAllowlisted && student.grade === 2
    let class2DraftContract: Class2LessonContract | undefined

    if (isClass2DraftAcceptance) {
      const level = await Level.findOne({
        classId: curriculumClass._id,
        number: 1,
        curriculumVersion: CLASS2_DRAFT_CURRICULUM_VERSION,
        status: 'draft',
        availability: 'UPCOMING',
      }).lean()
      const lesson = level ? await Lesson.findOne({
        levelId: level._id,
        status: 'draft',
        'settings.class2DraftImport': 'class2-draft-import-v1',
        'settings.experienceId': 'g02-l01',
        'settings.studentPlayable': false,
        'settings.class2LessonContract.reviewStatus': 'draft',
        'settings.class2LessonContract.source.status': 'unverified',
      }).lean() : null
      const activities = lesson ? await Activity.find({
        lessonId: lesson._id,
        status: 'draft',
        curriculumVersion: CLASS2_DRAFT_CURRICULUM_VERSION,
      }).select('_id activityKey curriculumVersion status order type content choices').sort('order').lean() : []
      const contract = level && lesson
        ? parseClass2DraftAcceptanceContract({ level, lesson, activities })
        : undefined

      if (!level || !lesson || !contract) {
        throw ApiError.businessRule('The local Class 2 draft acceptance lesson is incomplete.')
      }
      class2DraftContract = contract
    }

    if (demoLevel) {
      const demoLesson = await Lesson.exists({
        levelId: demoLevel._id,
        ...CLASS1_DEMO_LESSON_FILTER,
      })
      if (!demoLesson) throw ApiError.businessRule('Class 1 demonstration lesson is not ready.')
    }
    if (isKGPilot) {
      const pilotLevel = await Level.findOne({
        classId: curriculumClass._id,
        curriculumVersion: KG_CURRICULUM_VERSION,
        status: 'draft',
        availability: 'UPCOMING',
      }).select('curriculumVersion status availability').lean()

      if (!pilotLevel || !isKGPilotLevel(pilotLevel)) {
        throw ApiError.businessRule(this.unpublishedCurriculumMessage(student.grade))
      }
    } else if (student.grade === 0 && !(await Level.exists({
      classId: curriculumClass._id,
      status: 'active',
      availability: 'PUBLISHED',
    }))) {
      throw ApiError.businessRule(this.unpublishedCurriculumMessage(student.grade))
    }

    return {
      student,
      curriculumClass,
      isKGPilot,
      isClass1Demo,
      isClass2DraftAcceptance,
      class2DraftContract,
    }
  },

  async assertClass(
    studentId: string,
    classId: string,
  ) {
    const context =
      await this.context(
        studentId,
      )

    if (
      context.curriculumClass._id.toString() !==
      classId
    ) {
      throw ApiError.curriculumAccess()
    }

    return context
  },

  async assertLevel(
    studentId: string,
    levelId: string,
  ) {
    const access = await this.context(studentId)
    const expectedStatus = access.isKGPilot || access.isClass1Demo || access.isClass2DraftAcceptance ? 'draft' : 'active'
    const level =
      await Level.findById(
        levelId,
      ).lean()

    if (
      !level ||
      level.status !== expectedStatus
    ) {
      throw ApiError.activityUnavailable(
        'This unit is unavailable',
      )
    }

    if (access.isKGPilot
      ? !isKGPilotLevel(level)
      : access.isClass1Demo
        ? !isClass1DemoLevel(level)
        : access.isClass2DraftAcceptance
          ? !isClass2DraftAcceptanceLevel(level)
        : level.availability !== 'PUBLISHED') {
      throw ApiError.activityUnavailable(
        'This unit is not published',
      )
    }

    if (access.curriculumClass._id.toString() !== level.classId.toString()) {
      throw ApiError.curriculumAccess()
    }

    return level
  },

  async assertLesson(
    studentId: string,
    lessonId: string,
  ) {
    const access = await this.context(studentId)
    const expectedStatus = access.isKGPilot || access.isClass1Demo || access.isClass2DraftAcceptance ? 'draft' : 'active'
    const lesson =
      await Lesson.findById(
        lessonId,
      ).lean()

    if (
      !lesson ||
      lesson.status !== expectedStatus
    ) {
      throw ApiError.activityUnavailable(
        'This lesson is not published',
      )
    }

    const level =
      await this.assertLevel(
        studentId,
        lesson.levelId.toString(),
      )

    if(access.student.grade===5&&level.number===2&&level.title===HEALTH_CLASSROOM_TITLE&&!isHealthDoctorStudentPublication(lesson.settings))
      throw ApiError.activityUnavailable('Open the published Health and the Doctor speaking classroom')

    if (access.isClass1Demo && !isClass1DemoLesson(lesson)) {
      throw ApiError.activityUnavailable('This lesson is not part of the approved Class 1 demo')
    }
    if (access.isClass2DraftAcceptance &&
      !isClass2DraftAcceptanceLesson(lesson, access.class2DraftContract)) {
      throw ApiError.activityUnavailable('This lesson is not part of the local Class 2 draft acceptance contract')
    }

    return {
      lesson,
      level,
      isKGPilot: access.isKGPilot,
      isClass1Demo: access.isClass1Demo,
      isClass2DraftAcceptance: access.isClass2DraftAcceptance,
    }
  },

  async assertActivity(
    studentId: string,
    activityId: string,
  ) {
    const access = await this.context(studentId)
    const expectedStatus = access.isKGPilot || access.isClass1Demo || access.isClass2DraftAcceptance ? 'draft' : 'active'
    const activity =
      await Activity.findById(
        activityId,
      ).lean()

    if (
      !activity ||
      activity.status !== expectedStatus
    ) {
      throw ApiError.activityUnavailable(
        'This activity is unavailable',
      )
    }

    if (access.isKGPilot && isMissingKGPilotPicture(activity)) {
      throw ApiError.activityUnavailable('This picture activity is skipped until its picture asset is ready')
    }

    if (access.isClass1Demo && !isClass1DemoActivity(activity)) {
      throw ApiError.activityUnavailable('This activity is not part of the approved Class 1 demo')
    }
    if (access.isClass2DraftAcceptance &&
      (
        activity.curriculumVersion !== CLASS2_DRAFT_CURRICULUM_VERSION ||
        !access.class2DraftContract?.activities.some(item => item.key === activity.activityKey)
      )) {
      throw ApiError.activityUnavailable('This activity is not part of the local Class 2 draft acceptance contract')
    }

    const {
      lesson,
      level,
    } =
      await this.assertLesson(
        studentId,
        activity.lessonId.toString(),
      )

    if(access.student.grade===5&&level.number===2&&level.title===HEALTH_CLASSROOM_TITLE)throw ApiError.activityUnavailable('Open the Health and the Doctor speaking classroom')
    if(access.student.grade===1&&level.number===1&&await publishedHelloForStudent(studentId))throw ApiError.activityUnavailable('Open the published Hello and Me speaking classroom')
    if(access.student.grade===1&&level.number===2&&await publishedHelloForStudent(studentId))throw ApiError.activityUnavailable('Open the approved Colours speaking classroom')
    await assertFirstDayIntro({ studentId, schoolId: String(access.student.schoolId),
      authVersion: access.student.authVersion || 0, grade: access.student.grade,
      lessonId: String(lesson._id), settings: lesson.settings, activityKey: activity.activityKey })

    return {
      activity,
      lesson,
      level,
      isKGPilot: access.isKGPilot,
      isClass1Demo: access.isClass1Demo,
      isClass2DraftAcceptance: access.isClass2DraftAcceptance,
      class2DraftContract: access.class2DraftContract,
      studentGrade: access.student.grade,
      classGrade: access.curriculumClass.grade,
    }
  },
}

