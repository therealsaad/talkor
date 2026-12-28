import mongoose from 'mongoose'

/** Activity attempts and learner progress are committed in one transaction.
 * Atlas replica sets and mongos support this; standalone MongoDB does not.
 * Fail production startup rather than silently serving a non-atomic progress path. */
export async function requireMongoTransactionSupport(): Promise<void> {
  const db = mongoose.connection.db
  if (!db || mongoose.connection.readyState !== 1) {
    throw new Error('MongoDB must be connected before transaction preflight')
  }
  let hello: { setName?: unknown; msg?: unknown }
  try {
    hello = await db.admin().command({ hello: 1 }) as { setName?: unknown; msg?: unknown }
  } catch {
    throw new Error('MongoDB topology preflight failed; transactional progress is unavailable')
  }
  if (typeof hello.setName !== 'string' && hello.msg !== 'isdbgrid') {
    throw new Error('Production progress writes require a MongoDB replica set or mongos')
  }
}
