import * as evidence from '../../src/scripts/class5-health-release-evidence'
import { releaseInventory } from '../../src/config/release-scopes'
import { evaluateAddressReadiness, inspectionAddress, type AddressFacts } from '../../src/services/universal-release-readiness'

const flags: AddressFacts = {classes:1,levels:1,classroomStatus:'active',levelStatus:'active',
  availability:'PUBLISHED',lessons:1,activeLessons:1,placeholders:0,duplicateLessonOrders:false,activities:5,activeActivities:5}
it('can inspect every non-KG address but never certifies or grants apply from inspection',()=>{
  const all=releaseInventory().filter(row=>row.grade>0).map(row=>evaluateAddressReadiness(row.id,flags))
  expect(all).toHaveLength(100)
  expect(all.filter(row=>row.scope)).toHaveLength(10)
  expect(all.filter(row=>!row.scope)).toHaveLength(90)
  expect(all.every(row=>!row.studentReleaseCertified && !row.canApplyFromAddressInspection)).toBe(true)
  expect(all.every(row=>row.databasePublishedFlag)).toBe(true)
  expect(all.filter(row=>!row.scope).every(row=>row.blockers.includes('TRANSACTIONAL_RELEASE_ADAPTER_REQUIRED') ||
    row.blockers.includes('SPECIALIZED_RELEASE_ADAPTER_REQUIRED'))).toBe(true)
})
it('rejects KG and malformed address inputs before querying',()=>{
 for(const value of ['g00-l01','g00-l10','g11-l01','g01-l00','g01-l11','g1-l1','all','__proto__'])
   expect(()=>inspectionAddress(value)).toThrow()
})
it('surfaces missing and conflicting records even when an adapter is registered',()=>{
 const absent=evaluateAddressReadiness('g02-l01',{...flags,classes:0,levels:0,lessons:0})
 expect(absent.blockers).toContain('MISSING_CLASS')
 expect(absent.databasePublishedFlag).toBe(false)
 expect(absent.nextAction).toBe('INSPECT_EXACT_REGISTERED_SCOPE')
 const conflict=evaluateAddressReadiness('g07-l01',{...flags,levels:2,duplicateLessonOrders:true,placeholders:1,incompleteScan:true})
 expect(conflict.blockers).toEqual(expect.arrayContaining(['DUPLICATE_LEVEL','LESSON_ORDER_REQUIRES_REVIEW','PLACEHOLDER_CONTENT_PRESENT','INSPECTION_LIMIT_EXCEEDED']))
 expect(conflict.databasePublishedFlag).toBe(false)
})
it('does not claim a specialized classroom or a rehearsal is a publishable generic lesson',()=>{
 expect(evaluateAddressReadiness('g05-l02',flags)).toMatchObject({scope:'class5-health-doctor-r1',studentReleaseCertified:false,canApplyFromAddressInspection:false})
 expect(evaluateAddressReadiness('g01-l02',flags).blockers).toContain('SPECIALIZED_RELEASE_ADAPTER_REQUIRED')
 expect(evaluateAddressReadiness('g10-l10',flags).blockers).toContain('STAFF_REHEARSAL_IS_NOT_STUDENT_CURRICULUM')
})


it('keeps missing quality review visible instead of blocking an authorized Level 2 publication',()=>{
 const spy=jest.spyOn(evidence,'clinicRuntimeCertification').mockReturnValue(null)
 try{
  const row=evaluateAddressReadiness('g05-l02',flags)
  expect(row.blockers).not.toContain('CLASSROOM_RELEASE_EVIDENCE_PENDING')
  expect(row.qualityWarnings).toContain('CLASSROOM_RELEASE_EVIDENCE_PENDING')
 }finally{spy.mockRestore()}
})
