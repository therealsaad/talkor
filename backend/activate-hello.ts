import mongoose from 'mongoose'
import { env } from './src/config/env'
import { connectDatabase } from './src/config/db'
import { CurriculumClass } from './src/models/CurriculumClass'
import { Level } from './src/models/Level'
import { Lesson } from './src/models/Lesson'
import {
  HELLO_RELEASE,
  HELLO_EXPERIENCE,
  helloReleaseLessonId
} from './src/services/spoken-v2-release'
import { readHelloNarration } from './src/services/spoken-v2-fixed-narration'
import { helloPreviewPrompts } from './src/curriculum/spoken-v2/hello-preview'

async function main() {
  const apply = process.argv.includes('--apply')

  await connectDatabase({ autoIndex: false })

  try {
    const grade = await CurriculumClass.findOne({
      _id: '6ad9e214f25f66081f232070',
      grade: 1
    })

    if (!grade) throw Error('Class 1 not found')

    const level = await Level.findOne({
      _id: '6ad9e214f25f66081f232072',
      classId: grade._id,
      number: 1
    })

    if (!level) throw Error('Level 1 not found')

    console.log('DATABASE:', mongoose.connection.name)
    console.log('MODE:', apply ? 'APPLY' : 'DRY RUN')

    if (
      env.speechProvider !== 'sarvam' ||
      env.sarvamSttModel !== 'saaras:v4' ||
      !env.sarvamApiKey.trim() ||
      !env.azureSpeechKey.trim()
    ) {
      throw Error('Real Sarvam and Azure configuration required')
    }

    for (const prompt of helloPreviewPrompts) {
      await readHelloNarration(prompt.id, 'v2')
      console.log('VERIFIED AUDIO:', prompt.id)
    }

    if (!apply) {
      console.log('PREFLIGHT PASSED - DATABASE UNCHANGED')
      return
    }

    const session = await mongoose.startSession()

    try {
      await session.withTransaction(async () => {
        const identity = {
          levelId: level._id,
          'settings.spokenV2Release': HELLO_RELEASE
        }

        const existing = await Lesson.find(identity)
          .limit(2).session(session)

        if (existing.length > 1) {
          throw Error('Duplicate lesson release')
        }

        await CurriculumClass.updateOne(
          { _id: grade._id, grade: 1 },
          { $set: { status: 'active' } },
          { session }
        )

        await Level.updateOne(
          { _id: level._id, classId: grade._id, number: 1 },
          {
            $set: {
              status: 'active',
              availability: 'PUBLISHED'
            }
          },
          { session }
        )

        await Lesson.updateOne(
          {
            _id: existing[0]?._id ??
              helloReleaseLessonId(level._id),
            ...identity
          },
          {
            $set: {
              levelId: level._id,
              title: 'Hello and Me',
              subtitle: 'Spoken English - Class 1',
              order: 1,
              estimatedMinutes: 7,
              xpReward: 0,
              status: 'active',
              settings: {
                experienceId: HELLO_EXPERIENCE,
                spokenV2Release: HELLO_RELEASE,
                narrationRevision: 'v2',
                studentPlayable: true,
                practiceOnly: true
              }
            }
          },
          {
            session,
            upsert: true,
            runValidators: true,
            setDefaultsOnInsert: true
          }
        )
      })

      console.log('SUCCESS: Hello and Me published')
      console.log('Existing student records preserved')
    } finally {
      await session.endSession()
    }
  } finally {
    await mongoose.disconnect()
  }
}

main().catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
