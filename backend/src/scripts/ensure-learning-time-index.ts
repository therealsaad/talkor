import { connectDatabase, disconnectDatabase } from '../config/db'
import { LearningTimeDay } from '../models/LearningTimeDay'

/** Targeted, additive migration. Never sync/drop indexes or change documents. */
async function main() {
  await connectDatabase({ autoIndex: false })
  try {
    await LearningTimeDay.createIndexes()
    const indexes = await LearningTimeDay.collection.indexes()
    if (!indexes.some(index => index.name === 'learning_time_school_student_day_v1' &&
      JSON.stringify(index.key) === JSON.stringify({ schoolId: 1, studentId: 1, day: 1 }))) {
      throw new Error('Reporting index was not verified')
    }
    console.info('Verified learning_time_school_student_day_v1')
  } finally { await disconnectDatabase() }
}
void main().catch(() => { console.error('Reporting index migration failed'); process.exitCode = 1 })
