import { mongoReleaseTarget, validCommit, validReleaseToken, CANONICAL_RELEASE_DATABASE, type ReleaseTarget } from '../config/release-target'

export function releaseAttestation(
  env: NodeJS.ProcessEnv, connectedDatabase: string, ready: boolean, token: string,
): ReleaseTarget | null {
  if (!ready || env.NODE_ENV !== 'production' || env.RAILWAY_ENVIRONMENT_NAME !== 'production' ||
      !validReleaseToken(env.TALKORA_RELEASE_ATTESTATION_KEY ?? '', token)) return null
  try {
    const target = mongoReleaseTarget(env.MONGODB_URI ?? '')
    const serviceId = env.RAILWAY_SERVICE_ID ?? ''
    const environmentId = env.RAILWAY_ENVIRONMENT_ID ?? ''
    const commit = env.RAILWAY_GIT_COMMIT_SHA ?? ''
    if (!serviceId || !environmentId || !validCommit(commit) || target.database !== connectedDatabase ||
        target.database !== CANONICAL_RELEASE_DATABASE || env.TALKORA_CANONICAL_DB !== target.database ||
        env.TALKORA_CANONICAL_MONGO_HOST?.toLowerCase() !== target.clusterHost) return null
    return { ...target, serviceId, environmentId, commit }
  } catch { return null }
}
