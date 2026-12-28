import { MongoMemoryReplSet, MongoMemoryServer } from 'mongodb-memory-server'
import mongoose from 'mongoose'

let mongod: MongoMemoryServer | null = null
let mongoReplSet: MongoMemoryReplSet | null = null

/**
 * Integration tests spin up a real in-memory MongoDB (mongodb-memory-server) rather than
 * mocking Mongoose, so the tests exercise real queries, indexes, and uniqueness constraints.
 * NOTE: mongodb-memory-server downloads a MongoDB binary the first time it runs, which
 * requires outbound internet access to https://fastdl.mongodb.org. In network-restricted
 * sandboxes this download will fail — run these tests in a normal dev machine or CI runner.
 */
export async function connectTestDatabase() {
  process.env.MONGOMS_STARTUP_TIMEOUT_MS ??= '60000'
  // MONGOMS_VERSION lets a developer pin an older binary; 7.0.x is the default
  // because MongoDB stopped shipping 6.x binaries for Debian 12+ build hosts.
  mongod = await MongoMemoryServer.create({
    binary: { version: process.env.MONGOMS_VERSION ?? '7.0.14' },
    instance: { launchTimeout: 60_000 },
  })
  await mongoose.connect(mongod.getUri())
}

export async function connectReplicaSetTestDatabase() {
  process.env.MONGOMS_STARTUP_TIMEOUT_MS ??= '60000'
  mongoReplSet = await MongoMemoryReplSet.create({
    binary: { version: process.env.MONGOMS_VERSION ?? '7.0.14' },
    replSet: { count: 1 },
    instanceOpts: [{ launchTimeout: 60_000 }],
  })
  await mongoose.connect(mongoReplSet.getUri())
}

export async function disconnectTestDatabase() {
  await mongoose.connection.dropDatabase()
  await mongoose.disconnect()
  if (mongod) await mongod.stop()
  if (mongoReplSet) await mongoReplSet.stop()
  mongod = null
  mongoReplSet = null
}

export async function clearTestDatabase() {
  const collections = mongoose.connection.collections
  for (const key of Object.keys(collections)) {
    await collections[key].deleteMany({})
  }
}
