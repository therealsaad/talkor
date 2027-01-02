/** Admission and quality certification are distinct. Only the delegated publisher
 * writes this authority marker. An already published classroom never disappears
 * because a subsequent device or educator review is still pending. */
export const STUDENT_PUBLICATION_AUTHORITY='delegated-maintainer-v1'
const digest=/^[a-f0-9]{64}$/
export const HEALTH_CLASSROOM_TITLE='Health and the Doctor'
export const HEALTH_CLASSROOM_ID='spoken-v2-g05-l02'
export const HEALTH_CLASSROOM_RELEASE=HEALTH_CLASSROOM_ID+'-r1'
export function isHealthDoctorStudentPublication(settings:Record<string,unknown>|undefined):boolean {
  return !!settings&&settings.studentPlayable===true&&settings.experienceId===HEALTH_CLASSROOM_ID&&
    settings.spokenV2Release===HEALTH_CLASSROOM_RELEASE&&
    typeof settings.clinicPackageDigest==='string'&&digest.test(settings.clinicPackageDigest)&&
    typeof settings.clinicEvidenceDigest==='string'&&digest.test(settings.clinicEvidenceDigest)&&
    (settings.studentPublicationAuthority===STUDENT_PUBLICATION_AUTHORITY||settings.healthDoctorCertification==='approved-v2')
}
/** Shared DB predicate for the journey, direct classroom and next-lesson route.
 * A prior genuinely published approved-v2 revision keeps its existing IDs. */
export function healthDoctorStudentPublicationFilter(){
  return {
    'settings.studentPlayable':true,'settings.experienceId':HEALTH_CLASSROOM_ID,
    'settings.spokenV2Release':HEALTH_CLASSROOM_RELEASE,
    'settings.clinicPackageDigest':{$regex:digest},'settings.clinicEvidenceDigest':{$regex:digest},
    $or:[{'settings.studentPublicationAuthority':STUDENT_PUBLICATION_AUTHORITY},{'settings.healthDoctorCertification':'approved-v2'}],
  }
}
