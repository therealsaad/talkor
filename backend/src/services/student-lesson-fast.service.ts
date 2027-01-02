import { publishedMarketForStudent, marketPractice, likesPractice, publishedRetellingForStudent, hasCompletedRetelling } from './likes-practice'
import { marketId } from '../curriculum/spoken-v2/market'
import { directionsId, directionsEnd } from '../curriculum/spoken-v2/directions'
import { publishedDirectionsForStudent } from './likes-practice'
import { retellingId, retellingPrompts } from '../curriculum/spoken-v2/retelling'
// TALKORA_CLASS1_STUDENT_DEMO_ROUTE_V1
import { Types } from 'mongoose'
import { Activity } from '../models/Activity'
import { Lesson } from '../models/Lesson'
import { Level } from '../models/Level'
import { ApiError } from '../utils/ApiError'
import { CurriculumAccessService } from './curriculum-access.service'
import { ProgressService } from './progress.service'
import { KG_CURRICULUM_VERSION } from './kg-pilot-access'
import { isMissingKGPilotPicture, presentKGPilotActivity } from './kg-pilot-presentation'
import {
  CLASS1_DEMO_ACTIVITY_FILTER,
  CLASS1_DEMO_EXPERIENCE_ID,
  CLASS1_DEMO_LESSON_FILTER,
  CLASS1_DEMO_VERSION,
  CLASS1_FIRST_DAY_PARALLEL_REVISION,
  CLASS1_FIRST_DAY_POEM_REVISION,
  preferClass1FirstDayLesson,
} from './class1-demo-access'
import { omitClass2LessonContract, resolveClass2StudentContract } from './class2-student-lesson-contract'
import { CLASS2_DRAFT_CURRICULUM_VERSION } from './class2-draft-curriculum'
import { publishedHelloForStudent,resolveHelloBookmark,helloPracticeState,HELLO_EXPERIENCE } from './spoken-v2-release'
import { spokenClass1Journey } from './spoken-class1-journey'
import { COLOURS_LEVEL } from '../curriculum/spoken-v2/colours-authoring'
import { VoiceSession } from '../models/VoiceSession'
import { greetingsId } from '../curriculum/spoken-v2/greetings'
import { homeId } from '../curriculum/spoken-v2/my-home'
import { toysId } from '../curriculum/spoken-v2/toys-and-play'
import { spokenTeachingRegistry } from '../curriculum/spoken-v2/teaching-registry'
import { likesId } from '../curriculum/spoken-v2/likes'
import { reviewState } from './greetings-review'
import { homePractice, toysPractice } from './my-home-practice'
import { hasCompletedLikes, approvedClassFourActivity, publishedLikesForStudent, requiresClass4LikesRelease } from './likes-practice'
import { hasCompletedDescribingPeople, publishedDescribingPeopleForStudent, DESCRIBING_PEOPLE_RELEASE } from './describing-people-practice'
import { DESCRIBING_PEOPLE_LEVEL_ID } from '../curriculum/spoken-v2/describing-people'
import { hasCompletedHealthDoctor, publishedHealthDoctorForStudent, HEALTH_DOCTOR_RELEASE } from './health-doctor-practice'
import { HEALTH_DOCTOR_LEVEL_ID } from '../curriculum/spoken-v2/health-and-doctor'
import { hasCompletedShoppingBargaining, publishedShoppingBargainingForStudent, SHOPPING_BARGAINING_RELEASE } from './shopping-bargaining-practice'
import { SHOPPING_BARGAINING_LEVEL_ID } from '../curriculum/spoken-v2/shopping-and-bargaining'

type Class2StudentRoute = '/student/greetings' | '/student/my-home' | '/student/toys-and-play'

const class2SpokenRoutes: Record<number, { levelId: string; path: Class2StudentRoute }> = {
  1: { levelId: greetingsId, path: '/student/greetings' },
  2: { levelId: homeId, path: '/student/my-home' },
  3: { levelId: toysId, path: '/student/toys-and-play' },
}

