/** Scoped, fail-closed Class 5 Level 2 release. No student or progress writes. */
import { createHash } from 'node:crypto'
import mongoose,{type ClientSession} from 'mongoose'
import { CurriculumClass } from '../models/CurriculumClass'
import { Level } from '../models/Level'
import { Lesson } from '../models/Lesson'
import { Activity } from '../models/Activity'
import { HEALTH_DOCTOR_DATA as data, HEALTH_DOCTOR_LEVEL_ID as experienceId, HEALTH_DOCTOR_REVISION as revision } from '../curriculum/spoken-v2/health-and-doctor'
import { HEALTH_DOCTOR_RELEASE as release } from '../services/health-doctor-practice'
import { DESCRIBING_PEOPLE_LEVEL_ID } from '../curriculum/spoken-v2/describing-people'
import { DESCRIBING_PEOPLE_RELEASE } from '../services/describing-people-practice'
import { healthPracticeStep } from '../curriculum/spoken-v2/health-and-doctor-practice-steps'
import { clinicPackageDigest,clinicReviewedEvidence,clinicEvidenceBlockers } from './class5-health-release-evidence'
import { guardedRelease,type ReleaseAuditHook } from './inspect-class2-release'
import { speakingSnapshot,speakingTarget } from './speaking-snapshot'

