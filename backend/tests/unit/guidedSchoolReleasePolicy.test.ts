import {schoolReleaseApproved,studentConsentApproved,schoolRolloutConfigured,releaseEvidenceFields} from '../../src/services/guided-school-release-policy'
const now=new Date('2026-12-15T00:00:00Z')
const future=new Date('2026-12-16T00:00:00Z')
const revision='v4-guided-draft',hash='a'.repeat(64)
const release={status:'APPROVED',revision,reviewHash:hash,expiresAt:future,educatorReview:'review-edu-001',consentReview:'review-consent-001',liveVoiceReview:'review-voice-001',safetyReview:'review-safety-001',capacityReview:'review-capacity-001'}
describe('school release policy',()=>{
 it('fails closed until every approval reference exists for the exact reviewed revision and audio',()=>{
  expect(schoolReleaseApproved(null,revision,hash,now)).toBe(false)
  expect(schoolReleaseApproved(release,revision,hash,now)).toBe(true)
  for(const field of releaseEvidenceFields)expect(schoolReleaseApproved({...release,[field]:undefined},revision,hash,now)).toBe(false)
  for(const change of [{status:'DRAFT'},{status:'REVOKED'},{revision:'other'},{reviewHash:'b'.repeat(64)},{expiresAt:now},{expiresAt:'2027-01-01'}])
   expect(schoolReleaseApproved({...release,...change},revision,hash,now)).toBe(false)
  expect(schoolReleaseApproved(release,revision,'',now)).toBe(false)
 })
 it('requires student-specific consent, expiry and matching revision',()=>{
  const consent={status:'APPROVED',revision,expiresAt:future}
  expect(studentConsentApproved(consent,revision,now)).toBe(true)
  for(const change of [{status:'PENDING'},{status:'REVOKED'},{revision:'other'},{expiresAt:now}])
   expect(studentConsentApproved({...consent,...change},revision,now)).toBe(false)
  expect(studentConsentApproved(null,revision,now)).toBe(false)
 })
 it('requires a separate explicit school rollout flag and both Qwen flags',()=>{
  const config={TALKORA_GUIDED_SCHOOL_RELEASE_ENABLED:'YES',TALKORA_GUIDED_QWEN_ENABLED:'true',TALKORA_GUIDED_CONVERSATION_ENABLED:'true',TALKORA_GUIDED_PILOT_REVIEW_HASH:hash}
  expect(schoolRolloutConfigured(config)).toBe(true)
  expect(schoolRolloutConfigured({})).toBe(false)
  for(const key of Object.keys(config))expect(schoolRolloutConfigured({...config,[key]:undefined})).toBe(false)
 })
})
