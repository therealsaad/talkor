import { publishedRetellingForStudent, hasCompletedRetelling } from './likes-practice'
import { directionsId, directionsEnd } from '../curriculum/spoken-v2/directions'
import { publishedDirectionsForStudent } from './likes-practice'
import { retellingId, retellingPrompts } from '../curriculum/spoken-v2/retelling'
// TALKORA_CLASS1_STUDENT_DEMO_ROUTE_V1
import {
  ProgressService,
} from './progress.service'

import {
  CurriculumAccessService,
} from './curriculum-access.service'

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
  KG_CURRICULUM_VERSION,
} from './kg-pilot-access'
import { spokenClass1Journey } from './spoken-class1-journey'
import { COLOURS_LEVEL } from '../curriculum/spoken-v2/colours-authoring'
import { hasCompletedLikes, approvedClassFourActivity, publishedLikesForStudent, requiresClass4LikesRelease } from './likes-practice'
import { hasCompletedDescribingPeople, publishedDescribingPeopleForStudent, DESCRIBING_PEOPLE_TOTAL_SESSIONS } from './describing-people-practice'
import { DESCRIBING_PEOPLE_LEVEL_ID } from '../curriculum/spoken-v2/describing-people'
import { hasCompletedHealthDoctor, isHealthDoctorPublishedInDb, publishedHealthDoctorForStudent, HEALTH_DOCTOR_TOTAL_SESSIONS } from './health-doctor-practice'
import { HEALTH_DOCTOR_LEVEL_ID } from '../curriculum/spoken-v2/health-and-doctor'
import { hasCompletedShoppingBargaining, isShoppingBargainingPublishedInDb, publishedShoppingBargainingForStudent, SHOPPING_BARGAINING_TOTAL_SESSIONS } from './shopping-bargaining-practice'
import { SHOPPING_BARGAINING_LEVEL_ID } from '../curriculum/spoken-v2/shopping-and-bargaining'
import { likesId, likesPrompts } from '../curriculum/spoken-v2/likes'
import { publishedHelloForStudent,helloPracticeState,HELLO_EXPERIENCE } from './spoken-v2-release'
import greetingsTurns from '../curriculum/spoken-v2/greetings-turns.json'
import { homePrompts } from '../curriculum/spoken-v2/my-home'
import { toyPrompts } from '../curriculum/spoken-v2/toys-and-play'
import { isMissingKGPilotPicture, presentKGPilotActivity } from './kg-pilot-presentation'
import {
  CLASS1_DEMO_ACTIVITY_FILTER,
  CLASS1_DEMO_LESSON_FILTER,
  CLASS1_DEMO_VERSION,
  CLASS1_FIRST_DAY_PARALLEL_REVISION,
  CLASS1_FIRST_DAY_POEM_REVISION,
  preferClass1FirstDayLesson,
} from './class1-demo-access'

const greetingsTurnCount = greetingsTurns.reduce((count, session) => count + session.turns.length, 0)

/* =========================================================
   STUDENT CURRICULUM SERVICE

   Student contract:

   JWT studentId
        ↓
   Student.grade
        ↓
   CurriculumClass
        ↓
   exactly that student's units
        ↓
   server-owned progress states

   The browser does NOT choose classId or grade.
   ========================================================= */

