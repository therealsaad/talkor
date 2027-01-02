/** Only activates an exact, already staged Level 3 lesson; never replaces IDs or progress. */
import { createHash } from 'node:crypto'
import mongoose,{type ClientSession} from 'mongoose'
import { CurriculumClass } from '../models/CurriculumClass'
import { Level } from '../models/Level'
import { Lesson } from '../models/Lesson'
import { Activity } from '../models/Activity'
import { SHOPPING_BARGAINING_DATA as data, SHOPPING_BARGAINING_LEVEL_ID as experienceId, SHOPPING_BARGAINING_REVISION as revision } from '../curriculum/spoken-v2/shopping-and-bargaining'
import { SHOPPING_BARGAINING_RELEASE as release } from '../services/shopping-bargaining-practice'
import { DESCRIBING_PEOPLE_LEVEL_ID } from '../curriculum/spoken-v2/describing-people'
import { DESCRIBING_PEOPLE_RELEASE } from '../services/describing-people-practice'
import { HEALTH_DOCTOR_LEVEL_ID } from '../curriculum/spoken-v2/health-and-doctor'
import { HEALTH_DOCTOR_RELEASE } from '../services/health-doctor-practice'
import { clinicRuntimeCertification } from './class5-health-release-evidence'
import { shoppingPackageDigest,shoppingReviewedEvidence,shoppingEvidenceBlockers } from './class5-shopping-release-evidence'
import { guardedRelease,type ReleaseAuditHook } from './inspect-class2-release'
import { speakingSnapshot,speakingTarget } from './speaking-snapshot'

