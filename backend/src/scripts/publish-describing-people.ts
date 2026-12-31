/** Idempotent publisher for Class 5 Level 1 — Describing People (spoken-v2-g05-l01).
 * Creates/updates Class 5, Level 1 (PUBLISHED), Levels 2–8 (UPCOMING/locked for the 8-level journey map),
 * and the single active student-playable Lesson release — never mutating KG, Classes 1–4, or student history.
 *
 * Dry run by default.
 *   Publish:  $env:TALKORA_SPOKEN_V2_PUBLISH='YES'; pnpm exec tsx src/scripts/publish-describing-people.ts --publish
 *   Rollback: $env:TALKORA_SPOKEN_V2_PUBLISH='YES'; pnpm exec tsx src/scripts/publish-describing-people.ts --rollback
 */
import 'dotenv/config'
import mongoose, { Types } from 'mongoose'
import { assertStandalonePublicationAllowed } from '../config/standalone-publication'
import { env } from '../config/env'
import { CurriculumClass } from '../models/CurriculumClass'
import { Level } from '../models/Level'
import { Lesson } from '../models/Lesson'
import {
  DESCRIBING_PEOPLE_DATA,
  DESCRIBING_PEOPLE_LEVEL_ID,
  DESCRIBING_PEOPLE_REVISION,
} from '../curriculum/spoken-v2/describing-people'
import { DESCRIBING_PEOPLE_RELEASE } from '../services/describing-people-practice'

const CLASS5_LEVEL_PLAN = [
  { number: 1, title: 'Describing People', place: 'Friendship Campus', term: 1, availability: 'PUBLISHED' as const },
  { number: 2, title: 'Health and the Doctor', place: 'Wellness Clinic', term: 1, availability: 'UPCOMING' as const },
  { number: 3, title: 'Shopping and Bargaining', place: 'Bazaar Square', term: 1, availability: 'UPCOMING' as const },
  { number: 4, title: 'Hobbies and Free Time', place: 'Creativity Club', term: 1, availability: 'UPCOMING' as const },
  { number: 5, title: 'My Town', place: 'City Outlook', term: 2, availability: 'UPCOMING' as const },
  { number: 6, title: 'Jobs and Work', place: 'Career Plaza', term: 2, availability: 'UPCOMING' as const },
  { number: 7, title: 'Past Events', place: 'Memory Lane', term: 2, availability: 'UPCOMING' as const },
  { number: 8, title: 'Plans and the Future', place: 'Summit Stage', term: 2, availability: 'UPCOMING' as const },
]

