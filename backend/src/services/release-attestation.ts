import { mongoReleaseTarget, validCommit, validReleaseToken, CANONICAL_RELEASE_DATABASE, configuredReleaseDatabase, type ReleaseTarget } from '../config/release-target'

export function releaseAttestation(
  env: NodeJS.ProcessEnv, connectedDatabase: string, ready: boolean, token: string,
): ReleaseTarget | null {
  if (!ready || env.NODE_ENV !== 'production' || env.RAILWAY_ENVIRONMENT_NAME !== 'production' ||
      !validReleaseToken(env.TALKORA_RELEASE_ATTESTATION_KEY ?? '', token)) return null
  try {
    const database=configuredReleaseDatabase(env)
    const transitional=database!==CANONICAL_RELEASE_DATABASE
    // The live backend may use its historical implicit default DB. Only
    // attestation (never publisher credentials) can resolve that case, and
    // only with the explicit transitional configuration and live DB match.
    const uri=new URL(env.MONGODB_URI??'')
    if(transitional&&(uri.pathname===''||uri.pathname==='/')&&connectedDatabase===database)uri.pathname='/'+database
    const target=mongoReleaseTarget(uri.toString())
    const configuredHost=transitional?env.TALKORA_RELEASE_CLUSTER_HOST:env.TALKORA_CANONICAL_MONGO_HOST
    const serviceId = env.RAILWAY_SERVICE_ID ?? ''
    const environmentId = env.RAILWAY_ENVIRONMENT_ID ?? ''
    const commit = env.RAILWAY_GIT_COMMIT_SHA ?? ''
    if (!serviceId || !environmentId || !validCommit(commit) || target.database !== connectedDatabase ||
        target.database !== database || (!transitional&&env.TALKORA_CANONICAL_DB!==target.database) ||
        (transitional&&env.TALKORA_CANONICAL_DB&&env.TALKORA_CANONICAL_DB!==database) ||
        configuredHost?.toLowerCase() !== target.clusterHost) return null
    return { ...target, serviceId, environmentId, commit }
  } catch { return null }
}