export const StudentCurriculumService = {
  /* =======================================================
     FULL STUDENT CURRICULUM
     ======================================================= */

  async get(
    studentId: string,
  ) {
    /* =====================================================
       AUTHORITATIVE STUDENT + GRADE
       ===================================================== */

    const {
      student,
      curriculumClass,
      isKGPilot,
      isClass1Demo,
    } =
      await CurriculumAccessService.context(
        studentId,
      )

    /* =====================================================
       ENSURE PROGRESS EXISTS

       IMPORTANT:
       Do not use Progress.findOne() directly here.

       ProgressService owns:
       - initial Unit 1 unlock
       - published-level synchronization
       - curriculum version
       - grade security
       ===================================================== */

    const progress =
      await ProgressService.getForStudent(
        studentId,

        curriculumClass._id.toString(),
      )

    /* =====================================================
       EXACTLY THIS GRADE'S UNIT MAP
       ===================================================== */

    const contentStatus = isKGPilot || isClass1Demo ? 'draft' : 'active'
    const units =
      await Level.find({
        classId:
          curriculumClass._id,

        status: contentStatus,
        ...(isKGPilot
          ? { curriculumVersion: KG_CURRICULUM_VERSION, availability: 'UPCOMING' }
          : isClass1Demo
            ? { curriculumVersion: CLASS1_DEMO_VERSION, number: 1, availability: 'UPCOMING' }
            : {}),
      })
        .sort({
          order: 1,
        })
        .lean()

    /* =====================================================
       LESSONS
       ===================================================== */

    const unitIds =
      units.map(
        (unit) =>
          unit._id,
      )

    const lessonCandidates =
      unitIds.length >
      0
        ? await Lesson.find({
            levelId: {
              $in:
                unitIds,
            },

            ...(isClass1Demo ? CLASS1_DEMO_LESSON_FILTER : { status: contentStatus }),
          })
            .sort({
              levelId: 1,

              order: 1,
            })
            .lean()
        : []
    const story = student.grade===6 ? await publishedRetellingForStudent(studentId,String(student.schoolId)) : null
    const directions = story?.teachingOnly && units.some(u=>u.number===2 && u.title==='Giving Directions')
      ? await publishedDirectionsForStudent(studentId,String(student.schoolId)) : null
    const likesRelease = student.grade===4 ? await publishedLikesForStudent(studentId,String(student.schoolId)) : null
    const likes = likesRelease?.parallel ? null : likesRelease
    // Only the Class 4 spoken/legacy Level 1 is held until the approved Likes release exists.
    const likesUnavailable = student.grade === 4 && !likesRelease
    const describingPeople = student.grade===5 ? await publishedDescribingPeopleForStudent(studentId,String(student.schoolId)) : null
    const healthDoctorPublished = student.grade===5 ? await isHealthDoctorPublishedInDb(curriculumClass._id) : null
    const healthDoctor = student.grade===5 ? await publishedHealthDoctorForStudent(studentId,String(student.schoolId)) : null
    const shoppingPublished = student.grade===5 ? await isShoppingBargainingPublishedInDb(curriculumClass._id) : null
    const shoppingBargaining = student.grade===5 ? await publishedShoppingBargainingForStudent(studentId,String(student.schoolId)) : null
    const hello = student.grade===1?await publishedHelloForStudent(studentId):null
    const helloPractice = hello?await helloPracticeState(studentId,hello):null
    const journey=hello?await spokenClass1Journey(studentId,hello,String(student.schoolId)):null
    const colours=journey?.colours
    const lessons = isClass1Demo
      ? preferClass1FirstDayLesson(lessonCandidates)
      : story ? lessonCandidates.filter(l=>story.lessonId.equals(l._id) || directions?.lessonId.equals(l._id))
      : likes ? lessonCandidates.filter(lesson=>likes.lessonId.equals(lesson._id) || (!likes.levelId.equals(lesson.levelId) && approvedClassFourActivity(lesson.settings)))
      : lessonCandidates.filter(lesson=>
          lesson.settings?.experienceId===COLOURS_LEVEL
            ? String(lesson._id)===colours?.lessonId
            : !lesson.settings?.spokenV2Release
              || (hello&&String(lesson._id)===String(hello.lessonId))
              || (describingPeople&&String(lesson._id)===String(describingPeople.lessonId))
              || (healthDoctorPublished&&String(lesson._id)===String(healthDoctorPublished.lessonId))
              || (shoppingPublished&&String(lesson._id)===String(shoppingPublished.lessonId))
        )

    /* =====================================================
       ACTIVITIES
       ===================================================== */

    const lessonIds =
      lessons.map(
        (lesson) =>
          lesson._id,
      )

    const activities =
      lessonIds.length >
      0
        ? await Activity.find({
            lessonId: {
              $in:
                lessonIds,
            },

            ...(isClass1Demo ? CLASS1_DEMO_ACTIVITY_FILTER : { status: contentStatus }),
            ...(isClass1Demo ? { core: { $ne: false }, required: { $ne: false } } : {}),
          })
            /*
             * Student curriculum must never expose answer keys.
             */
            .select(
              '-answer -answerConfig',
            )
            .sort({
              lessonId:
                1,

              order:
                1,
            })
            .lean()
        : []

    /* =====================================================
       FAST LOOKUPS
       ===================================================== */

    const progressByUnit =
      new Map(
        progress.levels.map(
          (item) => [
            item.levelId.toString(),

            item,
          ],
        ),
      )

    const lessonsByUnit =
      new Map<
        string,
        typeof lessons
      >()

    for (
      const lesson
      of lessons
    ) {
      const key =
        lesson.levelId.toString()

      const collection =
        lessonsByUnit.get(
          key,
        ) ?? []

      collection.push(
        lesson,
      )

      lessonsByUnit.set(
        key,
        collection,
      )
    }

    const activitiesByLesson =
      new Map<
        string,
        typeof activities
      >()

    for (
      const activity
      of activities
    ) {
      const key =
        activity.lessonId.toString()

      const collection =
        activitiesByLesson.get(
          key,
        ) ?? []

      collection.push(
        activity,
      )

      activitiesByLesson.set(
        key,
        collection,
      )
    }

    /* =====================================================
       DETERMINE CURRENT UNIT

       Progress should normally have exactly one:
       unlocked / in-progress unit.

       If migrated data contains more than one, choose the
       earliest unit by authoritative curriculum order.
       ===================================================== */

    let currentUnitId:
      string | null =
      null

    for (
      const unit
      of units
    ) {
      if (isKGPilot
        ? unit.curriculumVersion !== KG_CURRICULUM_VERSION || unit.status !== 'draft' || unit.availability !== 'UPCOMING'
        : isClass1Demo
          ? unit.curriculumVersion !== CLASS1_DEMO_VERSION || unit.number !== 1 || unit.status !== 'draft' || unit.availability !== 'UPCOMING'
          : unit.availability !== 'PUBLISHED') {
        continue
      }

      const unitProgress =
        progressByUnit.get(
          unit._id.toString(),
        )

      if (
        !unitProgress
      ) {
        continue
      }

      if (
        unitProgress.status ===
          'unlocked' ||
        unitProgress.status ===
          'in-progress'
      ) {
        currentUnitId =
          unit._id.toString()

        break
      }
    }

    /* =====================================================
       MAP CONTRACT
       ===================================================== */

    const result =
      units.map(
        (unit) => {
          const unitId =
            unit._id.toString()

          const helloUnit = !!hello && unitId===String(hello.levelId)
          const coloursUnit=!!colours&&unitId===colours.levelId
          const unitProgress = progressByUnit.get(unitId)
          const hideLevelOne = likesUnavailable && requiresClass4LikesRelease(student.grade,unit) && unitProgress?.status !== 'completed'
          const unitLessons = hideLevelOne ? [] : (lessonsByUnit.get(unitId) ?? []).filter(lesson=>helloUnit?String(lesson._id)===String(hello?.lessonId):coloursUnit?String(lesson._id)===colours?.lessonId:true)

          const unitActivities =
            unitLessons.flatMap(
              (lesson) =>
                activitiesByLesson.get(
                  lesson._id.toString(),
                ) ?? [],
            )

          /* ===============================================
             COMPLETED ACTIVITY IDS
             =============================================== */

          const completedIds =
            new Set(
              (
                unitProgress
                  ?.lessons ??
                []
              ).flatMap(
                (
                  lessonProgress,
                ) =>
                  lessonProgress
                    .completedActivityIds
                    .map(
                      (
                        activityId,
                      ) =>
                        activityId.toString(),
                    ),
              ),
            )

          /* ===============================================
             ONLY REQUIRED CORE ACTIVITIES CONTROL %
             =============================================== */

          const requiredActivities =
            unitActivities.filter(
              (activity) =>
                activity.required !==
                  false &&
                activity.core !==
                    false &&
                  !(isKGPilot && isMissingKGPilotPicture(activity)),
            )

          const completedRequired =
            requiredActivities.filter(
              (activity) =>
                completedIds.has(
                  activity._id.toString(),
                ),
            ).length

          const classTwoPracticePercent = unit.number === 1
            ? Math.round((progress.greetingsReview?.cursor ?? 0) * 100 / greetingsTurnCount)
            : unit.number === 2
              ? Math.round((progress.homePractice?.cursor ?? 0) * 100 / homePrompts.length)
              : unit.number === 3
                ? Math.round((progress.toysPractice?.cursor ?? 0) * 100 / toyPrompts.length)
                : null
          const directionsUnit = directions?.levelId.equals(unit._id)
          const directionsCursor = directions && progress.directionsPractice?.lessonId.equals(directions.lessonId)
            ? progress.directionsPractice.cursor : 0
          const storyUnit = story?.levelId.equals(unit._id)
          const storyCursor = story && progress.retellingPractice?.lessonId.equals(story.lessonId) ? progress.retellingPractice.cursor : 0
          const likesUnit = !!likes && unit.number===1
          const likesCursor = likes && progress.likesPractice?.lessonId.equals(likes.lessonId) ? progress.likesPractice.cursor : 0
          const describingPeopleUnit = !!describingPeople && unit.number===1
          const describingPeopleCursor = describingPeople && progress.describingPeoplePractice?.lessonId?.equals(describingPeople.lessonId) ? progress.describingPeoplePractice.cursor : 0
          const describingPeopleComplete = describingPeople ? hasCompletedDescribingPeople(progress, describingPeople) : false
          const healthDoctorUnit = student.grade === 5 && unit.number === 2 && !!healthDoctorPublished
          const healthDoctorCursor = healthDoctorPublished && progress.healthDoctorPractice?.lessonId?.equals(healthDoctorPublished.lessonId) ? progress.healthDoctorPractice.cursor : 0
          const healthDoctorComplete = healthDoctorPublished ? hasCompletedHealthDoctor(progress, healthDoctorPublished) : false
          const shoppingUnit = student.grade === 5 && unit.number === 3 && !!shoppingPublished
          const shoppingCursor = shoppingPublished && progress.shoppingBargainingPractice?.lessonId?.equals(shoppingPublished.lessonId) ? progress.shoppingBargainingPractice.cursor : 0
          const shoppingComplete = shoppingPublished ? hasCompletedShoppingBargaining(progress, shoppingPublished) : false
          const completionPercent = directionsUnit ? Math.round(directionsCursor*100/directionsEnd) : storyUnit ? Math.round(storyCursor*100/retellingPrompts.length) : describingPeopleUnit ? (describingPeopleComplete ? 100 : Math.round(describingPeopleCursor*100/DESCRIBING_PEOPLE_TOTAL_SESSIONS)) : healthDoctorUnit ? (healthDoctorComplete ? 100 : describingPeopleComplete ? Math.round(healthDoctorCursor*100/HEALTH_DOCTOR_TOTAL_SESSIONS) : 0) : shoppingUnit ? (shoppingComplete ? 100 : healthDoctorComplete ? Math.round(shoppingCursor*100/SHOPPING_BARGAINING_TOTAL_SESSIONS) : 0) : likesUnit ? Math.round(likesCursor*100/likesPrompts.length) : coloursUnit&&colours?Math.round(colours.cursor*100/colours.total):helloUnit ? journey?.helloComplete?100:Math.round((helloPractice?.practisedSessionIds.length??0)*100/16) :
            student.grade === 2 && classTwoPracticePercent !== null ? classTwoPracticePercent :
            requiredActivities.length >
            0
              ? Math.round(
                  (
                    completedRequired /
                    requiredActivities.length
                  ) *
                    100,
                )
              : null

          /* ===============================================
             SERVER-OWNED UNIT STATUS
             =============================================== */

          let status:
            | 'CURRENT'
            | 'LOCKED'
            | 'COMPLETED'
            | 'UPCOMING'

          /*
           * Anything other than explicitly PUBLISHED
           * must not become playable.
           */
          if (directionsUnit) {
            // Keep the teaching route launchable for replay; next-lesson still blocks assessment.
            status = 'CURRENT'
          } else if (directions && storyUnit) {
            status = 'LOCKED'
          } else if (story) {
            status = !storyUnit || !['unlocked','in-progress','completed'].includes(progressByUnit.get(String(unit._id))?.status??'') ? 'LOCKED' : hasCompletedRetelling(progress,story) ? 'COMPLETED' : 'CURRENT'
          } else if (likes?.legacy && likesUnit && unitProgress?.status==='completed' && !hasCompletedLikes(progress,likes)) {
            status='CURRENT'
          } else if (describingPeopleUnit) {
            status = describingPeopleComplete ? 'COMPLETED' : 'CURRENT'
          } else if (healthDoctorUnit) {
            // Level 2 automatically unlocks once Level 1 is genuinely completed in MongoDB.
            status = !describingPeopleComplete
              ? 'LOCKED'
              : healthDoctorComplete
                ? 'COMPLETED'
                : healthDoctor
                  ? 'CURRENT'
                  : 'LOCKED'
          } else if (shoppingUnit) {
            // Level 3 unlocks ONLY after genuine saved Level 2 completion & Level 3 publication.
            status = !healthDoctorComplete
              ? 'LOCKED'
              : shoppingComplete
                ? 'COMPLETED'
                : shoppingBargaining
                  ? 'CURRENT'
                  : 'LOCKED'
          } else if (describingPeople && unit.number === 3) {
            const level3Ready = unit.availability === 'PUBLISHED' && unitLessons.length > 0
            status = !level3Ready
              ? 'UPCOMING'
              : healthDoctorComplete
                ? (unitProgress?.status === 'completed' ? 'COMPLETED' : currentUnitId === unitId ? 'CURRENT' : 'LOCKED')
                : 'LOCKED'
          } else if (describingPeople && !describingPeopleUnit) {
            // Level 4+ stays locked/upcoming until its own implementation, publication, and prerequisite complete.
            status = unit.availability === 'PUBLISHED' && describingPeopleComplete && healthDoctorComplete && shoppingComplete ? 'LOCKED' : 'UPCOMING'
          } else if (likes && !likesUnit && (!hasCompletedLikes(progress,likes) || !unitLessons.length || !units.some(prior=>prior.number===unit.number-1 &&
            prior.availability==='PUBLISHED' && (!unit.requiredLevelId || prior._id.equals(unit.requiredLevelId)) && progressByUnit.get(String(prior._id))?.status==='completed'))) {
            status='LOCKED'
          } else if (helloUnit) {
            status=journey?.helloComplete?'COMPLETED':'CURRENT'
          } else if(coloursUnit&&colours){
            status=colours.complete?'COMPLETED':'CURRENT'
          } else if(hello) {
            status='UPCOMING'
          } else if (isKGPilot
            ? unit.curriculumVersion !== KG_CURRICULUM_VERSION || unit.status !== 'draft' || unit.availability !== 'UPCOMING'
            : isClass1Demo
              ? unit.curriculumVersion !== CLASS1_DEMO_VERSION || unit.number !== 1 || unit.status !== 'draft' || unit.availability !== 'UPCOMING'
              : unit.availability !== 'PUBLISHED') {
            status =
              'UPCOMING'
          } else if (
            unitProgress?.status ===
            'completed'
          ) {
            status =
              'COMPLETED'
          } else if (hideLevelOne) {
            status = 'UPCOMING'
          } else if (
            currentUnitId ===
            unitId
          ) {
            status =
              'CURRENT'
          } else {
            status =
              'LOCKED'
          }

          /* ===============================================
             LESSON SUMMARY
             =============================================== */

          // The published First Day lesson retains its syllabus/map identity
          // after the development-only demo flag is no longer in effect.
          const isClass1Level1 = student.grade === 1 && unit.number === 1
          const hasPoem = (isClass1Demo || isClass1Level1) && unitLessons.some(
            lesson => lesson.settings?.lessonPlanRevision === CLASS1_FIRST_DAY_POEM_REVISION,
          )
          const hasFirstDay = (isClass1Demo || isClass1Level1) && unitLessons.some(
            lesson => [CLASS1_FIRST_DAY_PARALLEL_REVISION, CLASS1_FIRST_DAY_POEM_REVISION].includes(String(lesson.settings?.lessonPlanRevision || '')),
          )
          const lessonSummary =
            unitLessons.map(
              (lesson) => {
                const lessonProgress =
                  unitProgress
                    ?.lessons
                    .find(
                      (
                        item,
                      ) =>
                        item.lessonId.toString() ===
                        lesson._id.toString(),
                    )

                return {
                  id:
                    lesson._id.toString(),

                  order:
                    lesson.order,

                  title:
                    lesson.title,

                  subtitle:
                    lesson.subtitle,

                  estimatedMinutes:
                    lesson.estimatedMinutes,

                  xpReward:
                    lesson.xpReward,

                  completed:
                    storyUnit||likesUnit?status==='COMPLETED':helloUnit?!!journey?.helloComplete:coloursUnit?!!colours?.complete:Boolean(
                      lessonProgress
                        ?.completed,
                    ),
                }
              },
            )

          return {
            id:
              unitId,

            unitNumber:
              unit.unitNumber ??
              unit.number,

            /*
             * Curriculum title remains authoritative.
             */
            title:
              helloUnit ? 'Hello and Me' : coloursUnit?'Colours':hasPoem ? 'My First Day — English Poem' : hasFirstDay ? 'My First Day — School Adventure' : unit.title,

            /*
             * Product world label stays separate.
             */
            worldName:
              helloUnit ? 'Hello and Me' : coloursUnit?'Rainbow Workshop':hasPoem ? 'Poem Garden' : hasFirstDay ? 'School Garden' : unit.place,

            term:
              unit.term,

            unitType:
              unit.unitType,

            ...(directions && (storyUnit || directionsUnit) ? {teachingSaved:storyUnit || directionsCursor===directionsEnd} : {}),
            curriculumVersion:
              directionsUnit?directionsId:storyUnit?retellingId:describingPeopleUnit?DESCRIBING_PEOPLE_LEVEL_ID:healthDoctorUnit?HEALTH_DOCTOR_LEVEL_ID:shoppingUnit?SHOPPING_BARGAINING_LEVEL_ID:likesUnit?likesId:helloUnit?HELLO_EXPERIENCE:coloursUnit?COLOURS_LEVEL:unit.curriculumVersion,

            availability:
              hello&&!helloUnit&&!coloursUnit?'UPCOMING' as const:unit.availability,

            status,

            progress:
              completionPercent,

            accuracy:
              helloUnit?0:unitProgress?.accuracy??0,

            totalTimeMs:
              unitProgress
                ?.totalTimeMs ??
              0,

            completedAt:
              helloUnit?null:unitProgress?.completedAt??null,

            unlockedAt:
              unitProgress
                ?.unlockedAt ??
              null,

            badge:
              unit.badge,

            learningObjectives:
              helloUnit?['Practise greetings and simple school English']:hasFirstDay
                ? (hasPoem ? ['Listen and recite My First Day in two-line pairs and as a full poem'] : ['Listen to and speak the First Day school actions in English'])
                : (unit.learningObjectives ?? []),

            speakingGoals:
              hasFirstDay
                ? (hasPoem ? ['Say each two-line poem part and recite all three stanzas'] : ['Speak about school, walk, run, skip, jump, grin, bell and play'])
                : (unit.speakingGoals ?? []),

            lessonCount:
              hello&&!helloUnit&&!coloursUnit?0:unitLessons.length,

            lessons:
              hello&&!helloUnit&&!coloursUnit?[]:lessonSummary,

            source: {
              pdf:
                unit.sourceBook,

              pages:
                unit.sourcePages ??
                [],
            },
          }
        },
      )

    /* =====================================================
       CURRENT UNIT
       ===================================================== */

    const currentUnit =
      result.find(
        (unit) =>
          unit.status ===
          'CURRENT',
      ) ?? null

    /* =====================================================
       RESPONSE

       classId may remain for internal API compatibility,
       but the UI must not treat it as a selector.
       ===================================================== */

    return {
      studentGrade:
        student.grade,

      classId:
        curriculumClass._id.toString(),

      className:
        curriculumClass.name,

      curriculumVersion:
        (isKGPilot ? KG_CURRICULUM_VERSION : isClass1Demo ? CLASS1_DEMO_VERSION : progress.curriculumVersion) ??
        currentUnit
          ?.curriculumVersion ??
        result.find(
          (unit) =>
            unit.availability ===
            'PUBLISHED',
        )?.curriculumVersion ??
        null,

      xp:
        progress.xp,

      stars:
        progress.stars,

      streak:
        progress.streak,

      currentUnitId:
        currentUnit?.id ??
        null,

      completedUnits:
        result.filter(
          (unit) =>
            unit.status ===
            'COMPLETED',
        ).length,

      totalUnits:
        result.length,

      units:
        result,
    }
  },

  /* =======================================================
     CURRENT LEARNING POSITION
     ======================================================= */

  async current(
    studentId: string,
  ) {
    const curriculum =
      await this.get(
        studentId,
      )

    const currentUnit =
      curriculum.units.find(
        (unit) =>
          unit.status ===
          'CURRENT',
      ) ?? null

    if (
      !currentUnit
    ) {
      return {
        ...curriculum,

        currentUnit:
          null,

        currentLesson:
          null,

        currentStage:
          null,

        currentActivity:
          null,
      }
    }

    if(currentUnit.curriculumVersion===directionsId||currentUnit.curriculumVersion===retellingId||currentUnit.curriculumVersion===likesId||currentUnit.curriculumVersion===COLOURS_LEVEL||currentUnit.curriculumVersion===HELLO_EXPERIENCE)return {...curriculum,currentUnit,currentLesson:currentUnit.lessons[0]??null,currentStage:null,currentActivity:null}

    /* =====================================================
       ACCESS CHECK

       Even though get() already derived the unit from the
       student's class, keep the boundary explicit.
       ===================================================== */

    const access = await CurriculumAccessService.context(studentId)
    await CurriculumAccessService.assertLevel(
      studentId,

      currentUnit.id,
    )

    /* =====================================================
       LESSONS
       ===================================================== */

    const contentStatus = access.isKGPilot || access.isClass1Demo ? 'draft' : 'active'
    const lessonCandidates =
      await Lesson.find({
        levelId:
          currentUnit.id,

        ...(access.isClass1Demo ? CLASS1_DEMO_LESSON_FILTER : { status: contentStatus }),
      })
        .sort({
          order: 1,
        })
        .lean()
    const lessons = access.isClass1Demo
      ? preferClass1FirstDayLesson(lessonCandidates)
      : lessonCandidates

    /* =====================================================
       ACTIVITIES
       ===================================================== */

    const lessonIds =
      lessons.map(
        (lesson) =>
          lesson._id,
      )

    const activities =
      lessonIds.length >
      0
        ? await Activity.find({
            lessonId: {
              $in:
                lessonIds,
            },

            ...(access.isClass1Demo ? CLASS1_DEMO_ACTIVITY_FILTER : { status: contentStatus }),
            ...(access.isClass1Demo ? { core: { $ne: false }, required: { $ne: false } } : {}),
          })
            .select(
              '-answer -answerConfig',
            )
            .sort({
              lessonId:
                1,

              order:
                1,
            })
            .lean()
        : []

    /* =====================================================
       PROGRESS

       Safe because StudentCurriculumService.get() already
       ensured progress exists.
       ===================================================== */

    const { curriculumClass } = access

    const progress =
      await ProgressService.getForStudent(
        studentId,

        curriculumClass._id.toString(),
      )

    const levelProgress =
      progress.levels.find(
        (item) =>
          item.levelId.toString() ===
          currentUnit.id,
      )

    const completed =
      new Set(
        (
          levelProgress
            ?.lessons ??
          []
        ).flatMap(
          (
            lessonProgress,
          ) =>
            lessonProgress
              .completedActivityIds
              .map(
                (
                  activityId,
                ) =>
                  activityId.toString(),
              ),
        ),
      )

    /* =====================================================
       FIND FIRST REQUIRED INCOMPLETE ACTIVITY

       Backend controls ordering.
       ===================================================== */

    const next =
      activities.find(
        (activity) =>
          activity.required !==
            false &&
          activity.core !==
            false &&
          !completed.has(
            activity._id.toString(),
          ) && !(access.isKGPilot && isMissingKGPilotPicture(activity)),
      ) ?? null

    /* =====================================================
       CURRENT LESSON
       ===================================================== */

    const currentLesson =
      next
        ? lessons.find(
            (lesson) =>
              lesson._id.toString() ===
              next.lessonId.toString(),
          ) ?? null
        : null

    /* =====================================================
       NO REMAINING REQUIRED ACTIVITY

       This can temporarily happen between the final activity
       attempt and the completed-unit response.
       ===================================================== */

    if (!next) {
      return {
        ...curriculum,

        currentUnit,

        currentLesson:
          null,

        currentStage:
          null,

        currentActivity:
          null,
      }
    }

    const studentActivity = access.isKGPilot ? presentKGPilotActivity(next) : next

    /* =====================================================
       STUDENT-SAFE ACTIVITY CONTRACT
       ===================================================== */

    return {
      ...curriculum,

      currentUnit,

      currentLesson:
        currentLesson
          ? {
              id:
                currentLesson._id.toString(),

              order:
                currentLesson.order,

              title:
                currentLesson.title,

              subtitle:
                currentLesson.subtitle,

              teacherIntroduction:
                currentLesson.teacherIntroduction,

              estimatedMinutes:
                currentLesson.estimatedMinutes,

              xpReward:
                currentLesson.xpReward,
            }
          : null,

      currentStage:
        next.stage,

      currentActivity: {
        id:
          next._id.toString(),

        lessonId:
          next.lessonId.toString(),

        order:
          next.order,

        type:
          next.type,

        stage:
          next.stage,

        core:
          next.core,

        required:
          next.required,

        title:
          studentActivity.title,

        prompt:
          studentActivity.prompt,

        instruction:
          studentActivity.instruction,

        teacherPrompt:
          studentActivity.teacherPrompt ||
          studentActivity.prompt,

        modelSentence:
          next.modelSentence,

        target:
          next.target,

        choices:
          next.choices,

        expectedPatterns:
          next.expectedPatterns,

        keywords:
          next.keywords,

        difficulty:
          next.difficulty,

        xp:
          next.xp,

        estimatedSeconds:
          next.estimatedSeconds,

        allowMic:
          next.allowMic ||
          next.voiceEnabled,

        allowOptions:
          next.allowOptions,

        voiceEnabled:
          next.voiceEnabled,

        aiEnabled:
          next.aiEnabled,

        repeatRequired:
          next.repeatRequired,

        maxConversationTurns:
          next.maxConversationTurns,

        conversationGoal:
          next.conversationGoal,

        source:
          studentActivity.source,

        content:
          studentActivity.content,
      },
    }
  },
}
