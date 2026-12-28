import { MongoClient } from 'mongodb'
import { spokenTeachingRegistry } from '../curriculum/spoken-v2/teaching-registry'
import { greetingsId } from '../curriculum/spoken-v2/greetings'
import { homeId } from '../curriculum/spoken-v2/my-home'
import { toysId } from '../curriculum/spoken-v2/toys-and-play'

// Deliberately avoid application startup, index synchronization and progress initialization.
async function inspect() {
  const uri = process.env.MONGODB_URI
  if (!uri) throw new Error('Missing database configuration')
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 })
  try {
    const db = client.db()
    const grades = await db.collection('curriculumclasses').find({ grade: 2, status: 'active' }).limit(2).toArray()
    if (grades.length !== 1) throw new Error('Expected one active Class 2')
    const levels = await db.collection('levels').find({
      classId: grades[0]._id, number: { $in: [1, 2, 3] },
    }).toArray()
    const titles = ['Greetings and Manners', 'My Home', 'Toys and Play']
    let previous: string | undefined
    for (const [index, id] of [greetingsId, homeId, toysId].entries()) {
      const number = index + 1
      const unit = spokenTeachingRegistry.getUnit(id)
      const matches = levels.filter(level => level.number === number)
      const level = matches[0]
      const issues: string[] = []
      if (matches.length !== 1) issues.push('missing or duplicate level')
      if (unit?.grade !== 2 || unit.level !== number) issues.push('registry mismatch')
      if (level) {
        if (level.title !== titles[index]) issues.push('title mismatch')
        if (level.status !== 'active' || level.availability !== 'PUBLISHED') issues.push('unpublished')
        if (level.requiredLevelId?.toString() !== previous) issues.push('prerequisite mismatch')
        const count = await db.collection('lessons').countDocuments({ levelId: level._id, status: 'active' })
        if (count) issues.push('active lesson records take precedence over spoken routing')
      }
      previous = level?._id.toString()
      console.log({ number, release: unit?.releaseId, issues })
      if (issues.length) process.exitCode = 1
    }
  } finally {
    await client.close()
  }
}

inspect().catch(() => {
  console.error('Unable to inspect Class 2. Check database access and the active grade record.')
  process.exitCode = 1
})
