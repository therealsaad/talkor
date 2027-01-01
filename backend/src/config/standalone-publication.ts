/** Standalone release tools remain usable before migration and for read-only inspections.
 * When the canonical deployment enables delegation, no older CLI may bypass its approval. */
export function assertStandalonePublicationAllowed(write:boolean, env:NodeJS.ProcessEnv=process.env) {
  if(write && env.TALKORA_DELEGATED_RELEASE_REQUIRED==='true')
    throw Error('Use the protected delegated publishing workflow')
}