async function availableClass2SpokenRoute(
  levelNumber: number,
  studentId: string,
  schoolId: string | undefined,
): Promise<Class2StudentRoute | null> {
  const route = class2SpokenRoutes[levelNumber]
  const release = route && spokenTeachingRegistry.getUnit(route.levelId)
  if (!route || !release || release.grade !== 2 || release.level !== levelNumber || !schoolId) return null

  const actor = { role: 'STUDENT', id: studentId, schoolId }
  try {
    if (levelNumber === 1) await reviewState(actor)
    else if (levelNumber === 2) await homePractice.readState(actor)
    else await toysPractice.readState(actor)
    return route.path
  } catch (error) {
    if (error instanceof ApiError && error.code === 'FORBIDDEN') return null
    throw error
  }
}

import { resolveGrade3StudentExperience } from './grade3-student-lesson-contract'

async function class2DraftRehearsedActivities(studentId: string, lessonId: string): Promise<string[]> {
  const ids = await VoiceSession.distinct('activityId', {
    studentId: new Types.ObjectId(studentId), lessonId: new Types.ObjectId(lessonId), status: 'completed',
    'metadata.class2DraftAcceptance': true, 'aiResponse.activityComplete': true,
  })
  return ids.map(id => String(id))
}

/**
 * One grade-authoritative read for the hands-free lab lesson flow.
 * Avoids the old browser waterfall (classes -> levels -> lesson -> activities
 * -> progress) and NEVER returns answer keys or cross-grade content.
 */
