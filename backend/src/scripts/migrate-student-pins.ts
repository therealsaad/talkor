import 'dotenv/config'
import mongoose from 'mongoose'
import { Student } from '../models/Student'

async function main() {
  // Missing lookup is not proof that a credential should be changed.
  // Real credentials are repaired individually via the school-admin workflow.
  if (process.argv.includes('--apply')) {
    throw new Error('Bulk PIN replacement is disabled. Use verified school-admin PIN repair, or an explicitly confirmed individual reset.')
  }
  const uri = process.env.MONGODB_URI || process.env.MONGO_URI
  if (!uri) throw new Error('Set MONGODB_URI (or MONGO_URI) before running')
  await mongoose.connect(uri, { autoIndex: false, autoCreate: false })
  try {
    const missing = await Student.countDocuments({ pinLookup: null })
    const legacy = await Student.countDocuments({ pinLookup: { $type: 'string' }, pinLookupKeyVersion: { $ne: 'primary' } })
    console.log(JSON.stringify({ missingLookups: missing, legacyLookups: legacy }))
  } finally { await mongoose.disconnect() }
}
main().catch(error => { console.error(error.message); process.exitCode = 1 })