export const class5ShoppingScope='class5-shopping-bargaining-r1'
const title='Shopping and Bargaining'
export async function class5ShoppingRelease(apply:boolean,approvals:NodeJS.ProcessEnv=process.env,audit?:ReleaseAuditHook) {
  if(apply&&!audit)throw Error('Protected release audit is required')
  const target=await speakingTarget(mongoose.connection)
  let digest=''
  try{digest=shoppingPackageDigest()}catch{/* Missing package is a blocker. */}
  const evidence=shoppingReviewedEvidence()
  const evidenceDigest=createHash('sha256').update(JSON.stringify(evidence)).digest('hex')
  const clinic=clinicRuntimeCertification()
  const settings={experienceId,spokenV2Release:release,narrationRevision:revision,studentPlayable:true,
    shoppingCertification:'approved-v1',reviewStatus:'approved',practiceOnly:false,delivery:'specialized-classroom',
    shoppingPackageDigest:digest,shoppingEvidenceDigest:evidenceDigest}
  async function inspect(session:ClientSession|null){
    const blockers=shoppingEvidenceBlockers(evidence,digest)
    const sessionIds=new Set(data.sessions.map(s=>s.id))
    if(!digest||data.sessions.length!==16||sessionIds.size!==16||data.sessions.some((s,i)=>
      s.order!==i+1||s.id!==experienceId+'-s'+String(i+1).padStart(2,'0')||!s.interactions.length||
      new Set(s.interactions.map(t=>t.id)).size!==s.interactions.length
    ))blockers.push('Incomplete or conflicting shopping curriculum package')
    const parents=await CurriculumClass.find({grade:5}).sort('_id').limit(2).session(session).lean()
    const levels=await Level.find({classId:{$in:parents.map(p=>p._id)},number:{$in:[1,2,3]}}).sort('number _id').limit(7).session(session).lean()
    const firsts=levels.filter(l=>l.number===1),seconds=levels.filter(l=>l.number===2),thirds=levels.filter(l=>l.number===3)
    const parent=parents[0],first=firsts[0],second=seconds[0],third=thirds[0]
    if(parents.length!==1||parent?.status!=='active'||firsts.length!==1||first?.title!=='Describing People'||first?.status!=='active'||first?.availability!=='PUBLISHED')blockers.push('Existing published canonical Class 5 Level 1 required')
    if(seconds.length!==1||second?.title!=='Health and the Doctor'||second?.status!=='active'||second?.availability!=='PUBLISHED'||!first||!second?.requiredLevelId?.equals(first._id))blockers.push('Existing published canonical Class 5 Level 2 prerequisite required')
    if(thirds.length!==1||third?.title!==title||third?.order!==3||third?.unitNumber!==3||!['draft','active'].includes(third?.status)||!['UPCOMING','PUBLISHED'].includes(third?.availability)||(third?.requiredLevelId&&!second?._id.equals(third.requiredLevelId)))blockers.push('Exact existing Class 5 Level 3 and prerequisite required')
    const lessons=await Lesson.find({levelId:{$in:levels.map(l=>l._id)}}).sort('_id').limit(101).session(session).lean()
    if(lessons.length>100)blockers.push('Class 5 lesson inventory exceeds review limit')
    const describingReleases=lessons.filter(l=>first?._id.equals(l.levelId)&&l.status==='active'&&l.settings?.experienceId===DESCRIBING_PEOPLE_LEVEL_ID&&l.settings?.spokenV2Release===DESCRIBING_PEOPLE_RELEASE&&l.settings?.studentPlayable===true)
    if(describingReleases.length!==1)blockers.push('Exactly one published Describing People prerequisite required')
    const clinicReleases=lessons.filter(l=>second?._id.equals(l.levelId)&&l.status==='active'&&l.settings?.experienceId===HEALTH_DOCTOR_LEVEL_ID&&l.settings?.spokenV2Release===HEALTH_DOCTOR_RELEASE&&l.settings?.studentPlayable===true&&l.settings?.healthDoctorCertification==='approved-v2'&&clinic&&l.settings?.clinicPackageDigest===clinic.packageDigest&&l.settings?.clinicEvidenceDigest===clinic.evidenceDigest)
    if(!clinic||clinicReleases.length!==1)blockers.push('Exactly one evidence-certified Health and Doctor prerequisite required')
    const levelLessons=lessons.filter(l=>third?._id.equals(l.levelId))
    const candidates=levelLessons.filter(l=>l.settings?.experienceId===experienceId||l.settings?.spokenV2Release===release)
    const selected=candidates[0],others=levelLessons.filter(l=>!candidates.some(c=>c._id.equals(l._id)))
    if(others.some(l=>l.status!=='draft'||l.settings?.mappedPlaceholder!==true||l.settings?.studentPlayable===true)||new Set(levelLessons.map(l=>l.order)).size!==levelLessons.length)blockers.push('Competing Level 3 lessons require independent reconciliation')
    const activities=await Activity.find({lessonId:{$in:levelLessons.map(l=>l._id)}}).select('_id lessonId status required core updatedAt').sort('_id').limit(501).session(session).lean()
    if(activities.length>500||activities.some(a=>a.status==='active'||(a.required!==false&&a.core!==false&&a.status!=='draft')))blockers.push('Existing Level 3 activities require independent reconciliation')
    const exact=candidates.length===1&&selected.title===title&&selected.settings?.experienceId===experienceId&&selected.settings?.spokenV2Release===release
    const retained=exact&&selected.status==='active'&&Object.entries(settings).every(([k,v])=>selected.settings?.[k]===v)&&third?.status==='active'&&third?.availability==='PUBLISHED'&&!!second&&third.requiredLevelId?.equals(second._id)
    const staged=exact&&selected.status==='draft'&&selected.settings?.studentPlayable===false&&selected.settings?.shoppingCertification!=='approved-v1'
    if(!retained&&!staged)blockers.push('Exact staged shopping lesson required; never create or replace legacy lesson IDs in publication')
    const plan=[{number:3,title,action:blockers.length?'blocked':retained?'retain':'activate',settings,contentHash:digest||null,mediaHash:evidenceDigest}]
    const snapshot=speakingSnapshot(target,class5ShoppingScope,parents,levels,lessons,activities,plan)
    return {second,third,selected,staged,retained,report:{scope:class5ShoppingScope,snapshot,blockers,plan}}
  }
  return guardedRelease(5,apply,approvals,inspect,async(live,session)=>{
    if(live.retained)return
    if(!live.second||!live.third||!live.selected||!live.staged)throw Error('Shopping publication blocked')
    const lessonResult=await Lesson.updateOne({_id:live.selected._id,levelId:live.third._id,status:'draft',
      'settings.experienceId':experienceId,'settings.spokenV2Release':release,'settings.studentPlayable':false},
      {$set:{status:'active',...Object.fromEntries(Object.entries(settings).map(([k,v])=>['settings.'+k,v]))}},{session,runValidators:true})
    if(lessonResult.modifiedCount!==1)throw Error('Shopping draft changed')
    const levelResult=await Level.updateOne({_id:live.third._id,classId:live.third.classId,number:3,title},
      {$set:{status:'active',availability:'PUBLISHED',requiredLevelId:live.second._id}},{session,runValidators:true})
    if(levelResult.matchedCount!==1)throw Error('Shopping level changed')
  },class5ShoppingScope,audit)
}
