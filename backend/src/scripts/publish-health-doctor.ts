/** Idempotent publisher for Class 5 Level 2 — Health and the Doctor (spoken-v2-g05-l02).
 * Links Level 2 strictly to Level 1 via requiredLevelId so automatic unlocking is
 * enforced by MongoDB + backend services, while keeping Level 3 UPCOMING until published.
 *
 * Dry run by default.
 *   Publish:  $env:TALKORA_SPOKEN_V2_PUBLISH='YES'; pnpm exec tsx src/scripts/publish-health-doctor.ts --publish
 *   Rollback: $env:TALKORA_SPOKEN_V2_PUBLISH='YES'; pnpm exec tsx src/scripts/publish-health-doctor.ts --rollback
 */
import 'dotenv/config'
import mongoose from 'mongoose'
import { env } from '../config/env'
import { CurriculumClass } from '../models/CurriculumClass'
import { Level } from '../models/Level'
import { Lesson } from '../models/Lesson'
import {
  HEALTH_DOCTOR_DATA,
  HEALTH_DOCTOR_LEVEL_ID,
  HEALTH_DOCTOR_REVISION,
} from '../curriculum/spoken-v2/health-and-doctor'
import { HEALTH_DOCTOR_RELEASE } from '../services/health-doctor-practice'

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
    if (!grade) throw Error('Class 5 CurriculumClass missing; publish Level 1 first.')

    const level1 = await Level.findOne({ classId: grade._id, number: 1, availability: 'PUBLISHED' })
      .select('_id title')
      .lean()
    if (!level1) throw Error('Class 5 Level 1 must be PUBLISHED before publishing Level 2.')

    const level2 = await Level.findOne({ classId: grade._id, number: 2 })
      .select('_id title place availability status requiredLevelId')
      .lean()
    const level3 = await Level.findOne({ classId: grade._id, number: 3 })
      .select('_id title availability status')
      .lean()

    const previousLessons = level2
      ? await Lesson.find({
          levelId: level2._id,
          'settings.spokenV2Release': HEALTH_DOCTOR_RELEASE,
        }).select('_id status settings').lean()
      : []

    if (previousLessons.length > 1) {
      throw Error('Duplicate Class 5 Level 2 release lessons detected; repair before publishing')
    }

    console.log(JSON.stringify({
      mode: rollback ? 'ROLLBACK' : apply ? 'PUBLISH' : 'DRY_RUN',
      database: dbName,
      levelId: HEALTH_DOCTOR_LEVEL_ID,
      release: HEALTH_DOCTOR_RELEASE,
      revision: HEALTH_DOCTOR_REVISION,
      sessions: HEALTH_DOCTOR_DATA.sessions.length,
      prerequisiteLevel1Id: String(level1._id),
      existingLevel2: level2 ? { id: String(level2._id), title: level2.title, availability: level2.availability } : null,
      existingLevel3: level3 ? { id: String(level3._id), title: level3.title, availability: level3.availability } : null,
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
      if (level2) {
        await Level.updateOne(
          { _id: level2._id },
          { $set: { availability: 'UPCOMING', status: 'draft' } },
        )
      }
      console.log('ROLLED BACK Class 5 Level 2; student history untouched.')
      return
    }

    if (!apply) {
      console.log('Dry run complete. Pass --publish with TALKORA_SPOKEN_V2_PUBLISH=YES to publish to MongoDB "test".')
      return
    }

    if (process.env.TALKORA_SPOKEN_V2_PUBLISH !== 'YES') {
      throw Error('Set TALKORA_SPOKEN_V2_PUBLISH=YES to confirm live Class 5 Level 2 publication')
    }

    let level2Id = level2?._id ?? null
    if (level2) {
      await Level.updateOne(
        { _id: level2._id },
        {
          $set: {
            title: 'Health and the Doctor',
            place: 'Wellness Clinic',
            availability: 'PUBLISHED',
            status: 'active',
            requiredLevelId: level1._id,
            curriculumVersion: HEALTH_DOCTOR_LEVEL_ID,
          },
        },
      )
      console.log('UPDATED Level 2 -> PUBLISHED (linked to Level 1):', String(level2._id))
    } else {
      const created = await Level.create({
        classId: grade._id,
        number: 2,
        order: 2,
        unitNumber: 2,
        title: 'Health and the Doctor',
        place: 'Wellness Clinic',
        term: 1,
        status: 'active',
        availability: 'PUBLISHED',
        requiredLevelId: level1._id,
        curriculumVersion: HEALTH_DOCTOR_LEVEL_ID,
      })
      level2Id = created._id
      console.log('CREATED Level 2 -> PUBLISHED:', String(created._id))
    }

    const lessonPayload = {
      levelId: level2Id,
      title: 'Health and the Doctor',
      subtitle: 'Wellness Clinic · CEFR A2 · 16 Sessions',
      order: 1,
      estimatedMinutes: 12,
      xpReward: 120,
      status: 'active' as const,
      settings: {
        experienceId: HEALTH_DOCTOR_LEVEL_ID,
        spokenV2Release: HEALTH_DOCTOR_RELEASE,
        narrationRevision: HEALTH_DOCTOR_REVISION,
        studentPlayable: true,
        reviewStatus: 'pending-educator-certification',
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

    console.log('PUBLISHED Class 5 Level 2 (Health and the Doctor) in canonical MongoDB "test". Level 3 remains:', level3?.availability ?? 'absent')
  } finally {
    await mongoose.disconnect()
  }
}

main().catch(err => {
  console.error(err instanceof Error ? err.message : String(err))
  process.exitCode = 1
})
