/** Idempotent publisher for Class 5 Level 3 — Shopping and Bargaining (spoken-v2-g05-l03).
 * Links Level 3 strictly to Level 2 via requiredLevelId so sequential unlocking is
 * enforced by MongoDB + backend services, while keeping Level 4 UPCOMING until ready.
 *
 * Dry run by default.
 *   Publish:  $env:TALKORA_SPOKEN_V2_PUBLISH='YES'; pnpm exec tsx src/scripts/publish-shopping-bargaining.ts --publish
 *   Rollback: $env:TALKORA_SPOKEN_V2_PUBLISH='YES'; pnpm exec tsx src/scripts/publish-shopping-bargaining.ts --rollback
 */
import 'dotenv/config'
import mongoose from 'mongoose'
import { env } from '../config/env'
import { CurriculumClass } from '../models/CurriculumClass'
import { Level } from '../models/Level'
import { Lesson } from '../models/Lesson'
import {
  SHOPPING_BARGAINING_DATA,
  SHOPPING_BARGAINING_LEVEL_ID,
  SHOPPING_BARGAINING_REVISION,
} from '../curriculum/spoken-v2/shopping-and-bargaining'
import { SHOPPING_BARGAINING_RELEASE } from '../services/shopping-bargaining-practice'

async function main() {
  const apply = process.argv.includes('--publish')
  const rollback = process.argv.includes('--rollback')
  if (apply && rollback) throw Error('Choose either --publish or --rollback')

  await mongoose.connect(env.mongodbUri)
  try {
    const dbName = mongoose.connection.db?.databaseName ?? 'unknown'
    if (dbName !== 'test') {
      throw Error(`Refusing to touch non-canonical database "${dbName}". Only canonical "test" is allowed.`)
    }

    const grade = await CurriculumClass.findOne({ grade: 5 }).select('_id name status').lean()
    if (!grade) throw Error('Class 5 CurriculumClass missing.')

    const level2 = await Level.findOne({ classId: grade._id, number: 2, availability: 'PUBLISHED' })
      .select('_id title')
      .lean()
    const level3 = await Level.findOne({ classId: grade._id, number: 3 })
      .select('_id title place availability status requiredLevelId')
      .lean()
    const level4 = await Level.findOne({ classId: grade._id, number: 4 })
      .select('_id title availability status')
      .lean()

    const previousLessons = level3
      ? await Lesson.find({
          levelId: level3._id,
          'settings.spokenV2Release': SHOPPING_BARGAINING_RELEASE,
        }).select('_id status settings').lean()
      : []

    console.log(JSON.stringify({
      mode: rollback ? 'ROLLBACK' : apply ? 'PUBLISH' : 'DRY_RUN',
      database: dbName,
      levelId: SHOPPING_BARGAINING_LEVEL_ID,
      release: SHOPPING_BARGAINING_RELEASE,
      revision: SHOPPING_BARGAINING_REVISION,
      sessions: SHOPPING_BARGAINING_DATA.sessions.length,
      prerequisiteLevel2Id: level2 ? String(level2._id) : 'NOT_PUBLISHED_YET',
      existingLevel3: level3 ? { id: String(level3._id), title: level3.title, availability: level3.availability } : null,
      existingLevel4: level4 ? { id: String(level4._id), title: level4.title, availability: level4.availability } : null,
      existingReleaseStatus: previousLessons[0]?.status ?? 'absent',
    }, null, 2))

    if (rollback) {
      if (process.env.TALKORA_SPOKEN_V2_PUBLISH !== 'YES') throw Error('Set TALKORA_SPOKEN_V2_PUBLISH=YES')
      if (previousLessons[0]) await Lesson.updateOne({ _id: previousLessons[0]._id }, { $set: { status: 'draft', 'settings.studentPlayable': false } })
      if (level3) await Level.updateOne({ _id: level3._id }, { $set: { availability: 'UPCOMING', status: 'draft' } })
      console.log('ROLLED BACK Class 5 Level 3; student history untouched.')
      return
    }

    if (!apply) {
      console.log('Dry run complete. Publish Level 2 first, then pass --publish with TALKORA_SPOKEN_V2_PUBLISH=YES.')
      return
    }

    if (!level2) throw Error('Class 5 Level 2 must be PUBLISHED before publishing Level 3.')
    if (process.env.TALKORA_SPOKEN_V2_PUBLISH !== 'YES') throw Error('Set TALKORA_SPOKEN_V2_PUBLISH=YES')

    let level3Id = level3?._id ?? null
    if (level3) {
      await Level.updateOne(
        { _id: level3._id },
        {
          $set: {
            title: 'Shopping and Bargaining',
            place: 'Bazaar Square',
            availability: 'PUBLISHED',
            status: 'active',
            requiredLevelId: level2._id,
            curriculumVersion: SHOPPING_BARGAINING_LEVEL_ID,
          },
        },
      )
    } else {
      const created = await Level.create({
        classId: grade._id, number: 3, order: 3, unitNumber: 3,
        title: 'Shopping and Bargaining', place: 'Bazaar Square', term: 1,
        status: 'active', availability: 'PUBLISHED', requiredLevelId: level2._id,
        curriculumVersion: SHOPPING_BARGAINING_LEVEL_ID,
      })
      level3Id = created._id
    }

    const lessonPayload = {
      levelId: level3Id,
      title: 'Shopping and Bargaining',
      subtitle: 'Bazaar Square · CEFR A2 · 16 Sessions',
      order: 1,
      estimatedMinutes: 12,
      xpReward: 140,
      status: 'active' as const,
      settings: {
        experienceId: SHOPPING_BARGAINING_LEVEL_ID,
        spokenV2Release: SHOPPING_BARGAINING_RELEASE,
        narrationRevision: SHOPPING_BARGAINING_REVISION,
        studentPlayable: true,
        reviewStatus: 'pending-educator-certification',
        practiceOnly: false,
      },
    }

    if (previousLessons[0]) await Lesson.updateOne({ _id: previousLessons[0]._id }, { $set: lessonPayload })
    else await Lesson.create(lessonPayload)

    console.log('PUBLISHED Class 5 Level 3 in canonical MongoDB "test". Level 4 remains:', level4?.availability ?? 'absent')
  } finally {
    await mongoose.disconnect()
  }
}

main().catch(err => {
  console.error(err instanceof Error ? err.message : String(err))
  process.exitCode = 1
})
