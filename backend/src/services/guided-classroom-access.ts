import {loadApprovedMedia,saveApprovedMedia} from './runtime/approved-media-cache'
import {GuidedSchoolRelease,GuidedStudentConsent} from '../models/GuidedSchoolRelease'
import {School} from '../models/School'
import {sharedRateLimitsEnabled} from '../middleware/mongo-rate-limit-store'
import {Student} from '../models/Student'
import {schoolReleaseApproved,studentConsentApproved,schoolRolloutConfigured} from './guided-school-release-policy'
import {createHash} from 'node:crypto'
import jwt from 'jsonwebtoken'
import {env} from '../config/env'
import {guidedSteps,guidedPublicState,GUIDED_REVISION,type GuidedStep} from '../curriculum/spoken-v2/guided-classroom'
import {GuidedClassroomProgress} from '../models/GuidedClassroomProgress'
import {publishedHelloForStudent} from './spoken-v2-release'
import {S3Service} from './S3Service'
import {ApiError} from '../utils/ApiError'
type Actor={id:string;role:string;schoolId?:string}
const digest=(value:string|Buffer)=>createHash('sha256').update(value).digest('hex')
export function guidedPilotEligible(actor:Actor|undefined){
 return !!actor&&actor.role==='STUDENT'&&!!actor.schoolId&&process.env.TALKORA_GUIDED_PILOT_ENABLED==='YES'&&
 (process.env.TALKORA_GUIDED_PILOT_STUDENT_IDS||'').split(',').map(x=>x.trim()).includes(actor.id)&&
 /^[a-f0-9]{64}$/.test(process.env.TALKORA_GUIDED_PILOT_REVIEW_HASH||'')
}
/** School authorization is evaluated from current server records, not browser
 * claims. The existing single-student pilot remains a distinct opt-in. */
