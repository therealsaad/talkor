/** Evidence is reviewed in Git, not inferred from CI or a DB flag. */
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import evidence from '../curriculum/spoken-v2/health-doctor-release-evidence.json'

const root=resolve(__dirname,'../../..')
const paths=[
  'backend/src/curriculum/spoken-v2/health-and-doctor.json',
  'backend/src/curriculum/spoken-v2/health-and-doctor-practice-steps.json',
  'backend/src/curriculum/spoken-v2/health-and-doctor.ts',
  'backend/src/curriculum/spoken-v2/health-and-doctor-practice-steps.ts',
  'backend/src/routes/spoken-v2-health-doctor.routes.ts',
  'backend/src/services/health-doctor-practice.ts',
  'client/lib/kg-microphone.ts','client/lib/voice-activity.ts',
  'client/features/lessons/JulieGardenActor.tsx',
  'client/features/lessons/julie-garden-actor.module.css',
  'client/features/lessons/use-classroom-display.ts',
  'client/components/student/lesson/julie-face-rig.tsx','client/lib/julie-face-rig.ts',
  'client/lib/voice-turn-safety.ts','client/services/progressive-support-audio.ts',
  ...['riya','kabir','aditya','aarav','meera','anaya'].map(name=>'client/public/lessons/class-05/level-01/char-'+name+'.webp'),
  ...['HealthDoctorClassroom.tsx','HealthSceneStage.tsx','SmartMicDock.tsx','clinic-barge-in.ts','health-doctor.module.css','assets.json','LevelExperience.tsx']
    .map(path=>'client/features/lessons/grades/class-05/level-02/'+path),
]
const assetDirs=['client/public/lessons/class-05/level-02','client/public/miss-julie','client/public/miss-julie-animations/transparent']
export function clinicPackageDigest(){
  const files=[...paths,...assetDirs.flatMap(dir=>readdirSync(resolve(root,dir)).filter(p=>/\.(?:webp|gif|webm|png)$/i.test(p)).map(p=>dir+'/'+p))].sort()
  const digest=createHash('sha256')
  for(const file of files){
    const bytes=readFileSync(resolve(root,file))
    digest.update(JSON.stringify([file,bytes.length,createHash('sha256').update(bytes).digest('hex')]))
  }
  return digest.digest('hex')
}
export function clinicReviewedEvidence():unknown{return evidence}
export const clinicDevicePlatforms=['android-chrome','ios-safari','desktop-chromium'] as const
export const clinicDeviceChecks=['microphone','interruption','permission-denied','background-recovery','playback-ack','layout','teacher-student-parity'] as const
const reviewRef=(value:unknown)=>typeof value==='string'&&/^https:\/\/github\.com\/therealsaad\/talkor\/(?:issues|pull|actions\/runs)\/[1-9]\d*$/.test(value)
const object=(value:unknown):Record<string,unknown>=>value!==null&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{}
const sameSet=(value:unknown,expected:readonly string[])=>Array.isArray(value)&&value.length===expected.length&&expected.every(x=>value.includes(x))
export function clinicEvidenceBlockers(raw:unknown,digest:string):string[]{
  const e=object(raw),educator=object(e.educator),voice=object(e.voice)
  const blockers:string[]=[]
  if(e.schemaVersion!==1||e.levelId!=='spoken-v2-g05-l02'||e.status!=='approved'||e.packageDigest!==digest||!/^[a-f0-9]{64}$/.test(digest))blockers.push('Exact reviewed classroom revision is not approved')
  const pacing=educator.sessionMinutes
  if(typeof educator.reviewer!=='string'||!educator.reviewer.trim()||!reviewRef(educator.evidenceUrl)||educator.sessionsReviewed!==16||educator.turnsReviewed!==64||educator.teachingQuality!=='pass'||educator.safety!=='pass'||educator.pacing!=='pass'||
    !Array.isArray(pacing)||pacing.length!==16||pacing.some(m=>typeof m!=='number'||!Number.isFinite(m)||m<10||m>12))blockers.push('Independent educator and 16-session pacing review is missing')
  if(voice.azure!=='pass'||voice.sarvam!=='pass'||voice.live!==true||!sameSet(voice.locales,['en-IN','hi-IN','mr-IN'])||!reviewRef(voice.evidenceUrl))blockers.push('Live Azure and Sarvam audio evidence is missing')
  const devices=Array.isArray(e.devices)?e.devices.map(object):[]
  if(devices.length!==clinicDevicePlatforms.length||!clinicDevicePlatforms.every(platform=>devices.some(d=>d.platform===platform&&d.physical===true&&d.result==='pass'&&sameSet(d.checks,clinicDeviceChecks)&&reviewRef(d.evidenceUrl))))blockers.push('Physical Android, iOS and desktop acceptance evidence is missing')
  return blockers
}

/** Runtime gate matches the reviewed manifest and atomic DB publication. It
 * never reads source files in the deployed container. Unreviewed evidence
 * cannot be overridden by a database flag. */
export function clinicRuntimeCertification(raw:unknown=clinicReviewedEvidence()){
  const value=object(raw)
  const digest=typeof value.packageDigest==='string'?value.packageDigest:''
  if(clinicEvidenceBlockers(raw,digest).length)return null
  return {packageDigest:digest,evidenceDigest:createHash('sha256').update(JSON.stringify(raw)).digest('hex')}
}
