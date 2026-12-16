/** Pure school rollout policy. No release record is created by login or a voice request. */
export type SchoolReleaseEvidence={
 status?:unknown;revision?:unknown;reviewHash?:unknown;expiresAt?:unknown;
 educatorReview?:unknown;consentReview?:unknown;liveVoiceReview?:unknown;safetyReview?:unknown;capacityReview?:unknown
}
export type StudentReleaseConsent={revision?:unknown;status?:unknown;expiresAt?:unknown}
export const releaseEvidenceFields=['educatorReview','consentReview','liveVoiceReview','safetyReview','capacityReview'] as const
const evidenceRef=(v:unknown)=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:-]{7,119}$/.test(v)
export function schoolReleaseApproved(release:SchoolReleaseEvidence|null|undefined,revision:string,hash:string,now:Date){
 return !!release&&release.status==='APPROVED'&&release.revision===revision&&/^[a-f0-9]{64}$/.test(hash)&&release.reviewHash===hash&&
 release.expiresAt instanceof Date&&release.expiresAt.getTime()>now.getTime()&&releaseEvidenceFields.every(field=>evidenceRef(release[field]))
}
export function studentConsentApproved(consent:StudentReleaseConsent|null|undefined,revision:string,now:Date){
 return !!consent&&consent.status==='APPROVED'&&consent.revision===revision&&consent.expiresAt instanceof Date&&consent.expiresAt.getTime()>now.getTime()
}
export function schoolRolloutConfigured(config:NodeJS.ProcessEnv){
 return config.TALKORA_GUIDED_SCHOOL_RELEASE_ENABLED==='YES'&&config.TALKORA_GUIDED_QWEN_ENABLED==='true'&&config.TALKORA_GUIDED_CONVERSATION_ENABLED==='true'&&/^[a-f0-9]{64}$/.test(config.TALKORA_GUIDED_PILOT_REVIEW_HASH||'')
}
