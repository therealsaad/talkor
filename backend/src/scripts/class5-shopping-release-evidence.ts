/** Evidence must be committed and independently reviewed. No runtime environment switch. */
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import evidence from '../curriculum/spoken-v2/shopping-release-evidence.json'
import data from '../curriculum/spoken-v2/shopping-and-bargaining.json'

const root = resolve(__dirname, '../../..')
const files = [
  'backend/src/curriculum/spoken-v2/shopping-and-bargaining.json',
  'backend/src/curriculum/spoken-v2/shopping-and-bargaining.ts',
  'backend/src/routes/spoken-v2-shopping-bargaining.routes.ts',
  'backend/src/services/shopping-bargaining-practice.ts',
  'backend/src/services/teacher-turn-context.ts',
  'backend/src/services/semantic-intelligence.ts',
  'backend/src/routes/spoken-v2-voice-handlers.ts',
  'client/app/student/shopping-and-bargaining/page.tsx',
  'client/features/lessons/grades/class-05/level-01/SmartMicDock.tsx',
  'client/features/lessons/JulieGardenActor.tsx',
  'client/features/lessons/julie-garden-actor.module.css',
  'client/features/lessons/use-classroom-display.ts',
  'client/lib/kg-microphone.ts',
  'client/lib/voice-activity.ts',
  'client/lib/voice-turn-safety.ts',
  ...['LevelExperience.tsx','ShoppingBargainingClassroom.tsx','ShoppingSceneStage.tsx','shopping-bargaining.module.css','assets.json']
    .map(name => 'client/features/lessons/grades/class-05/level-03/' + name),
]
const mediaDirs = ['client/public/lessons/class-05/level-03','client/public/lessons/class-05/level-01',
  'client/public/miss-julie','client/public/miss-julie-animations/transparent']
export function shoppingPackageDigest() {
  const paths = [...files,...mediaDirs.flatMap(dir => readdirSync(resolve(root,dir))
    .filter(name => /\.(?:webp|gif|webm|png)$/i.test(name)).map(name => dir+'/'+name))].sort()
  const digest = createHash('sha256')
  for (const path of paths) {
    const bytes = readFileSync(resolve(root,path))
    if (!bytes.length) throw Error('Missing reviewed asset')
    digest.update(JSON.stringify([path,bytes.length,createHash('sha256').update(bytes).digest('hex')]))
  }
  return digest.digest('hex')
}
const object=(v:unknown):Record<string,unknown> => v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{}
const reviewRef=(v:unknown)=>typeof v==='string'&&/^https:\/\/github\.com\/therealsaad\/talkor\/(?:issues|pull|actions\/runs)\/[1-9]\d*$/.test(v)
const sameSet=(v:unknown,expected:readonly string[])=>Array.isArray(v)&&v.length===expected.length&&expected.every(x=>v.includes(x))
const platforms=['android-chrome','ios-safari','desktop-chromium'] as const
const checks=['microphone','interruption','permission-denied','background-recovery','playback-ack','layout','teacher-student-parity','signed-progression'] as const
export const shoppingInteractionCount = data.sessions.reduce((sum,s)=>sum+s.interactions.length,0)
export function shoppingReviewedEvidence():unknown { return evidence }

// The current preview only uses advisory model review. A future separately reviewed
// implementation must establish authoritative, safe Qwen teaching before release.
export function shoppingSemanticAuthorityImplemented():boolean { return false }

export function shoppingEvidenceBlockers(raw:unknown,digest:string) {
  const e=object(raw), educator=object(e.educator), voice=object(e.voice), semantic=object(e.semantic), media=object(e.media)
  const blockers:string[]=[]
  if(e.schemaVersion!==1||e.levelId!==data.levelId||e.status!=='approved'||e.packageDigest!==digest||!/^[a-f0-9]{64}$/.test(digest)) blockers.push('Exact shopping classroom revision is not approved')
  const pacing=educator.sessionMinutes
  if(typeof educator.reviewer!=='string'||!educator.reviewer.trim()||!reviewRef(educator.evidenceUrl)||educator.sessionsReviewed!==data.sessions.length||educator.turnsReviewed!==shoppingInteractionCount||educator.teachingQuality!=='pass'||educator.safety!=='pass'||educator.pacing!=='pass'||!Array.isArray(pacing)||pacing.length!==data.sessions.length||pacing.some(v=>typeof v!=='number'||!Number.isFinite(v)||v<10||v>12)) blockers.push('Independent educator and complete session pacing review is missing')
  if(voice.live!==true||voice.azure!=='pass'||voice.sarvam!=='pass'||!sameSet(voice.locales,['en-IN','hi-IN','mr-IN'])||!reviewRef(voice.evidenceUrl)) blockers.push('Live Sarvam/Azure language acceptance evidence is missing')
  if(!shoppingSemanticAuthorityImplemented()||semantic.provider!=='qwen'||semantic.live!==true||semantic.authority!=='pass'||semantic.contextualTeaching!=='pass'||semantic.safety!=='pass'||!reviewRef(semantic.evidenceUrl)) blockers.push('Authoritative live Qwen teaching is not certified')
  if(media.provenance!=='pass'||media.completeClassroom!=='pass'||!reviewRef(media.evidenceUrl)) blockers.push('Reviewed scene and character media is incomplete')
  const devices=Array.isArray(e.devices)?e.devices.map(object):[]
  if(devices.length!==platforms.length||!platforms.every(platform=>devices.some(d=>d.platform===platform&&d.physical===true&&d.result==='pass'&&sameSet(d.checks,checks)&&reviewRef(d.evidenceUrl)))) blockers.push('Physical classroom device acceptance evidence is missing')
  return blockers
}

// Runtime never needs checkout/media file access. Apply binds the digest of the
// exact checked-out package and evidence to the installed release transaction.
export function shoppingRuntimeCertification(raw:unknown=shoppingReviewedEvidence()) {
  const e=object(raw), digest=typeof e.packageDigest==='string'?e.packageDigest:''
  return shoppingEvidenceBlockers(raw,digest).length?null:{packageDigest:digest,evidenceDigest:createHash('sha256').update(JSON.stringify(raw)).digest('hex')}
}
