import { shoppingEvidenceBlockers,shoppingInteractionCount,shoppingPackageDigest,shoppingReviewedEvidence,shoppingRuntimeCertification } from '../../src/scripts/class5-shopping-release-evidence'
import { SHOPPING_BARGAINING_DATA } from '../../src/curriculum/spoken-v2/shopping-and-bargaining'

const ref='https://github.com/therealsaad/talkor/issues/318'
const digest='a'.repeat(64)
const fixture={
  schemaVersion:1,levelId:'spoken-v2-g05-l03',status:'approved',packageDigest:digest,
  educator:{reviewer:'Fixture educator',evidenceUrl:ref,sessionsReviewed:16,turnsReviewed:shoppingInteractionCount,teachingQuality:'pass',safety:'pass',pacing:'pass',sessionMinutes:Array(16).fill(11)},
  voice:{live:true,azure:'pass',sarvam:'pass',locales:['en-IN','hi-IN','mr-IN'],evidenceUrl:ref},
  semantic:{provider:'qwen',live:true,authority:'pass',contextualTeaching:'pass',safety:'pass',evidenceUrl:ref},
  media:{provenance:'pass',completeClassroom:'pass',evidenceUrl:ref},
  devices:['android-chrome','ios-safari','desktop-chromium'].map(platform=>({
    platform,physical:true,result:'pass',checks:['microphone','interruption','permission-denied','background-recovery','playback-ack','layout','teacher-student-parity','signed-progression'],evidenceUrl:ref,
  })),
}
it('committed evidence is pending and cannot certify the advisory-only runtime',()=>{
  expect(shoppingRuntimeCertification()).toBeNull()
  expect(shoppingEvidenceBlockers(shoppingReviewedEvidence(),shoppingPackageDigest())).toEqual(expect.arrayContaining([
    'Exact shopping classroom revision is not approved',
    'Authoritative live Qwen teaching is not certified',
    'Physical classroom device acceptance evidence is missing',
  ]))
  expect(shoppingPackageDigest()).toMatch(/^[a-f0-9]{64}$/)
  expect(shoppingInteractionCount).toBe(SHOPPING_BARGAINING_DATA.sessions.reduce((sum,s)=>sum+s.interactions.length,0))
})
it('even synthetically complete evidence cannot activate an advisory-only Qwen runtime',()=>{
  expect(shoppingEvidenceBlockers(fixture,digest)).toEqual(['Authoritative live Qwen teaching is not certified'])
  expect(shoppingRuntimeCertification(fixture)).toBeNull()
})
it('requires exact package, all sessions, all physical platforms, real provider and media evidence',()=>{
  expect(shoppingEvidenceBlockers({...fixture,educator:{...fixture.educator,turnsReviewed:1},media:null,devices:fixture.devices.slice(1),voice:{...fixture.voice,live:false}},'b'.repeat(64))).toEqual(expect.arrayContaining([
    'Exact shopping classroom revision is not approved',
    'Independent educator and complete session pacing review is missing',
    'Live Sarvam/Azure language acceptance evidence is missing',
    'Reviewed scene and character media is incomplete',
    'Physical classroom device acceptance evidence is missing'
  ]))
})
