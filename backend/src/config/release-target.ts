import { createHash, timingSafeEqual } from 'node:crypto'

export type ReleaseTarget = {
  clusterHost: string
  database: string
  serviceId: string
  environmentId: string
  commit: string
}
export const CANONICAL_RELEASE_DATABASE = 'talkor'

/** The existing live database can be used during a separately authorized migration
 * interval. Default is still the canonical target; never discover or select an
 * alternate database from a URI, list of databases or connection error. */
export function configuredReleaseDatabase(env:NodeJS.ProcessEnv):string {
  const database=env.TALKORA_RELEASE_DATABASE||CANONICAL_RELEASE_DATABASE
  if(database===CANONICAL_RELEASE_DATABASE)return database
  if(database==='test'&&env.TALKORA_RELEASE_ALLOW_LEGACY_LIVE_DB==='true')return database
  throw Error('Release database is not explicitly authorized')
}

/** Only allow an explicit Atlas SRV database; never infer "test" or read a local .env. */
export function mongoReleaseTarget(uri: string): { clusterHost: string; database: string } {
  let url: URL
  try { url = new URL(uri) } catch { throw new Error('Invalid MongoDB release configuration') }
  const database = url.pathname.slice(1)
  if (url.protocol !== 'mongodb+srv:' || !url.hostname || url.port ||
      !/^[a-zA-Z0-9_-]+$/.test(database) || !url.hostname.endsWith('.mongodb.net'))
    throw new Error('Explicit Atlas database required')
  return { clusterHost: url.hostname.toLowerCase(), database }
}
export function sameTarget(actual: ReleaseTarget, expected: ReleaseTarget): boolean {
  return actual.clusterHost === expected.clusterHost && actual.database === expected.database &&
    actual.serviceId === expected.serviceId && actual.environmentId === expected.environmentId && actual.commit === expected.commit
}
export function validCommit(value: string): boolean { return /^[a-f0-9]{40}$/.test(value) }
export function validSnapshot(value: string): boolean { return /^[a-f0-9]{64}$/.test(value) }
export function isReleaseMaintainer(role: string, actor = '', trustedCollaborators = ''): boolean {
  if (role === 'admin' || role === 'maintain') return true
  // Personal repositories may expose only the Write role. Explicit one-time delegation
  // from protected environment configuration is required; Write alone never authorizes publishing.
  return role === 'write' && !!actor && trustedCollaborators.split(',')
    .map(name => name.trim().toLowerCase()).includes(actor.toLowerCase())
}
export function validReleaseToken(expected: string, supplied: string): boolean {
  if (expected.length < 32 || !supplied || supplied.length > 1024) return false
  const digest = (value: string) => createHash('sha256').update(value).digest()
  return timingSafeEqual(digest(expected), digest(supplied))
}

/** Rollout can leave this guard unset while the old live database is served. */
export function assertCanonicalDatabase(uri: string, database: string, expected: string, clusterHost: string) {
  if (!expected) return
  const target = mongoReleaseTarget(uri)
  if (target.database !== expected || database !== expected || !clusterHost ||
      target.clusterHost !== clusterHost.toLowerCase()) throw new Error('Canonical database mismatch')
}

