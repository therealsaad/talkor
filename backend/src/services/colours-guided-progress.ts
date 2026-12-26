import {loadApprovedMedia,saveApprovedMedia} from './runtime/approved-media-cache'
import {createHash} from 'node:crypto'
import {Student} from '../models/Student'
import {School} from '../models/School'
import {Level} from '../models/Level'
import {Lesson} from '../models/Lesson'
import {Progress} from '../models/Progress'
import {GuidedUnitSchoolRelease} from '../models/GuidedUnitSchoolRelease'
import {GuidedStudentConsent} from '../models/GuidedSchoolRelease'
import {GuidedClassroomProgress} from '../models/GuidedClassroomProgress'
import {coloursDraft,coloursMicroturnNarrationDraft,COLOURS_LEVEL} from '../curriculum/spoken-v2/colours-authoring'
import {GUIDED_REVISION,guidedSteps} from '../curriculum/spoken-v2/guided-classroom'
import {publishedHelloForStudent} from './spoken-v2-release'
import {schoolReleaseApproved,studentConsentApproved} from './guided-school-release-policy'
import {sharedRateLimitsEnabled} from '../middleware/mongo-rate-limit-store'
import {advanceGuidedCursor,verifyGuidedTicket} from './guided-classroom-access'
import {S3Service} from './S3Service'
import {ApiError} from '../utils/ApiError'
type Actor={id:string;role:string;schoolId?:string}
const revision=coloursDraft.revision
const lines=coloursMicroturnNarrationDraft()
export const coloursSteps=Object.freeze(coloursDraft.sessions.flatMap(s=>s.turns.map(t=>Object.freeze({...t,sessionId:s.sessionId,independent:s.independent||s.recall,line:lines.find(l=>l.id===t.id)!}))))
const digest=(value:string|Buffer)=>createHash('sha256').update(value).digest('hex')
export function coloursProgressKey(schoolId:string,studentId:string,classId:string,lessonId:string,reviewHash:string){
 return [schoolId,studentId,classId,lessonId,revision,reviewHash].join(':')
}
export function coloursPublicState(cursor:number){
 if(!Number.isInteger(cursor)||cursor<0||cursor>coloursSteps.length)throw Error('Invalid Colours cursor')
 const step=coloursSteps[cursor]
 const practisedSessionIds=coloursDraft.sessions.filter(s=>s.turns.every(t=>coloursSteps.findIndex(x=>x.id===t.id)<cursor)).map(s=>s.sessionId)
 return {revision,cursor,total:coloursSteps.length,practisedSessionIds,step:step?{id:step.id,sessionId:step.sessionId,text:step.text,kind:step.kind,cue:step.cue,gesture:step.gesture,listenAfter:step.listenAfter,independent:step.independent}:null}
}
let cached:{hash:string;expires:number;digests:Map<string,string>}|undefined
let inflight:{hash:string;promise:Promise<Map<string,string>>}|undefined
async function approvedMedia(hash:string){
 if(cached?.hash===hash&&cached.expires>Date.now())return cached.digests
 if(inflight?.hash===hash)return inflight.promise
 const promise=(async()=>{
  const shared=await loadApprovedMedia(hash,lines.length)
  const rows:{key:string;sha256:string;textHash:string;tempo:number}[]=shared??[]
  if(!shared)for(let i=0;i<lines.length;i+=8)rows.push(...await Promise.all(lines.slice(i,i+8).map(async line=>{
   const h=await S3Service.headAudio(line.s3Key)
   if(!h?.sha256||!h.contentLength||h.contentLength<256||h.contentLength>2*1024*1024||h.contentType!=='audio/wav'||h.serverSideEncryption!=='AES256')throw ApiError.serviceUnavailable('Colours narration is incomplete')
   return {key:line.s3Key,sha256:h.sha256,textHash:line.textHash,tempo:line.tempo}
  })))
  if(digest(JSON.stringify(rows))!==hash)throw ApiError.serviceUnavailable('Colours narration review mismatch')
  if(!shared)await saveApprovedMedia(hash,rows)
  const digests=new Map(rows.map(row=>[row.key,row.sha256]))
  cached={hash,expires:Date.now()+300000,digests}
  return digests
 })()
 inflight={hash,promise}
 try{return await promise}finally{if(inflight?.promise===promise)inflight=undefined}
}
export async function coloursStudentAccess(actor:Actor|undefined){
 const hash=process.env.TALKORA_COLOURS_REVIEW_HASH||''
 if(process.env.TALKORA_COLOURS_STUDENT_ENABLED!=='YES'||!sharedRateLimitsEnabled()||!actor||actor.role!=='STUDENT'||!actor.schoolId||! /^[a-f0-9]{24}$/i.test(actor.id)||! /^[a-f0-9]{24}$/i.test(actor.schoolId)||! /^[a-f0-9]{64}$/.test(hash))throw ApiError.forbidden('Colours is not approved for this student')
 const schoolId=actor.schoolId
 const [school,student,hello]=await Promise.all([School.exists({_id:schoolId,status:'active'}),Student.exists({_id:actor.id,schoolId,grade:1,status:'active'}),publishedHelloForStudent(actor.id,schoolId)])
 if(!school||!student||!hello)throw ApiError.forbidden('Colours is not approved for this student')
 const [prior,legacy]=await Promise.all([
  GuidedClassroomProgress.findById([schoolId,actor.id,hello.classId,hello.lessonId,GUIDED_REVISION].join(':')).lean(),
  Progress.exists({studentId:actor.id,classId:hello.classId,levels:{$elemMatch:{levelId:hello.levelId,status:'completed'}}})
 ])
 if(prior?.cursor!==guidedSteps.length&&!legacy)throw ApiError.forbidden('Finish Level 1 first')
 const level=await Level.findOne({classId:hello.classId,number:2,status:'active',availability:'PUBLISHED'}).select('_id').lean()
 if(!level)throw ApiError.forbidden('Colours is not published')
 const lessons=await Lesson.find({levelId:level._id,status:'active','settings.experienceId':COLOURS_LEVEL,'settings.guidedRevision':revision,'settings.studentPlayable':true}).select('_id').limit(2).lean()
 if(lessons.length!==1)throw ApiError.forbidden('Colours is not published')
 const lessonId=String(lessons[0]._id)
 const [approval,consent]=await Promise.all([GuidedUnitSchoolRelease.findOne({schoolId,lessonId,revision}).lean(),GuidedStudentConsent.findOne({schoolId,studentId:actor.id,revision}).lean()])
 const now=new Date()
 if(!schoolReleaseApproved(approval,revision,hash,now)||!studentConsentApproved(consent,revision,now))throw ApiError.forbidden('Colours is not approved for this student')
 const digests=await approvedMedia(hash)
 const id=coloursProgressKey(schoolId,actor.id,String(hello.classId),lessonId,hash)
 const doc=await GuidedClassroomProgress.findById(id).lean()
 const cursor=doc?.cursor??0
 return {id,cursor,step:coloursSteps[cursor],state:coloursPublicState(cursor),actor,digests,levelId:String(level._id),lessonId}
}
export type ColoursAccess=Awaited<ReturnType<typeof coloursStudentAccess>>
export function requireColoursStep(access:ColoursAccess,id:string){
 if(!access.step||access.step.id!==id)throw ApiError.conflict('Teaching step changed; resume the lesson')
 return access.step
}
export function verifyColoursAudio(access:ColoursAccess,base64:string){
 if(!access.step||digest(Buffer.from(base64,'base64'))!==access.digests.get(access.step.line.s3Key))throw ApiError.serviceUnavailable('Colours audio does not match reviewed bytes')
}
export function coloursAckDisposition(access:Pick<ColoursAccess,'id'|'cursor'|'step'>,stepId:string,ticket:unknown){
 const previous=access.cursor>0?coloursSteps[access.cursor-1]:undefined
 if(previous?.id===stepId){verifyGuidedTicket({...access,cursor:access.cursor-1,step:previous},ticket,[previous.listenAfter?'accepted':'taught']);return 'already-advanced' as const}
 if(!access.step||access.step.id!==stepId)throw ApiError.conflict('Teaching step changed; resume the lesson')
 verifyGuidedTicket(access,ticket,[access.step.listenAfter?'accepted':'taught'])
 return 'advance' as const
}
export async function acknowledgeColours(access:ColoursAccess,stepId:string,ticket:unknown){
 if(coloursAckDisposition(access,stepId,ticket)==='already-advanced')return access.state
 const current=await coloursStudentAccess(access.actor)
 if(current.id!==access.id)throw ApiError.conflict('Teaching release changed')
 if(coloursAckDisposition(current,stepId,ticket)==='already-advanced')return current.state
 try{await advanceGuidedCursor(current.id,current.cursor);return coloursPublicState(current.cursor+1)}
 catch(error){if(!(error instanceof ApiError)||error.statusCode!==409)throw error
  const latest=await coloursStudentAccess(access.actor)
  if(latest.id!==access.id||coloursAckDisposition(latest,stepId,ticket)!=='already-advanced')throw error
  return latest.state
 }
}
