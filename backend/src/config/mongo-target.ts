/**
 * One verified Atlas target for Talkora's real classroom data.
 * This is configuration-only: it never connects to or changes a database.
 */
export const TALKORA_ATLAS_HOST = 'cluster0.2klzqi0.mongodb.net'
export const TALKORA_PRODUCTION_DATABASE = 'test'

export interface MongoTarget {
  databaseName: string
  canonicalAtlas: boolean
  explicitPath: boolean
}

export function resolveMongoTarget(
  uri: string,
  nodeEnv: string,
  configuredDatabase?: string,
): MongoTarget {
  let parsed: URL
  try {
    parsed = new URL(uri)
  } catch {
    throw new Error('Invalid MongoDB connection configuration')
  }
  if (parsed.protocol !== 'mongodb:' && parsed.protocol !== 'mongodb+srv:') {
    throw new Error('Expected a MongoDB connection URI')
  }
  if (parsed.hash) throw new Error('MongoDB URI must not contain a fragment')
  let databaseName: string
  try {
    databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ''))
  } catch {
    throw new Error('Invalid MongoDB database path')
  }
  if (databaseName && !/^[A-Za-z0-9_-]+$/.test(databaseName)) {
    throw new Error('MongoDB URI must name a single valid database')
  }
  const explicitPath = databaseName.length > 0
  const canonicalAtlas =
    parsed.protocol === 'mongodb+srv:' &&
    parsed.hostname.toLowerCase() === TALKORA_ATLAS_HOST &&
    parsed.port === ''
  if (canonicalAtlas) {
    // Backward compatibility only for the verified cluster: the old Atlas URI
    // omitted /test. Pass the database explicitly to the driver in every case.
    if (explicitPath && databaseName !== TALKORA_PRODUCTION_DATABASE) {
      throw new Error('MongoDB target mismatch: the verified Atlas cluster must use /test')
    }
    databaseName = TALKORA_PRODUCTION_DATABASE
  } else {
    const local = parsed.protocol === 'mongodb:' &&
      ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname.toLowerCase())
    if (nodeEnv === 'production' || !local) {
      throw new Error('MongoDB target is not the verified Talkora Atlas cluster')
    }
    if (!explicitPath) {
      throw new Error('Local MongoDB URI requires an explicit database path')
    }
  }
  if (configuredDatabase?.trim() && configuredDatabase.trim() !== databaseName) {
    throw new Error('MONGODB_DATABASE conflicts with the verified URI database')
  }
  for (const [key, value] of parsed.searchParams) {
    if (key.toLowerCase() === 'dbname' && value !== databaseName) {
      throw new Error('MongoDB URI contains a conflicting database option')
    }
  }
  return { databaseName, canonicalAtlas, explicitPath }
}

/** Legacy demo seed intentionally changes credentials, deletes curriculum and
 * resets progress. It is not a production migration or curriculum publisher. */
export function assertLegacySeedTarget(
  uri: string,
  nodeEnv: string,
  acknowledged: boolean,
  configuredDatabase?: string,
): void {
  const target = resolveMongoTarget(uri, nodeEnv, configuredDatabase)
  if (!acknowledged || nodeEnv !== 'development' || target.canonicalAtlas ||
      target.databaseName !== 'talkora-test' || !target.explicitPath) {
    throw new Error('Destructive legacy seed is disabled for real data; requires --allow-destructive-local-seed and the explicit local talkora-test fixture in development')
  }
}
