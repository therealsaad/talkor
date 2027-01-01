import { clinicEvidenceBlockers,clinicPackageDigest,clinicRuntimeCertification,clinicReviewedEvidence } from '../../src/scripts/class5-health-release-evidence'
import {fixtureEvidence} from '../class5-health-evidence-fixture'
it('binds the real classroom revision and fails closed with pending evidence',()=>{
  const digest=clinicPackageDigest()
  expect(digest).toMatch(/^[a-f0-9]{64}$/)
  const blockers=clinicEvidenceBlockers({status:'pending'},digest)
  expect(clinicRuntimeCertification({status:'pending'})).toBeNull()
  // A future approved manifest must bind the current source and asset bytes.
  const reviewed=clinicReviewedEvidence() as {status?:string}
  if(reviewed.status==='approved')expect(clinicEvidenceBlockers(reviewed,digest)).toEqual([])
  else expect(clinicRuntimeCertification(reviewed)).toBeNull()
  expect(blockers).toContain('Live Azure and Sarvam audio evidence is missing')
  expect(blockers).toContain('Physical Android, iOS and desktop acceptance evidence is missing')
})
it('requires all real-device, multilingual, reviewed pacing and source bindings',()=>{
  const digest='a'.repeat(64)
  const valid=fixtureEvidence(digest)
  expect(clinicEvidenceBlockers(valid,digest)).toEqual([])
  expect(clinicEvidenceBlockers(valid,'b'.repeat(64))).toContain('Exact reviewed classroom revision is not approved')
  expect(clinicEvidenceBlockers({...valid,devices:valid.devices.slice(0,2)},digest)).toContain('Physical Android, iOS and desktop acceptance evidence is missing')
  expect(clinicEvidenceBlockers({...valid,voice:{...valid.voice,live:false}},digest)).toContain('Live Azure and Sarvam audio evidence is missing')
  expect(clinicEvidenceBlockers({...valid,educator:{...valid.educator,sessionMinutes:Array(16).fill(3)}},digest)).toContain('Independent educator and 16-session pacing review is missing')
})
