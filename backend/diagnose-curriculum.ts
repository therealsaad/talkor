import mongoose from 'mongoose'
import { env } from './src/config/env'
import { CurriculumClass } from './src/models/CurriculumClass'
import { Level } from './src/models/Level'
import { Student } from './src/models/Student'

async function main() {
  await mongoose.connect(env.mongodbUri)

  console.log('DATABASE:', mongoose.connection.name)

  console.log('CLASSES:', JSON.stringify(
    await CurriculumClass.find()
      .select('grade name status').lean(), null, 2
  ))

  console.log('LEVELS:', JSON.stringify(
    await Level.find({ number: 1 })
      .select('classId title status availability').lean(), null, 2
  ))

  console.log('CLASS 1 STUDENTS:',
    await Student.countDocuments({ grade: 1 })
  )

  await mongoose.disconnect()
}

main().catch(console.error)
