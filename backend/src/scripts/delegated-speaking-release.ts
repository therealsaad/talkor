/** Production-only delegation. No local fallback, no student or KG writes. */
import mongoose from 'mongoose'
import { configuredReleaseDatabase, mongoReleaseTarget, sameTarget, validCommit, validSnapshot, isReleaseMaintainer,
  type ReleaseTarget } from '../config/release-target'
import { DELEGATED_SCOPES, isDelegatedScope, releaseInventory } from '../config/release-scopes'
import { ownerRelease, directionsScope } from './owner-speaking-release'
import { class5ShoppingRelease, class5ShoppingScope } from './class5-shopping-delegated-release'
import { class5HealthRelease, class5HealthScope } from './class5-health-delegated-release'
import { class5Release, class5Scope } from './class5-delegated-release'
import type { ReleaseAuditHook } from './inspect-class2-release'
import { inspectionAddress, inspectReleaseAddresses } from '../services/universal-release-readiness'

class ReleasePolicyError extends Error {}
const required = (key: string) => {
  const value = process.env[key]
  if (!value) throw new ReleasePolicyError('Missing delegated release configuration: ' + key)
  return value
}
const repo = 'therealsaad/talkor'
async function verifyMaintainers() {
  if (process.env.GITHUB_ACTIONS !== 'true' || process.env.GITHUB_REPOSITORY !== repo ||
      process.env.GITHUB_REF !== 'refs/heads/main' || process.env.GITHUB_EVENT_NAME !== 'workflow_dispatch')
    throw new ReleasePolicyError('Only the trusted main-branch release workflow is permitted')
  for (const actor of new Set([required('GITHUB_ACTOR'), required('GITHUB_TRIGGERING_ACTOR')])) {
    if (!/^[A-Za-z0-9-]{1,39}$/.test(actor)) throw new ReleasePolicyError('Invalid maintainer identity')
    const response = await fetch('https://api.github.com/repos/' + repo + '/collaborators/' + actor + '/permission', {
      headers: { Authorization: 'Bearer ' + required('GITHUB_TOKEN'), Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(10000),
    })
    if (!response.ok) throw new ReleasePolicyError('Cannot verify maintainer permission')
    const body = await response.json() as { role_name?: string; permission?: string }
    if (!isReleaseMaintainer(body.role_name ?? body.permission ?? '', actor, process.env.TALKORA_RELEASE_MAINTAINERS ?? '')) throw new ReleasePolicyError('Maintainer role required')
  }
}
function expectedTarget(): ReleaseTarget {
  const target = { clusterHost: required('TALKORA_RELEASE_CLUSTER_HOST').toLowerCase(),
    database: configuredReleaseDatabase(process.env), serviceId: required('TALKORA_RELEASE_SERVICE_ID'),
    environmentId: required('TALKORA_RELEASE_ENVIRONMENT_ID'), commit: required('GITHUB_SHA') }
  if (!validCommit(target.commit)) throw new ReleasePolicyError('Invalid deployment commit')
  return target
}
async function attest(expected: ReleaseTarget) {
  const origin = new URL(required('TALKORA_RELEASE_API_ORIGIN'))
  if (origin.protocol !== 'https:' || origin.username || origin.password || origin.pathname !== '/' ||
      origin.search || origin.hash) throw new ReleasePolicyError('Invalid production backend origin')
  const response = await fetch(new URL('/health/release-target', origin), {
    headers: { 'X-Talkora-Release-Key': required('TALKORA_RELEASE_ATTESTATION_KEY') },
    redirect: 'error', signal: AbortSignal.timeout(10000),
  })
  if (!response.ok || !sameTarget(await response.json() as ReleaseTarget, expected))
    throw new ReleasePolicyError('Running backend does not attest the exact production database and reviewed commit')
}
// Public repository workflow logs must not expose internal MongoDB IDs or infrastructure metadata.
type PublisherReport = Awaited<ReturnType<typeof ownerRelease>> | Awaited<ReturnType<typeof class5Release>> | Awaited<ReturnType<typeof class5HealthRelease>> | Awaited<ReturnType<typeof class5ShoppingRelease>>
function runAdapter(scope: import('../config/release-scopes').DelegatedScope,apply:boolean,approvals:NodeJS.ProcessEnv,audit?:ReleaseAuditHook) {
  if(scope===class5ShoppingScope) return class5ShoppingRelease(apply,approvals,audit)
  if(scope===class5HealthScope) return class5HealthRelease(apply,approvals,audit)
  if(scope===class5Scope) return class5Release(apply,approvals,audit)
  return ownerRelease(DELEGATED_SCOPES[scope].grade,apply,approvals,audit,scope===directionsScope)
}
function publicReport(report: PublisherReport) {
  const base = {snapshot:report.snapshot,blockers:report.blockers,pending:report.pending,...('qualityWarnings' in report?{qualityWarnings:report.qualityWarnings}:{})}
  if ('plan' in report) return {...base,plan:report.plan.map(row=>({
    number:row.number,title:row.title,action:row.action,experienceId:row.settings.experienceId,
    release:row.settings.spokenV2Release,delivery:row.settings.delivery,...('studentPublicationAuthority' in row.settings?{publicationAuthority:row.settings.studentPublicationAuthority,reviewStatus:row.settings.reviewStatus}:{}),contentHash:row.contentHash,mediaHash:row.mediaHash,
  }))}
  return {...base,classStatus:report.classStatus,rows:report.rows.map(row=>({
    number:row.number,release:row.release,action:row.action,status:row.status,availability:row.availability,
    prerequisite:row.prerequisite,lessons:row.lessons,activities:row.activities,
  }))}
}
async function main() {
  const [mode, scope, ...rest] = process.argv.slice(2)
  if (mode === 'inventory' && !scope && !rest.length) {
    console.log(JSON.stringify(releaseInventory(), null, 2)); return
  }
  const addressInspection = mode === 'inspect-address' || mode === 'inspect-all'
  if (mode === 'inspect-address') {
    if (!scope || rest.length) throw new ReleasePolicyError('Provide exactly one non-KG curriculum address')
    try { inspectionAddress(scope) } catch { throw new ReleasePolicyError('Invalid non-KG curriculum address') }
  } else if (mode === 'inspect-all' || mode === 'bootstrap-audit') {
    if (scope || rest.length) throw new ReleasePolicyError(mode+' takes no scope')
  } else if (!['inspect','apply'].includes(mode) || !scope || !isDelegatedScope(scope) || rest.length)
    throw new ReleasePolicyError('Use inventory, inspect-address <address>, inspect-all, bootstrap-audit, inspect <registered scope>, or apply <registered scope>')
  await verifyMaintainers()
  const apply = mode === 'apply'
  const bootstrapAudit=mode==='bootstrap-audit'
  const target = expectedTarget()
  const uri = required('MONGODB_URI')
  const actual = mongoReleaseTarget(uri)
  if (target.database !== actual.database || target.clusterHost !== actual.clusterHost)
    throw new ReleasePolicyError('Release credentials point at the wrong database')
  const reviewedSnapshot = process.env.TALKORA_REVIEWED_SNAPSHOT ?? ''
  const evidence = process.env.TALKORA_RELEASE_EVIDENCE ?? ''
  if ((apply||bootstrapAudit) && (process.env.TALKORA_RELEASE_WRITE_ENABLED !== 'true' || (apply&&!validSnapshot(reviewedSnapshot)) ||
      !/^https:\/\/github\.com\/therealsaad\/talkor\/(?:issues|pull)\/[1-9][0-9]*$/.test(evidence)))
    throw new ReleasePolicyError('Protected write authorization, exact reviewed snapshot, and review evidence are required')
  await attest(target)
  await mongoose.connect(uri, {autoCreate:false,autoIndex:false,serverSelectionTimeoutMS:10000})
  try {
    if (mongoose.connection.name !== target.database) throw new ReleasePolicyError('Effective database mismatch')
    if(bootstrapAudit){
      // Only a protected, attested production invocation may install the single
      // audit namespace. Refuse an empty or wrong-schema DB, even if configured.
      const db=mongoose.connection.db!
      for(const name of ['curriculumclasses','levels','lessons']){
        if(!(await db.listCollections({name},{nameOnly:true}).hasNext()))
          throw new ReleasePolicyError('Existing curriculum database required for audit installation')
      }
      const name='curriculumreleaseaudits'
      if(!(await db.listCollections({name},{nameOnly:true}).hasNext())){
        try{await db.createCollection(name)}catch(error){
          if((error as {code?:number}).code!==48)throw error
        }
      }
      if(!(await db.listCollections({name},{nameOnly:true}).hasNext()))
        throw new ReleasePolicyError('Audit collection installation failed')
      console.log(JSON.stringify({mode:'bootstrap-audit',installed:true,target:{database:target.database,commit:target.commit,verified:true},studentWrites:false}))
      return
    }
    if (addressInspection) {
      const rows = await inspectReleaseAddresses(mode === 'inspect-address' ? scope : undefined)
      console.log(JSON.stringify({mode, target:{database:target.database,commit:target.commit,verified:true},
        total:rows.length,writeAdapterCount:rows.filter(row=>row.scope).length,
        readOnly:true,studentReleaseCertified:false,rows},null,2))
      return
    }
    // Keep the apply path strictly narrowed to explicitly registered adapters.
    if (!scope || !isDelegatedScope(scope)) throw new ReleasePolicyError('Unregistered release scope')
    const grade = DELEGATED_SCOPES[scope].grade
    const preview = await runAdapter(scope,false,{})
    console.log(JSON.stringify({mode:'inspect',target:{database:target.database,commit:target.commit,verified:true},scope,report:publicReport(preview)},null,2))
    if (preview.blockers.length) throw new ReleasePolicyError('Publication has technical blockers')
    if (!apply) return
    if (preview.snapshot !== reviewedSnapshot) throw new ReleasePolicyError('Reviewed snapshot is stale; inspect and review again')
    const auditCollection = mongoose.connection.db!.collection<{_id:string; scope:string; target:ReleaseTarget;
      snapshot:string; actor:string; runId:string; evidence:string; createdAt:Date}>('curriculumreleaseaudits')
    // Pre-created explicitly by the release administrator; never create arbitrary collections.
    if (!(await mongoose.connection.db!.listCollections({name:'curriculumreleaseaudits'},{nameOnly:true}).hasNext()))
      throw new ReleasePolicyError('Release audit collection is not installed')
    await attest(target)
    // Existing transaction re-inspects the exact snapshot; the audit and curriculum writes commit together.
    const result = await runAdapter(scope,true,{['TALKORA_CLASS'+grade+'_OWNER_APPROVAL']:scope+':'+reviewedSnapshot},
      async (session, snapshot) => {
        if (snapshot !== reviewedSnapshot) throw new ReleasePolicyError('Approval snapshot changed')
        await auditCollection.insertOne({_id:target.commit+':'+scope+':'+snapshot,scope,target,snapshot,
          actor:required('GITHUB_ACTOR'),runId:required('GITHUB_RUN_ID'),evidence,createdAt:new Date()},{session})
      })
    console.log(JSON.stringify({mode:'applied',target:{database:target.database,commit:target.commit,verified:true},scope,report:publicReport(result)},null,2))
    if (result.blockers.length || result.pending.length ||
        ('plan' in result && result.plan.some(row => row.action !== 'retain')) ||
        ('rows' in result && result.rows.some(row => row.action !== 'retain')))
      throw new ReleasePolicyError('Postflight failed; suspend further releases and investigate without deleting progress')
  } finally { await mongoose.disconnect() }
}
if (require.main === module) main().catch((error: unknown) => {
  // Never print connection strings, tokens, raw driver errors or student data.
  console.error(error instanceof ReleasePolicyError ? error.message :
    'Delegated release failed. Check package integrity, database access and transaction/postflight output.')
  process.exitCode=1
})


