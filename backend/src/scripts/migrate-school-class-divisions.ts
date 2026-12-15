import { connectDatabase, disconnectDatabase } from '../config/db'
import { School } from '../models/School'
import { ClassroomAllocationService } from '../services/classroom-allocation.service'

async function main() {
  await connectDatabase({ autoIndex: false })
  try {
    const schools = await School.find({}).select('_id').lean()
    for (const school of schools) {
      await ClassroomAllocationService.ensureSchoolDivisions(school._id.toString())
    }
    console.info(`Ensured Class 1-10 divisions A-D for ${schools.length} schools.`)
  } finally {
    await disconnectDatabase()
  }
}

if (require.main === module) {
  void main().catch((error) => {
    console.error('School class-division migration failed:', error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
}