export const class5HealthScope='class5-health-doctor-r1'
const title='Health and the Doctor'
export async function class5HealthRelease(apply:boolean,approvals:NodeJS.ProcessEnv=process.env,audit?:ReleaseAuditHook){
  const target=await speakingTarget(mongoose.connection)
  let digest=''
  try{digest=clinicPackageDigest()}catch{/* package missing, block below */}
  const evidence=clinicReviewedEvidence()
  const evidenceDigest=createHash('sha256').update(JSON.stringify(evidence)).digest('hex')
  const settings={experienceId,spokenV2Release:release,narrationRevision:revision,studentPlayable:true,healthDoctorCertification:'approved-v2',reviewStatus:'approved',practiceOnly:false,delivery:'specialized-classroom',clinicPackageDigest:digest,clinicEvidenceDigest:evidenceDigest}
  async function inspect(session:ClientSession|null){
    const blockers=clinicEvidenceBlockers(evidence,digest)
    if(!digest||data.sessions.length!==16||data.sessions.some((s,i)=>s.order!==i+1||![0,1,2].every(stage=>!!healthPracticeStep(s,stage))))blockers.push('Incomplete clinic package')
    const parents=await CurriculumClass.find({grade:5}).sort('_id').limit(2).session(session).lean()
    const levels=await Level.find({classId:{$in:parents.map(p=>p._id)},number:{$in:[1,2]}}).sort('number _id').limit(5).session(session).lean()
    const firsts=levels.filter(l=>l.number===1),seconds=levels.filter(l=>l.number===2),parent=parents[0],first=firsts[0],second=seconds[0]
    if(parents.length!==1||parent?.status!=='active'||firsts.length!==1||first?.title!=='Describing People'||first?.status!=='active'||first?.availability!=='PUBLISHED'||!!first?.requiredLevelId)blockers.push('Existing active canonical Class 5 Level 1 required')
    if(seconds.length!==1||second?.title!==title||second?.order!==2||second?.unitNumber!==2||!['draft','active'].includes(second?.status)||!['UPCOMING','PUBLISHED'].includes(second?.availability)||(second?.requiredLevelId&&!first?._id.equals(second.requiredLevelId)))blockers.push('Exact existing Class 5 Level 2 and prerequisite required')
    const lessons=await Lesson.find({levelId:{$in:levels.map(l=>l._id)}}).sort('_id').limit(101).session(session).lean()
    if(lessons.length>100)blockers.push('Class 5 lesson inventory exceeds review limit')
    const firstRelease=lessons.filter(l=>first?._id.equals(l.levelId)&&l.status==='active'&&l.settings?.experienceId===DESCRIBING_PEOPLE_LEVEL_ID&&l.settings?.spokenV2Release===DESCRIBING_PEOPLE_RELEASE&&l.settings?.studentPlayable===true)
    if(firstRelease.length!==1)blockers.push('Exactly one published Describing People lesson required')
    const levelLessons=lessons.filter(l=>second?._id.equals(l.levelId))
    const candidates=levelLessons.filter(l=>l.settings?.experienceId===experienceId||l.settings?.spokenV2Release===release)
    const selected=candidates[0],others=levelLessons.filter(l=>!candidates.some(c=>c._id.equals(l._id)))
    // Do not replace existing lessons or hide legacy content. Only untouched draft
    // mapped placeholders may coexist at distinct positions.
    if(others.some(l=>l.status!=='draft'||l.settings?.mappedPlaceholder!==true||l.settings?.studentPlayable===true)||new Set(levelLessons.map(l=>l.order)).size!==levelLessons.length)blockers.push('Competing Level 2 lessons require independent reconciliation')
    const activities=await Activity.find({lessonId:{$in:levelLessons.map(l=>l._id)}}).select('_id lessonId status required core updatedAt').sort('_id').limit(501).session(session).lean()
    if(activities.length>500||activities.some(a=>a.status==='active'||(a.required!==false&&a.core!==false&&a.status!=='draft')))blockers.push('Existing Level 2 activities require independent reconciliation')
    const exact=candidates.length===1&&selected.title===title&&selected.settings?.experienceId===experienceId&&selected.settings?.spokenV2Release===release
    const retained=exact&&selected.status==='active'&&Object.entries(settings).every(([k,v])=>selected.settings?.[k]===v)&&second?.status==='active'&&second?.availability==='PUBLISHED'&&!!first&&second.requiredLevelId?.equals(first._id)
    const staged=exact&&selected.status==='draft'&&selected.settings?.studentPlayable===false&&selected.settings?.healthDoctorCertification!=='approved-v2'
    const create=candidates.length===0
    if(!retained&&!staged&&!create)blockers.push('Existing clinic lesson is not the exact reviewed draft or active release')
    // Dynamic Azure narration has no static S3 manifest. mediaHash binds the
    // reviewed live voice/device evidence, never claims pre-rendered S3 bytes.
    const plan=[{number:2,title,action:blockers.length?'blocked':retained?'retain':staged?'activate':'create',settings,contentHash:digest||null,mediaHash:evidenceDigest}]
    const snapshot=speakingSnapshot(target,class5HealthScope,parents,levels,lessons,activities,plan)
    return {first,second,selected,staged,create,retained,order:Math.max(0,...levelLessons.map(l=>l.order))+1,report:{scope:class5HealthScope,snapshot,blockers,plan}}
  }
  return guardedRelease(5,apply,approvals,inspect,async(live,session)=>{
    if(live.retained)return
    if(!live.first||!live.second)throw Error('Missing canonical parent')
    // The transaction never updates Level 1, other levels, accounts or history.
    if(live.create)await new Lesson({levelId:live.second._id,title,order:live.order,status:'active',estimatedMinutes:11,xpReward:100,settings}).save({session})
    else if(live.staged){
      const result=await Lesson.updateOne({_id:live.selected._id,levelId:live.second._id,status:'draft','settings.experienceId':experienceId,'settings.spokenV2Release':release,'settings.studentPlayable':false},
        {$set:{status:'active',...Object.fromEntries(Object.entries(settings).map(([k,v])=>['settings.'+k,v]))}},{session,runValidators:true})
      if(result.modifiedCount!==1)throw Error('Clinic draft changed')
    }else throw Error('Clinic publication blocked')
    const levelResult=await Level.updateOne({_id:live.second._id,classId:live.second.classId,number:2,title},
      {$set:{status:'active',availability:'PUBLISHED',requiredLevelId:live.first._id}},{session,runValidators:true})
    if(levelResult.matchedCount!==1)throw Error('Clinic layout changed')
  },class5HealthScope,audit)
}