async function main() {
  const apply = process.argv.includes('--publish')
  const rollback = process.argv.includes('--rollback')
  if (apply && rollback) throw Error('Choose either --publish or --rollback')
  assertStandalonePublicationAllowed(apply||rollback)

  await mongoose.connect(env.mongodbUri)
  try {
    const dbName = mongoose.connection.db?.databaseName ?? 'unknown'
    let grade: { _id: Types.ObjectId; name: string; status: 'active' | 'draft' } | null =
      await CurriculumClass.findOne({ grade: 5 }).select('_id name status').lean()
    const existingLevels = grade
      ? await Level.find({ classId: grade._id }).select('_id number title availability status').sort('number').lean()
      : []

    const level1 = existingLevels.find(l => l.number === 1)
    const previousLessons = level1
      ? await Lesson.find({
          levelId: level1._id,
          'settings.spokenV2Release': DESCRIBING_PEOPLE_RELEASE,
        }).select('_id status settings').lean()
      : []

    if (previousLessons.length > 1) {
      throw Error('Duplicate Class 5 Level 1 release lessons detected; repair before publishing')
    }

    console.log(JSON.stringify({
      mode: rollback ? 'ROLLBACK' : apply ? 'PUBLISH' : 'DRY_RUN',
      database: dbName,
      levelId: DESCRIBING_PEOPLE_LEVEL_ID,
      release: DESCRIBING_PEOPLE_RELEASE,
      revision: DESCRIBING_PEOPLE_REVISION,
      sessions: DESCRIBING_PEOPLE_DATA.sessions.length,
      existingClass5: grade ? { id: String(grade._id), status: grade.status } : null,
      existingLevelCount: existingLevels.length,
      existingReleaseStatus: previousLessons[0]?.status ?? 'absent',
    }, null, 2))

    if (rollback) {
      if (process.env.TALKORA_SPOKEN_V2_PUBLISH !== 'YES') {
        throw Error('Set TALKORA_SPOKEN_V2_PUBLISH=YES to confirm rollback')
      }
      if (previousLessons[0]) {
        await Lesson.updateOne(
          { _id: previousLessons[0]._id },
          { $set: { status: 'draft', 'settings.studentPlayable': false } },
        )
      }
      if (level1) {
        await Level.updateOne(
          { _id: level1._id },
          { $set: { availability: 'UPCOMING', status: 'draft' } },
        )
      }
      console.log('ROLLED BACK Class 5 Level 1; student history untouched.')
      return
    }

    if (!apply) {
      console.log('Dry run complete. Pass --publish with TALKORA_SPOKEN_V2_PUBLISH=YES to publish to MongoDB.')
      return
    }

    if (process.env.TALKORA_SPOKEN_V2_PUBLISH !== 'YES') {
      throw Error('Set TALKORA_SPOKEN_V2_PUBLISH=YES to confirm live Class 5 Level 1 publication')
    }

    // 1. Ensure active Class 5 CurriculumClass
    if (!grade) {
      const created = await CurriculumClass.create({
        grade: 5,
        name: 'Class 5',
        order: 5,
        status: 'active',
        description: 'CEFR A2 Spoken English — 8-level adventure journey.',
      })
      grade = { _id: created._id, name: created.name, status: created.status }
      console.log('CREATED CurriculumClass Class 5:', String(grade._id))
    } else if (grade.status !== 'active') {
      await CurriculumClass.updateOne({ _id: grade._id }, { $set: { status: 'active' } })
      console.log('ACTIVATED CurriculumClass Class 5:', String(grade._id))
    }

    // 2. Ensure all 8 Class 5 levels exist (Level 1 PUBLISHED, Levels 2–8 UPCOMING)
    let level1Id: Types.ObjectId | null = null
    for (const plan of CLASS5_LEVEL_PLAN) {
      const existing = existingLevels.find(l => l.number === plan.number)
      const isLevel1 = plan.number === 1
      if (existing) {
        if (isLevel1) {
          await Level.updateOne(
            { _id: existing._id },
            {
              $set: {
                title: plan.title,
                place: plan.place,
                availability: 'PUBLISHED',
                status: 'active',
                requiredLevelId: null,
              },
            },
          )
          level1Id = existing._id
          console.log('UPDATED Level 1 -> PUBLISHED:', String(existing._id))
        } else {
          console.log(`KEPT Level ${plan.number} (${existing.title}) [${existing.availability}]`)
        }
      } else {
        const created = await Level.create({
          classId: grade._id,
          number: plan.number,
          order: plan.number,
          unitNumber: plan.number,
          title: plan.title,
          place: plan.place,
          term: plan.term,
          status: isLevel1 ? 'active' : 'draft',
          availability: plan.availability,
          requiredLevelId: null,
          curriculumVersion: isLevel1 ? DESCRIBING_PEOPLE_LEVEL_ID : `spoken-v2-g05-l0${plan.number}`,
        })
        if (isLevel1) level1Id = created._id
        console.log(`CREATED Level ${plan.number}: ${plan.title} [${plan.availability}]`)
      }
    }

    if (!level1Id) throw Error('Failed to resolve Class 5 Level 1')

    // 3. Upsert the single active student-playable Lesson for Level 1
    const lessonPayload = {
      levelId: level1Id,
      title: 'Describing People',
      subtitle: 'Friendship Campus · CEFR A2 · 16 Sessions',
      order: 1,
      estimatedMinutes: 12,
      xpReward: 100,
      status: 'active' as const,
      settings: {
        experienceId: DESCRIBING_PEOPLE_LEVEL_ID,
        spokenV2Release: DESCRIBING_PEOPLE_RELEASE,
        narrationRevision: DESCRIBING_PEOPLE_REVISION,
        studentPlayable: true,
        reviewStatus: 'approved',
        practiceOnly: false,
      },
    }

    if (previousLessons[0]) {
      await Lesson.updateOne({ _id: previousLessons[0]._id }, { $set: lessonPayload })
      console.log('UPDATED Lesson release:', String(previousLessons[0]._id))
    } else {
      const created = await Lesson.create(lessonPayload)
      console.log('CREATED Lesson release:', String(created._id))
    }

    console.log('PUBLISHED Class 5 Level 1 (Describing People) to MongoDB database:', dbName)
  } finally {
    await mongoose.disconnect()
  }
}

main().catch(err => {
  console.error(err instanceof Error ? err.message : String(err))
  process.exitCode = 1
})