export const StudentLessonFastService = {
  async next(studentId: string) {
    const hello=await publishedHelloForStudent(studentId)
    if(hello){
      const journey=await spokenClass1Journey(studentId,hello)
      if(!journey.helloComplete)return {grade:1,lessonId:String(hello.lessonId),unitTitle:'Hello and Me',activityId:null,complete:false}
      if(journey.colours&&!journey.colours.complete)return {grade:1,lessonId:journey.colours.lessonId,unitTitle:'Colours',activityId:null,complete:false}
      return {grade:1,lessonId:null,unitTitle:null,activityId:null,complete:false,blocked:true,blockedMessage:'Your completed practice is saved. Miss Julie is preparing your next approved lesson.'}
    }
    // Only a missing curriculum for a supported grade is a blocked journey.
    const access = await CurriculumAccessService.context(studentId).catch((error: unknown) => {
      if (error instanceof ApiError && error.code === 'NOT_FOUND') {
        const grade = [2,4,6].find(g=>error.message===CurriculumAccessService.unpublishedCurriculumMessage(g))
        if (grade) return {missingGrade:grade}
      }
      throw error
    })
    if ('missingGrade' in access) return {
      grade: access.missingGrade, lessonId: null, activityId: null, unitTitle: null, complete: false,
      blocked: true, blockedMessage: CurriculumAccessService.unpublishedCurriculumMessage(access.missingGrade),
    }
    const { student, curriculumClass, isKGPilot, isClass1Demo } = access
    if (access.isClass2DraftAcceptance && access.class2DraftContract) {
      const level = await Level.findOne({
        classId: curriculumClass._id,
        number: 1,
        curriculumVersion: CLASS2_DRAFT_CURRICULUM_VERSION,
        status: 'draft',
        availability: 'UPCOMING',
      }).select('_id title').lean()
      if (!level) throw ApiError.businessRule('The local Class 2 acceptance draft is incomplete.')
      const lesson = await Lesson.findOne({
        levelId: level._id,
        status: 'draft',
        'settings.class2DraftImport': 'class2-draft-import-v1',
        'settings.experienceId': 'g02-l01',
        'settings.studentPlayable': false,
      }).select('_id').lean()
      if (!lesson) throw ApiError.businessRule('The local Class 2 acceptance draft is incomplete.')
      const rehearsed = await class2DraftRehearsedActivities(studentId, lesson._id.toString())
      const activity = await Activity.findOne({
        lessonId: lesson._id,
        _id: { $nin: rehearsed.map(id => new Types.ObjectId(id)) },
        status: 'draft',
        curriculumVersion: CLASS2_DRAFT_CURRICULUM_VERSION,
        activityKey: { $in: access.class2DraftContract.activities.map(item => item.key) },
        core: { $ne: false },
        required: { $ne: false },
      }).select('_id').sort('order').lean()
      return {
        grade: student.grade,
        lessonId: lesson._id.toString(),
        unitTitle: level.title,
        activityId: activity?._id.toString() ?? null,
        complete: !activity,
      }
    }
    const contentStatus = isKGPilot || isClass1Demo ? 'draft' : 'active'
    let hasPlayableActivity = false
    const [progress, units] = await Promise.all([
      ProgressService.getForStudent(studentId, curriculumClass._id.toString()),
      Level.find({
        classId: curriculumClass._id,
        ...(isKGPilot
          ? { curriculumVersion: KG_CURRICULUM_VERSION, status: 'draft', availability: 'UPCOMING' }
          : isClass1Demo
            ? { curriculumVersion: CLASS1_DEMO_VERSION, number: 1, status: 'draft', availability: 'UPCOMING' }
            : { status: 'active', availability: 'PUBLISHED' }),
      })
        .select('_id number order title requiredLevelId curriculumVersion status availability').sort('order').lean(),
    ])

    const gradeFour = student.grade===4 ? await publishedLikesForStudent(studentId,String(student.schoolId)) : null
    if(gradeFour?.parallel){
      const first=await likesPractice.readState({role:'STUDENT',id:studentId,schoolId:String(student.schoolId)})
      const release=first.complete ? await publishedMarketForStudent(studentId,String(student.schoolId)) : gradeFour
      if(release && (!first.complete || !(await marketPractice.readState({role:'STUDENT',id:studentId,schoolId:String(student.schoolId)})).complete)){
        return {grade:4,lessonId:String(release.lessonId),activityId:null,complete:false,
          unitTitle:first.complete?'Market and Money':'Likes and Dislikes',
          studentRoute:first.complete?'/student/market-and-money':'/student/likes-and-dislikes'}
      }
    }
    const spokenClassFour=student.grade===4 && !gradeFour?.parallel && (Boolean(progress.likesPractice) || units.some(unit=>unit.number===1 && unit.title==='Likes and Dislikes'))
    const likes=spokenClassFour ? gradeFour : null
    const story = student.grade===6 && units.some(u=>u.number===1 && u.title==='Story Retelling')
    const firstRelease = story ? await publishedRetellingForStudent(studentId,String(student.schoolId)) : likes
    const firstStatus = firstRelease && progress.levels.find(p=>p.levelId.equals(firstRelease.levelId))?.status
    const pendingLegacy = firstRelease?.legacy && firstStatus==='completed' &&
      !(story ? hasCompletedRetelling(progress,firstRelease) : hasCompletedLikes(progress,firstRelease))
    if (firstRelease?.teachingOnly && progress.retellingPractice?.lessonId.equals(firstRelease.lessonId) && progress.retellingPractice.cursor>=retellingPrompts.findIndex(p=>p.independent)) {
      const directions = await publishedDirectionsForStudent(studentId,String(student.schoolId))
      if(directions && !(progress.directionsPractice?.lessonId.equals(directions.lessonId) &&
          progress.directionsPractice.cursor===directionsEnd)) {
        return {grade:6,lessonId:String(directions.lessonId),activityId:null,unitTitle:'Giving Directions',
          complete:false,studentRoute:'/student/giving-directions'}
      }
      return {grade:6,lessonId:null,activityId:null,unitTitle:null,complete:false,blocked:true,blockedMessage:'Your teaching practice is saved. The assessment is not available yet.'}
    }
    if (firstRelease && (firstStatus==='unlocked' || firstStatus==='in-progress' || pendingLegacy)) {
      return {grade:student.grade,lessonId:String(firstRelease.lessonId),activityId:null,complete:false,
        unitTitle:story?'Story Retelling':'Likes and Dislikes',
        studentRoute:story?'/student/story-retelling':'/student/likes-and-dislikes'}
    }
    if (student.grade === 5 && student.schoolId) {
      const describing = await publishedDescribingPeopleForStudent(studentId, String(student.schoolId))
      if (describing) {
        const done = hasCompletedDescribingPeople(progress, describing)
        if (!done) {
          return {
            grade: 5,
            lessonId: String(describing.lessonId),
            unitTitle: 'Describing People',
            activityId: null,
            complete: false,
            studentRoute: '/student/describing-people',
          }
        }
        const healthDoctor = await publishedHealthDoctorForStudent(studentId, String(student.schoolId))
        if (!healthDoctor) return { grade:5, lessonId:null, activityId:null, unitTitle:null, complete:false, blocked:true,
          blockedMessage:'The next classroom is being reviewed. Your Describing People progress is saved.' }
        if (!hasCompletedHealthDoctor(progress, healthDoctor)) {
          return {
            grade: 5,
            lessonId: String(healthDoctor.lessonId),
            unitTitle: 'Health and the Doctor',
            activityId: null,
            complete: false,
            studentRoute: '/student/health-and-doctor',
          }
        }
        const shopping = await publishedShoppingBargainingForStudent(studentId, String(student.schoolId))
        if (shopping && !hasCompletedShoppingBargaining(progress, shopping)) {
          return {
            grade: 5,
            lessonId: String(shopping.lessonId),
            unitTitle: 'Shopping and Bargaining',
            activityId: null,
            complete: false,
            studentRoute: '/student/shopping-and-bargaining',
          }
        }
      }
    }
    let previousId:Types.ObjectId|undefined
    let expected=1
    for (const unit of units) {
      const unitProgress = progress.levels.find(item => item.levelId.toString() === unit._id.toString())
      const unitIsAccessible = Boolean(unitProgress && ['unlocked', 'in-progress'].includes(unitProgress.status))
      if(story)break
      if (requiresClass4LikesRelease(student.grade,unit) && !gradeFour) {
        if (unitProgress?.status === 'completed') continue
        break
      }
      if(spokenClassFour){
        if(!likes || unit.number!==expected++ || !unitProgress || unitProgress.status==='locked')break
        if(unit.number===1 && (!likes.levelId.equals(unit._id) || !hasCompletedLikes(progress,likes)))break
        if(unit.requiredLevelId && !previousId?.equals(unit.requiredLevelId))break
        previousId=unit._id
        if(unitProgress.status==='completed')continue
        if(unit.number===1)break
      }
      const lessonCandidates = await Lesson.find({
        levelId: unit._id,
        ...(isClass1Demo ? CLASS1_DEMO_LESSON_FILTER : { status: contentStatus }),
      })
        .select('_id order settings status').sort('order').lean()
      // Historical v2 progress stays in MongoDB, but the next-lesson
      // resolver teaches ONLY the new syllabus once the v3 lesson is ready.
      const lessons = isClass1Demo || (student.grade === 1 && unit.number === 1)
        ? preferClass1FirstDayLesson(lessonCandidates)
        : lessonCandidates
      if (student.grade === 2 && unitIsAccessible && !lessonCandidates.length) {
        const studentRoute = await availableClass2SpokenRoute(
          unit.number,
          studentId,
          student.schoolId?.toString(),
        )
        if (studentRoute) {
          return {
            grade: student.grade,
            lessonId: null,
            activityId: null,
            unitTitle: unit.title,
            complete: false,
            studentRoute,
          }
        }
      }
      for (const lesson of lessons) {
        if(spokenClassFour && !approvedClassFourActivity(lesson.settings))continue
        const isGrade3LessonPackage = ['g03-l01', 'g03-l02'].includes(
          String(lesson.settings?.experienceId || ''),
        )
        const activities = await Activity.find({
          lessonId: lesson._id,
          ...(isClass1Demo ? CLASS1_DEMO_ACTIVITY_FILTER : { status: contentStatus }),
          ...(!isGrade3LessonPackage
            ? { core: { $ne: false }, required: { $ne: false } }
            : {}),
          ...(isKGPilot ? { $nor: [{ type: 'PICTURE_CHOICE', 'content.pictureAsset.status': 'MISSING' }] } : {}),
        })
          .select('_id order type content choices activityKey status stage core required voiceEnabled aiEnabled allowMic conversationGoal metadata')
          .sort('order').lean()
        resolveGrade3StudentExperience({
          grade: student.grade,
          levelNumber: unit.number,
          levelStatus: unit.status,
          levelAvailability: unit.availability,
          lessonStatus: lesson.status,
          lessonSettings: lesson.settings,
          activities,
        })
        const studentActivities = isGrade3LessonPackage
          ? activities.filter((item) => item.core !== false && item.required !== false)
          : activities
        const playableActivities = isKGPilot
          ? studentActivities.filter((item) => !isMissingKGPilotPicture(item))
          : studentActivities
        if (playableActivities.length) hasPlayableActivity = true
        if (!unitIsAccessible || !unitProgress) continue
        const done = new Set(unitProgress.lessons.find(item => item.lessonId.toString() === lesson._id.toString())
          ?.completedActivityIds.map(id => id.toString()) || [])
        const activity = playableActivities.find(item => !done.has(item._id.toString()))
        if (activity) {
          return { grade: student.grade, lessonId: lesson._id.toString(), unitTitle: unit.title,
            activityId: activity._id.toString(), complete: false }
        }
      }
      if(spokenClassFour)break
    }
    if (student.grade === 0 && !hasPlayableActivity) {
      throw ApiError.businessRule(CurriculumAccessService.unpublishedCurriculumMessage(student.grade))
    }
    // A locked or empty published level cannot be silently skipped and
    // must not be reported as "all education complete".
    const blocked = units.some((unit) => {
      const saved = progress.levels.find((item) => item.levelId.toString() === unit._id.toString())
      return saved?.status !== 'completed'
    }) || (!isKGPilot && !isClass1Demo && (units[units.length - 1]?.number ?? 0) < 10)
    return { grade: student.grade, lessonId: null, activityId: null, unitTitle: null,
      complete: !blocked, blocked,
      ...(blocked ? { blockedMessage: 'Miss Julie is preparing your next published lesson. Your progress is saved.' } : {}) }
  },

  async lesson(studentId: string, lessonId: string) {
    if (!Types.ObjectId.isValid(lessonId)) throw ApiError.badRequest('Invalid lesson link')
    const hello=await resolveHelloBookmark(studentId,undefined,lessonId)
    if(hello){
      const [level,lesson,practice]=await Promise.all([Level.findById(hello.levelId).lean(),Lesson.findById(hello.lessonId).lean(),helloPracticeState(studentId,hello)])
      if(!level||!lesson)throw ApiError.activityUnavailable('Hello and Me is no longer published')
      return {grade:1,experienceId:HELLO_EXPERIENCE,curriculumClass:{id:String(hello.classId),grade:1,name:'Class 1',order:1},level:{...level,title:'Hello and Me',place:'Hello and Me',id:String(level._id),classId:String(level.classId)},lesson:{...lesson,id:String(lesson._id),levelId:String(lesson.levelId)},activities:[],completedActivityIds:[],spokenV2Practice:practice}
    }
    const access = await CurriculumAccessService.context(studentId)
    const { student, curriculumClass, isKGPilot, isClass1Demo } = access
    const requested = await CurriculumAccessService.assertLesson(studentId, lessonId)
    const level = requested.level
    if (student.grade === 5 && level.number === 1) {
      const release = await publishedDescribingPeopleForStudent(studentId, student.schoolId.toString())
      if (release && String(requested.lesson._id) === String(release.lessonId)) {
        return {
          grade: student.grade,
          experienceId: DESCRIBING_PEOPLE_LEVEL_ID,
          studentRoute: '/student/describing-people',
          spokenV2Release: DESCRIBING_PEOPLE_RELEASE,
          curriculumClass: {
            id: curriculumClass._id.toString(),
            grade: student.grade,
            name: curriculumClass.name,
            order: curriculumClass.order,
          },
          level: { ...level, id: level._id.toString(), classId: level.classId.toString() },
          lesson: { ...requested.lesson, id: requested.lesson._id.toString(), levelId: level._id.toString() },
          activities: [],
          completedActivityIds: [],
        }
      }
    }
    if (student.grade === 5 && level.number === 2 &&
        (level.title === 'Health and the Doctor' || requested.lesson.settings?.experienceId === HEALTH_DOCTOR_LEVEL_ID)) {
      const release = await publishedHealthDoctorForStudent(studentId, student.schoolId.toString())
      if (!release || String(requested.lesson._id) !== String(release.lessonId)) {
        throw ApiError.activityUnavailable('The certified Health and the Doctor classroom is not yet available to this student')
      }
      return {
        grade: student.grade,
        experienceId: HEALTH_DOCTOR_LEVEL_ID,
        studentRoute: '/student/health-and-doctor',
        spokenV2Release: HEALTH_DOCTOR_RELEASE,
        curriculumClass: {
          id: curriculumClass._id.toString(),
          grade: student.grade,
          name: curriculumClass.name,
          order: curriculumClass.order,
        },
        level: { ...level, id: level._id.toString(), classId: level.classId.toString() },
        lesson: { ...requested.lesson, id: requested.lesson._id.toString(), levelId: level._id.toString() },
        activities: [],
        completedActivityIds: [],
      }
    }
    if (student.grade === 5 && level.number === 3 &&
        (level.title === 'Shopping and Bargaining' || requested.lesson.settings?.experienceId === SHOPPING_BARGAINING_LEVEL_ID)) {
      const release = await publishedShoppingBargainingForStudent(studentId, student.schoolId.toString())
      if (!release || String(requested.lesson._id) !== String(release.lessonId)) {
        throw ApiError.activityUnavailable('Complete the certified Class 5 Level 2 classroom before opening Level 3')
      }
      return {
        grade: student.grade,
        experienceId: SHOPPING_BARGAINING_LEVEL_ID,
        studentRoute: '/student/shopping-and-bargaining',
        spokenV2Release: SHOPPING_BARGAINING_RELEASE,
        curriculumClass: {
          id: curriculumClass._id.toString(),
          grade: student.grade,
          name: curriculumClass.name,
          order: curriculumClass.order,
        },
        level: { ...level, id: level._id.toString(), classId: level.classId.toString() },
        lesson: { ...requested.lesson, id: requested.lesson._id.toString(), levelId: level._id.toString() },
        activities: [],
        completedActivityIds: [],
      }
    }
    const directions = student.grade===6 && level.number===2 &&
      (level.title==='Giving Directions' || requested.lesson.settings?.experienceId===directionsId)
    const story = student.grade===6 && level.number===1 && level.title==='Story Retelling'
    const likes = student.grade === 4 ? await publishedLikesForStudent(studentId, String(student.schoolId)) : null
    const parallelGrade = likes?.parallel
    const parallelLesson=student.grade===4 && requested.lesson.settings?.delivery==='parallel-r1'
    const market=parallelLesson && level.number===2
    if (directions || story || market || ((requiresClass4LikesRelease(student.grade,level) || parallelLesson && level.number===1) && (!parallelGrade || parallelLesson))) {
      const release = directions ? await publishedDirectionsForStudent(studentId,String(student.schoolId)) : market ? await publishedMarketForStudent(studentId,String(student.schoolId)) : story ? await publishedRetellingForStudent(studentId,String(student.schoolId)) : likes
      if(directions && !release?.lessonId.equals(requested.lesson._id))throw ApiError.activityUnavailable('Finish Story Retelling teaching first')
      if((story||parallelLesson) && !release?.lessonId.equals(requested.lesson._id)) throw ApiError.activityUnavailable('Story Retelling is unavailable')
      if (!release) {
        throw ApiError.activityUnavailable(
          'Class 4 Level 1 is unavailable until its approved Likes and Dislikes lesson is published for your account.',
        )
      }
      return {
        grade: student.grade,
        experienceId: directions?directionsId:market?marketId:story?retellingId:likesId,
        studentRoute: directions?'/student/giving-directions':market?'/student/market-and-money':story?'/student/story-retelling':'/student/likes-and-dislikes',
        curriculumClass: {
          id: curriculumClass._id.toString(),
          grade: student.grade,
          name: curriculumClass.name,
          order: curriculumClass.order,
        },
        level: { ...level, id: level._id.toString(), classId: level.classId.toString() },
        lesson: { ...requested.lesson, id: requested.lesson._id.toString(), levelId: level._id.toString() },
        activities: [],
        completedActivityIds: [],
      }
    }
    if (access.isClass2DraftAcceptance && access.class2DraftContract) {
      const activities = await Activity.find({
        lessonId: requested.lesson._id,
        status: 'draft',
        curriculumVersion: CLASS2_DRAFT_CURRICULUM_VERSION,
        activityKey: { $in: access.class2DraftContract.activities.map(item => item.key) },
      }).select('-answer -answerConfig').sort('order').lean()
      if (activities.length !== access.class2DraftContract.activities.length) {
        throw ApiError.activityUnavailable('The local Class 2 draft acceptance activities are incomplete')
      }
      return {
        grade: student.grade,
        experienceId: 'g02-l01',
        class2ChapterIntroduction: access.class2DraftContract.chapterIntroduction,
        class2Homework: access.class2DraftContract.homework,
        localDraftAcceptance: true,
        curriculumClass: {
          id: curriculumClass._id.toString(),
          grade: student.grade,
          name: curriculumClass.name,
          order: curriculumClass.order,
        },
        level: { ...level, id: level._id.toString(), classId: level.classId.toString() },
        lesson: {
          ...requested.lesson,
          settings: omitClass2LessonContract(requested.lesson.settings),
          id: requested.lesson._id.toString(),
          levelId: level._id.toString(),
        },
        activities: activities.map(item => ({
          ...item,
          id: item._id.toString(),
          lessonId: item.lessonId.toString(),
        })),
        completedActivityIds: await class2DraftRehearsedActivities(studentId, lessonId),
      }
    }
    if(student.grade===1&&level.number===2){
      const helloRelease=await publishedHelloForStudent(studentId)
      if(helloRelease||requested.lesson.settings?.experienceId===COLOURS_LEVEL){
        const colours=helloRelease?(await spokenClass1Journey(studentId,helloRelease,String(student.schoolId))).colours:null
        if(!colours||colours.lessonId!==lessonId||colours.levelId!==String(level._id))throw ApiError.activityUnavailable('Colours is not approved for this student')
        return {grade:1,experienceId:COLOURS_LEVEL,curriculumClass:{id:String(curriculumClass._id),grade:1,name:curriculumClass.name,order:curriculumClass.order},level:{...level,title:'Colours',place:'Rainbow Workshop',id:String(level._id),classId:String(level.classId)},lesson:{...requested.lesson,id:lessonId,levelId:String(level._id)},activities:[],completedActivityIds:[]}
      }
    }
    // A published URL is not itself permission to skip an unfinished level.
    await ProgressService.assertLevelAccessible(studentId, curriculumClass._id.toString(), level._id.toString())
    // Existing student bookmarks may point to the old v2 ObjectId. Resolve
    // only within the SAME authenticated Class 1 level and demo curriculum.
    const publishedFirstDay = !isClass1Demo && student.grade === 1 &&
      level.number === 1 && level.status === 'active' && level.availability === 'PUBLISHED'
    const firstDayCandidates = isClass1Demo || publishedFirstDay
      ? await Lesson.find({
          levelId: level._id,
          ...(isClass1Demo ? CLASS1_DEMO_LESSON_FILTER : {
            status: 'active',
            'settings.experienceId': CLASS1_DEMO_EXPERIENCE_ID,
          }),
          'settings.lessonPlanRevision': { $in: [CLASS1_FIRST_DAY_POEM_REVISION, CLASS1_FIRST_DAY_PARALLEL_REVISION] },
        }).lean()
      : []
    const firstDay = preferClass1FirstDayLesson(firstDayCandidates)[0] || null
    const lesson = firstDay || requested.lesson
    const contentStatus = isKGPilot || isClass1Demo ? 'draft' : 'active'
    const [progress, activities] = await Promise.all([
      ProgressService.getForStudent(studentId, curriculumClass._id.toString()),
      Activity.find({
        lessonId: lesson._id,
        ...(isClass1Demo ? CLASS1_DEMO_ACTIVITY_FILTER : { status: contentStatus }),
        ...(firstDay ? { activityKey: firstDay.settings?.lessonPlanRevision === CLASS1_FIRST_DAY_POEM_REVISION
          ? /^class1-l01-v4-poem-/ : /^class1-l01-v3-/ } : {}),
        ...(isClass1Demo ? { core: { $ne: false }, required: { $ne: false } } : {}),
      })
        .select('-answer -answerConfig')
        .sort('order').lean(),
    ])
    const levelProgress = progress.levels.find(item => item.levelId.toString() === level._id.toString())
    if (!levelProgress || levelProgress.status === 'locked') {
      throw ApiError.activityUnavailable('Finish your previous level before opening this lesson')
    }
    let previousLessonId:string|undefined
    if(student.grade===4 && level.number>1 && (progress.likesPractice && !parallelGrade ||
      await Level.exists({classId:curriculumClass._id,number:1,title:'Likes and Dislikes'}))){
      const previous=await Level.findOne({classId:curriculumClass._id,number:level.number-1,status:'active',availability:'PUBLISHED'}).select('_id').lean()
      if(!likes || !previous || !approvedClassFourActivity(lesson.settings) ||
        !progress.levels.some(item=>item.levelId.equals(previous._id)&&item.status==='completed') ||
        !hasCompletedLikes(progress,likes) ||
        (level.requiredLevelId && !previous._id.equals(level.requiredLevelId))){
        throw ApiError.activityUnavailable('Finish your previous published level first')
      }
      if(level.number===2 && previous._id.equals(likes.levelId))previousLessonId=String(likes.lessonId)
      else if(level.number>2){
        const prior=await Lesson.findOne({levelId:previous._id,status:'active','settings.reviewStatus':'approved',
          'settings.studentPlayable':true,'settings.spokenV2Release':{$exists:false}}).sort('order').select('_id').lean()
        if(prior && await Activity.exists({lessonId:prior._id,status:'active'}))previousLessonId=String(prior._id)
      }
    }
    if (!activities.length) throw ApiError.activityUnavailable('This lesson has no published activities')
    const class2Contract = resolveClass2StudentContract({
      grade: student.grade, levelNumber: level.number,
      levelStatus: level.status ?? '', levelAvailability: level.availability ?? '',
      lessonSettings: lesson.settings,
      activityKeys: activities.map(item => item.activityKey ?? ''),
    })
    const grade3ExperienceId = resolveGrade3StudentExperience({
      grade: student.grade,
      levelNumber: level.number,
      levelStatus: level.status ?? '',
      levelAvailability: level.availability ?? '',
      lessonStatus: lesson.status ?? '',
      lessonSettings: lesson.settings,
      activities,
    })
    const lessonProgress = levelProgress.lessons.find(item => item.lessonId.toString() === lesson._id.toString())
    return {
      grade: student.grade,
      experienceId: class2Contract ? 'g02-l01' : (isClass1Demo || firstDay) ? CLASS1_DEMO_EXPERIENCE_ID : grade3ExperienceId,
      ...(previousLessonId ? {previousLessonId} : {}),
      ...(class2Contract ? { class2ChapterIntroduction: class2Contract.chapterIntroduction,
        class2Homework: class2Contract.homework } : {}),
      curriculumClass: { id: curriculumClass._id.toString(), grade: student.grade, name: curriculumClass.name, order: curriculumClass.order },
      level: { ...level,
        ...(firstDay ? firstDay.settings?.lessonPlanRevision === CLASS1_FIRST_DAY_POEM_REVISION
          ? { title: 'My First Day — Poem Garden', place: 'Poem Garden',
              learningObjectives: ['Listen, chant and recite the whole Grade One Balbharati 1.1 poem'] }
          : { title: 'My First Day — School Adventure', place: 'School Garden',
              learningObjectives: ['Speak the First Day school actions in English'] } : {}),
        id: level._id.toString(), classId: level.classId.toString() },
      lesson: { ...lesson, ...(class2Contract ? { settings: omitClass2LessonContract(lesson.settings) } : {}), id: lesson._id.toString(), levelId: level._id.toString() },
      activities: activities.map(item => {
        const presented = isKGPilot ? presentKGPilotActivity(item) : item
        return { ...presented, id: item._id.toString(), lessonId: item.lessonId.toString() }
      }),
      completedActivityIds: lessonProgress?.completedActivityIds.map(id => id.toString()) || [],
    }
  },
}