export async function guidedClassroomEligible(actor:Actor|undefined):Promise<boolean>{
 if(guidedPilotEligible(actor))return true
 if(!actor||actor.role!=='STUDENT'||!actor.schoolId||!schoolRolloutConfigured(process.env)||!sharedRateLimitsEnabled())return false
 if(!/^[a-f0-9]{24}$/i.test(actor.id)||!/^[a-f0-9]{24}$/i.test(actor.schoolId))return false
 const now=new Date()
 const release=await GuidedSchoolRelease.findById(actor.schoolId).lean()
 if(!schoolReleaseApproved(release,GUIDED_REVISION,process.env.TALKORA_GUIDED_PILOT_REVIEW_HASH||'',now))return false
 const [school,student,consent]=await Promise.all([
  School.exists({_id:actor.schoolId,status:'active'}),
  Student.exists({_id:actor.id,schoolId:actor.schoolId,grade:1,status:'active'}),
  GuidedStudentConsent.findOne({schoolId:actor.schoolId,studentId:actor.id,revision:GUIDED_REVISION}).lean(),
 ])
 return !!school&&!!student&&studentConsentApproved(consent,GUIDED_REVISION,now)
}
let reviewed:{hash:string;expires:number;digests:Map<string,string>}|null=null
let checking:Promise<Map<string,string>>|null=null
async function approvedDigests(){
 const hash=process.env.TALKORA_GUIDED_PILOT_REVIEW_HASH||''
 if(reviewed?.hash===hash&&reviewed.expires>Date.now())return reviewed.digests
 if(checking)return checking
 checking=(async()=>{
  const shared=await loadApprovedMedia(hash,guidedSteps.length)
  const rows:{key:string;sha256:string;textHash:string;tempo:number}[]=shared??[]
  if(!shared)for(let i=0;i<guidedSteps.length;i+=8){
   const batch=await Promise.all(guidedSteps.slice(i,i+8).map(async({line})=>{
    const h=await S3Service.headAudio(line.s3Key)
    if(!h?.sha256||!h.contentLength||h.contentLength<256||h.contentLength>2*1024*1024||h.contentType!=='audio/wav'||h.serverSideEncryption!=='AES256')throw ApiError.serviceUnavailable('Guided media is incomplete')
    return {key:line.s3Key,sha256:h.sha256,textHash:line.textHash,tempo:line.tempo}
   }))
   rows.push(...batch)
  }
  if(digest(JSON.stringify(rows))!==hash)throw ApiError.serviceUnavailable('Guided media review hash does not match')
  if(!shared)await saveApprovedMedia(hash,rows)
  const digests=new Map(rows.map(row=>[row.key,row.sha256]))
  reviewed={hash,expires:Date.now()+300000,digests}
  return digests
 })()
 try{return await checking}finally{checking=null}
}
export async function guidedAccess(actor:Actor|undefined){
 if(!actor||!await guidedClassroomEligible(actor))throw ApiError.forbidden('Guided classroom is not approved for this student')
 const release=await publishedHelloForStudent(actor.id,actor.schoolId)
 if(!release)throw ApiError.forbidden('Hello and Me is not published for this student')
 const digests=await approvedDigests()
 const id=[actor.schoolId,actor.id,release.classId,release.lessonId,GUIDED_REVISION].join(':')
 const doc=await GuidedClassroomProgress.findById(id).lean()
 const cursor=doc?.cursor??0
 const state=guidedPublicState(cursor)
 return {id,cursor,state,step:guidedSteps[cursor],digests,actor}
}
export type GuidedAccess=Awaited<ReturnType<typeof guidedAccess>>
export function requireGuidedStep(access:GuidedAccess,id:unknown):GuidedStep{
 if(!access.step||access.step.id!==id)throw ApiError.conflict('Teaching step changed; resume the lesson')
 return access.step
}
type TicketKind='prompt'|'accepted'|'taught'
type TicketScope={id:string;cursor:number;step?:{id:string}}
export function guidedTicket(access:TicketScope,kind:TicketKind){
 return jwt.sign({scope:'guided-classroom',key:access.id,step:access.step?.id,cursor:access.cursor,kind},env.jwtSecret,{expiresIn:'10m',algorithm:'HS256'})
}
export function verifyGuidedTicket(access:TicketScope,value:unknown,kinds:TicketKind[]){
 try{
  if(typeof value!=='string'||value.length>4096)throw Error()
  const data=jwt.verify(value,env.jwtSecret,{algorithms:['HS256']})
  if(typeof data==='string'||data.scope!=='guided-classroom'||data.key!==access.id||data.step!==access.step?.id||data.cursor!==access.cursor||!kinds.includes(data.kind))throw Error()
 }catch{throw ApiError.conflict('Teaching playback expired; resume the lesson')}
}
export async function advanceGuided(access:GuidedAccess){
 const current=await guidedAccess(access.actor)
 if(current.id!==access.id||current.cursor!==access.cursor||!current.step)throw ApiError.conflict('Teaching step changed; resume the lesson')
 await advanceGuidedCursor(current.id,current.cursor)
 return guidedPublicState(current.cursor+1)
}
/** Reusable atomic cursor mutation; caller must reauthorize and verify the signed receipt first. */
export async function advanceGuidedCursor(id:string,cursor:number){
 if(!Number.isSafeInteger(cursor)||cursor<0)throw ApiError.conflict('Invalid teaching cursor')
 if(cursor===0)await GuidedClassroomProgress.updateOne({_id:id},{$setOnInsert:{cursor:0}},{upsert:true})
 const result=await GuidedClassroomProgress.updateOne({_id:id,cursor},{$inc:{cursor:1}})
 if(result.modifiedCount!==1)throw ApiError.conflict('Teaching step changed; resume the lesson')
}
export function verifyGuidedAudio(access:GuidedAccess,step:GuidedStep,base64:string){
 if(digest(Buffer.from(base64,'base64'))!==access.digests.get(step.line.s3Key))throw ApiError.serviceUnavailable('Guided audio does not match reviewed bytes')
}

/** Idempotency is limited to the immediately previous signed playback receipt.
 * No older, future or cross-student receipt can mutate the cursor. */
export function guidedAckDisposition(access:GuidedAccess,stepId:unknown,ticket:unknown):'advance'|'already-advanced'{
 const previous=access.cursor>0?guidedSteps[access.cursor-1]:undefined
 if(previous&&previous.id===stepId){
  verifyGuidedTicket({...access,cursor:access.cursor-1,step:previous},ticket,[previous.listenAfter?'accepted':'taught'])
  return 'already-advanced'
 }
 const step=requireGuidedStep(access,stepId)
 verifyGuidedTicket(access,ticket,[step.listenAfter?'accepted':'taught'])
 return 'advance'
}
export async function acknowledgeGuided(access:GuidedAccess,stepId:unknown,ticket:unknown){
 if(guidedAckDisposition(access,stepId,ticket)==='already-advanced')return access.state
 try{return await advanceGuided(access)}
 catch(error){
  if(!(error instanceof ApiError)||error.statusCode!==409)throw error
  const current=await guidedAccess(access.actor)
  if(current.id!==access.id||guidedAckDisposition(current,stepId,ticket)!=='already-advanced')throw error
  return current.state
 }
}
