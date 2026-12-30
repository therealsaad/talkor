import mongoose from 'mongoose'
import { connectDatabase, disconnectDatabase } from '../config/db'
import '../models/School'
import '../models/Teacher'
import '../models/Student'
import '../models/Progress'
import '../models/ActivityAttempt'
import '../models/VoiceSession'
import '../models/Conversation'
import '../models/StudentMemory'
import '../models/MistakeRecord'
import '../models/LearningEvent'
import '../models/LearningTimeDay'
import '../models/Activity'
import '../models/Lesson'
import '../models/Level'
import '../models/CurriculumClass'
import '../models/KGAlphabetAttempt'
import '../models/KGAlphabetProgress'
import '../models/KGAlphabetSubmission'
import '../models/KGIntroPlayback'
import '../models/GuidedSchoolRelease'
import '../models/GuidedUnitSchoolRelease'
import '../models/GuidedClassroomProgress'
import '../models/GuidedLearningMemory'

export type StudentIndexCollection = ReturnType<NonNullable<typeof mongoose.connection.db>['collection']>

async function assertStudentDivisionIndexCanBeCreated(students: StudentIndexCollection): Promise<void> {
  const duplicates = await students.aggregate([
    {
      $group: {
        _id: {
          schoolId: { $ifNull: ['$schoolId', null] },
          grade: { $ifNull: ['$grade', null] },
          division: { $ifNull: ['$division', null] },
          className: { $ifNull: ['$className', null] },
          rollNumber: { $ifNull: ['$rollNumber', null] },
        },
        count: { $sum: 1 },
      },
    },
    { $match: { count: { $gt: 1 } } },
    { $limit: 1 },
  ]).toArray()
  if (duplicates.length) {
    throw new Error(
      'Duplicate Student records violate the division-aware roll-number index (schoolId, grade, division, className, rollNumber). Resolve the duplicate key groups before rerunning index setup.',
    )
  }
}

async function createStudentDivisionIndex(students: StudentIndexCollection): Promise<void> {
  await students.createIndex(
    { schoolId: 1, grade: 1, division: 1, className: 1, rollNumber: 1 },
    { unique: true, name: 'student_roll_per_division_unique_v3' },
  )
  const previousRollIndex = (await students.indexes())
    .find((index) => index.name === 'student_roll_per_class_unique_v2')
  if (previousRollIndex?.name) {
    await students.dropIndex(previousRollIndex.name)
    console.info('Replaced the previous class-scoped Student roll-number index')
  }
  console.info('Ensured division-scoped Student roll-number index')
}

export async function runIndexMigrations(
  activities: StudentIndexCollection,
  students: StudentIndexCollection,
  createModelIndexes: () => Promise<void>,
): Promise<void> {
  await assertStudentDivisionIndexCanBeCreated(students)

  const lessonOrder = (await activities.indexes()).find((index) => index.name === 'lessonId_1_order_1')
  if (lessonOrder && !lessonOrder.unique) {
    const duplicates = await activities.aggregate([
      { $group: { _id: { lessonId: '$lessonId', order: '$order' }, count: { $sum: 1 } } },
      { $match: { count: { $gt: 1 } } },
      { $limit: 1 },
    ]).toArray()
    if (duplicates.length) throw new Error('Activity lesson/order values are duplicated; resolve them before creating the unique index')
    await activities.dropIndex('lessonId_1_order_1')
    console.info('Replacing legacy Activity lesson/order index with its unique version')
  }

  await createStudentDivisionIndex(students)

  const studentIndexes = await students.indexes()
  for (const index of studentIndexes) {
    const keys = index.key ? Object.keys(index.key) : []
    const isLegacyRollIndex = keys.length === 1 && keys[0] === 'rollNumber' && index.key?.rollNumber === 1
    const isSchoolWideRollIndex = keys.length === 2 && keys[0] === 'schoolId' && keys[1] === 'rollNumber'
      && index.key?.schoolId === 1 && index.key?.rollNumber === 1
    const isLegacyStudentCodeIndex = keys.length === 2 && keys[0] === 'schoolId' && keys[1] === 'studentCode'
    if (index.name && (isLegacyRollIndex || isSchoolWideRollIndex || isLegacyStudentCodeIndex)) {
      await students.dropIndex(index.name)
      console.info(`Removed legacy Student index ${index.name}`)
    }
  }
  await createModelIndexes()
}

async function main() {
  await connectDatabase({ autoIndex: false })
  try {
    const activities = mongoose.connection.db!.collection('activities')
    const students = mongoose.connection.db!.collection('students')
    await runIndexMigrations(activities, students, async () => {
      for (const name of mongoose.modelNames()) {
        await mongoose.model(name).createIndexes()
        console.info(`Ensured indexes for ${name}`)
      }
    })
  } finally {
    await disconnectDatabase()
  }
}

if (require.main === module) {
  void main().catch((error) => {
    console.error('Index creation failed:', error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
}
