import { mongoReleaseTarget, assertCanonicalDatabase, sameTarget, validSnapshot, validReleaseToken, isReleaseMaintainer } from '../../src/config/release-target'
import { releaseInventory, isDelegatedScope } from '../../src/config/release-scopes'
import { assertStandalonePublicationAllowed } from '../../src/config/standalone-publication'
import { releaseAttestation } from '../../src/services/release-attestation'

const uri = 'mongodb+srv://fixture:fixture@cluster0.example.mongodb.net/talkor?appName=fixture'
const key = 'a'.repeat(48)
const target = { clusterHost: 'cluster0.example.mongodb.net', database: 'talkor', serviceId: 'service', environmentId: 'prod', commit: '1'.repeat(40) }
const env = { NODE_ENV: 'production', RAILWAY_ENVIRONMENT_NAME: 'production', MONGODB_URI: uri,
  TALKORA_CANONICAL_DB: 'talkor', TALKORA_CANONICAL_MONGO_HOST: target.clusterHost, RAILWAY_SERVICE_ID: target.serviceId,
  RAILWAY_ENVIRONMENT_ID: target.environmentId, RAILWAY_GIT_COMMIT_SHA: target.commit, TALKORA_RELEASE_ATTESTATION_KEY: key }

it('uses only an explicit Atlas database; refuses missing/default or confused database names', () => {
  expect(mongoReleaseTarget(uri)).toEqual({clusterHost: target.clusterHost, database:'talkor'})
  expect(() => mongoReleaseTarget(uri.replace('/talkor?', '/?'))).toThrow()
  expect(() => assertCanonicalDatabase(uri, 'test', 'talkor', target.clusterHost)).toThrow()
  expect(() => assertCanonicalDatabase(uri, 'talkor', 'talkor', 'other.mongodb.net')).toThrow()
  expect(() => assertCanonicalDatabase(uri, 'talkor', 'talkor', target.clusterHost)).not.toThrow()
})
it('only attests a ready production deployment with the exact target and authenticated secret', () => {
  expect(releaseAttestation(env, 'talkor', true, key)).toEqual(target)
  expect(releaseAttestation(env, 'test', true, key)).toBeNull()
  expect(releaseAttestation(env, 'talkor', true, 'wrong')).toBeNull()
  expect(releaseAttestation(env, 'talkor', false, key)).toBeNull()
  expect(releaseAttestation({...env, RAILWAY_ENVIRONMENT_NAME:'staging'}, 'talkor', true, key)).toBeNull()
  expect(releaseAttestation({...env, RAILWAY_GIT_COMMIT_SHA:''}, 'talkor', true, key)).toBeNull()
  expect(sameTarget(target, {...target, commit:'2'.repeat(40)})).toBe(false)
})
it('protects KG and refuses unsupported packages and non-maintainer approvals', () => {
  const rows = releaseInventory()
  expect(rows).toHaveLength(110)
  expect(rows.filter(row => row.status === 'KG_PROTECTED')).toHaveLength(10)
  expect(rows.filter(row => row.status === 'ADAPTER_REGISTERED')).toHaveLength(10)
  expect(rows.filter(row => row.status === 'ADAPTER_REQUIRED')).toHaveLength(90)
  expect(isDelegatedScope('class4-parallel-r1')).toBe(true)
  expect(isDelegatedScope('class5-describing-people-r1')).toBe(true)
  expect(isDelegatedScope('class5-health-doctor-r1')).toBe(true)
  expect(isDelegatedScope('class5-shopping-bargaining-r1')).toBe(true)
  for (const bad of ['__proto__', 'constructor', 'kg', 'all', 'g05-l01']) expect(isDelegatedScope(bad)).toBe(false)
  expect(isReleaseMaintainer('maintain')).toBe(true)
  expect(isReleaseMaintainer('admin')).toBe(true)
  expect(isReleaseMaintainer('write')).toBe(false)
  expect(isReleaseMaintainer('write','TrustedDev','other, trusteddev')).toBe(true)
  expect(isReleaseMaintainer('write','attacker','trusteddev')).toBe(false)
  expect(isReleaseMaintainer('read','trusteddev','trusteddev')).toBe(false)
  expect(validSnapshot('a'.repeat(64))).toBe(true)
  expect(validSnapshot('YES')).toBe(false)
  expect(validReleaseToken('short', 'short')).toBe(false)
})

it('blocks legacy standalone publication only when delegation is required',()=>{
  const delegated={TALKORA_DELEGATED_RELEASE_REQUIRED:'true'}
  expect(()=>assertStandalonePublicationAllowed(true,delegated)).toThrow('protected delegated')
  expect(()=>assertStandalonePublicationAllowed(false,delegated)).not.toThrow()
  expect(()=>assertStandalonePublicationAllowed(true,{})).not.toThrow()
})

