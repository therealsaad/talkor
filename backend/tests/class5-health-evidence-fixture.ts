import {clinicDevicePlatforms,clinicDeviceChecks} from '../src/scripts/class5-health-release-evidence'
const ref='https://github.com/therealsaad/talkor/issues/999999'
export function fixtureEvidence(digest:string){
  return {schemaVersion:1,levelId:'spoken-v2-g05-l02',status:'approved',packageDigest:digest,
    educator:{reviewer:'Synthetic educator fixture',evidenceUrl:ref,sessionsReviewed:16,turnsReviewed:64,teachingQuality:'pass',safety:'pass',pacing:'pass',sessionMinutes:Array(16).fill(11)},
    voice:{azure:'pass',sarvam:'pass',live:true,locales:['en-IN','hi-IN','mr-IN'],evidenceUrl:ref},
    devices:clinicDevicePlatforms.map(platform=>({platform,physical:true,result:'pass',checks:[...clinicDeviceChecks],evidenceUrl:ref}))}
}
