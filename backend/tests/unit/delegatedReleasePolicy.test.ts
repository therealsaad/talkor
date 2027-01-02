import { configuredReleaseDatabase,mongoReleaseTarget, assertCanonicalDatabase, sameTarget, validSnapshot, validReleaseToken, isReleaseMaintainer } from '../../src/config/release-target'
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



it('requires matching explicit legacy-live authorization, never changes the canonical default',()=>{
 const legacy={...env,TALKORA_CANONICAL_DB:'',TALKORA_RELEASE_DATABASE:'test',
   TALKORA_RELEASE_ALLOW_LEGACY_LIVE_DB:'true',TALKORA_RELEASE_CLUSTER_HOST:target.clusterHost,
   MONGODB_URI:uri.replace('/talkor?','/?')}
 expect(configuredReleaseDatabase({})).toBe('talkor')
 expect(()=>configuredReleaseDatabase({TALKORA_RELEASE_DATABASE:'test'})).toThrow()
 expect(()=>configuredReleaseDatabase({TALKORA_RELEASE_DATABASE:'talkora',TALKORA_RELEASE_ALLOW_LEGACY_LIVE_DB:'true'})).toThrow()
 expect(releaseAttestation(legacy,'test',true,key)).toEqual({...target,database:'test'})
 expect(releaseAttestation({...legacy,TALKORA_RELEASE_ALLOW_LEGACY_LIVE_DB:''},'test',true,key)).toBeNull()
 expect(releaseAttestation(legacy,'talkora',true,key)).toBeNull()
 expect(releaseAttestation({...legacy,TALKORA_RELEASE_CLUSTER_HOST:'wrong.mongodb.net'},'test',true,key)).toBeNull()
 expect(()=>mongoReleaseTarget(legacy.MONGODB_URI)).toThrow()
})

it('separates authorized student publication from certification and rejects arbitrary flags',()=>{
 const policy=require('../../src/config/student-classroom-publication') as typeof import('../../src/config/student-classroom-publication')
 const base={experienceId:policy.HEALTH_CLASSROOM_ID,spokenV2Release:policy.HEALTH_CLASSROOM_RELEASE,studentPlayable:true,
  clinicPackageDigest:'a'.repeat(64),clinicEvidenceDigest:'b'.repeat(64)}
 expect(policy.isHealthDoctorStudentPublication(base)).toBe(false)
 const pending={...base,studentPublicationAuthority:policy.STUDENT_PUBLICATION_AUTHORITY,healthDoctorCertification:'pending-v2'}
 expect(policy.isHealthDoctorStudentPublication(pending)).toBe(true)
 expect(policy.isHealthDoctorStudentPublication({...pending,studentPlayable:false})).toBe(false)
 expect(policy.isHealthDoctorStudentPublication({...pending,clinicPackageDigest:''})).toBe(false)
 expect(policy.isHealthDoctorStudentPublication({...pending,experienceId:'spoken-v2-g05-l03'})).toBe(false)
 expect(policy.isHealthDoctorStudentPublication({...base,healthDoctorCertification:'approved-v2'})).toBe(true)
})
