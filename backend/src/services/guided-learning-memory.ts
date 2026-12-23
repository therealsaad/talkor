import {createHash} from 'node:crypto'
import jwt from 'jsonwebtoken'
import {env} from '../config/env'
import {GuidedLearningMemory} from '../models/GuidedLearningMemory'
import {GuidedSchoolRelease,GuidedStudentConsent} from '../models/GuidedSchoolRelease'
import {GuidedUnitSchoolRelease} from '../models/GuidedUnitSchoolRelease'
import {School} from '../models/School'
import {Student} from '../models/Student'
import {schoolReleaseApproved,studentConsentApproved} from './guided-school-release-policy'
import {registeredRubric,boundedRubricCandidate} from './universal-semantic-answer'
import {adaptiveMemoryRubric} from './adaptive-learning'
import {ApiError} from '../utils/ApiError'
import {sharedRateLimitsEnabled} from '../middleware/mongo-rate-limit-store'
import {logger} from '../utils/logger'

type Actor={id:string;role:string;schoolId?:string}
type Step={id:string;text:string;targets:readonly string[];listenAfter:boolean;independent:boolean}
export type MemoryAccess={id:string;actor:Actor;cursor:number;step?:Step}
export type MemoryScope={owner:string;key:string;expiresAt:Date}
type MemoryRow={_id:string;stepId:string;reviews:number;dueAt:Date;expiresAt:Date}
const day=86400000
const intervals=[1,3,7,14,30,30] as const
const hash=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex')
export function memoryScopeKey(accessId:string,levelId:string,reviewHash:string,consent:{_id:unknown;updatedAt:Date},grant:{_id:unknown;updatedAt:Date}){
 return hash([accessId,levelId,reviewHash,String(consent._id),consent.updatedAt.getTime(),String(grant._id),grant.updatedAt.getTime()])
}
export const memoryEnabled=()=>process.env.TALKORA_GUIDED_MEMORY_ENABLED==='YES'
export function memoryOwner(actor:Actor|undefined){
 if(!actor||actor.role!=='STUDENT'||!actor.schoolId||! /^[a-f0-9]{24}$/i.test(actor.schoolId)||! /^[a-f0-9]{24}$/i.test(actor.id))throw ApiError.forbidden()
 return hash([actor.schoolId,actor.id])
}
export function memoryDueAt(now:Date,reviews:number){
 if(!Number.isSafeInteger(reviews)||reviews<0||reviews>5)throw Error('Invalid review count')
 return new Date(now.getTime()+intervals[reviews]*day)
}
export function memoryPatternAccepted(levelId:string,revision:string,step:Step,transcript:string|null){
 const rubric=registeredRubric(levelId,revision,step)
 return !!rubric&&boundedRubricCandidate(rubric,transcript)?.local==='match'
}
/** Requires an already-authorized current guided access; adds separate memory
 * consent and exact release/hash binding even when the old pilot bypass exists.
 * Consent modification rotates the key. No legacy timestamps are invented. */
export async function authorizeMemory(access:MemoryAccess,levelId:string,revision:string,reviewHash:string,unit:'hello'|'colours'):Promise<MemoryScope>{
 if(!memoryEnabled())throw ApiError.notFound('Learning memory disabled')
 if(process.env.TALKORA_GUIDED_SCHOOL_RELEASE_ENABLED!=='YES'||!sharedRateLimitsEnabled())throw ApiError.forbidden('Learning memory requires shared school limits')
 const owner=memoryOwner(access.actor),schoolId=access.actor.schoolId!,studentId=access.actor.id
 const parts=access.id.split(':')
 if(parts[0]!==schoolId||parts[1]!==studentId||parts[4]!==revision||! /^[a-f0-9]{24}$/i.test(parts[3]||''))throw ApiError.forbidden()
 const [school,student,consent,grant]=await Promise.all([
  School.exists({_id:schoolId,status:'active'}),Student.exists({_id:studentId,schoolId,grade:1,status:'active'}),
  GuidedStudentConsent.findOne({schoolId,studentId,revision}).lean(),
  unit==='hello'?GuidedSchoolRelease.findById(schoolId).lean():GuidedUnitSchoolRelease.findOne({schoolId,lessonId:parts[3],revision}).lean(),
 ])
 const now=new Date()
 if(!school||!student||!consent||consent.learningMemoryApproved!==true||!studentConsentApproved(consent,revision,now)||!schoolReleaseApproved(grant,revision,reviewHash,now))throw ApiError.forbidden('Learning memory is not approved')
 // In production autoIndex is disabled. Refuse persistence unless expiry is enforced.
 const indexes=await GuidedLearningMemory.collection.indexes().catch(()=>[])
 if(!indexes.some(i=>i.name==='guided_memory_expiry'&&i.expireAfterSeconds===0&&i.key.expiresAt===1))throw ApiError.serviceUnavailable('Learning memory expiry index is missing')
 return {owner,key:memoryScopeKey(access.id,levelId,reviewHash,consent,grant!),expiresAt:new Date(Math.min(consent.expiresAt.getTime(),grant!.expiresAt.getTime(),now.getTime()+90*day))}
}
export async function rememberAcknowledgedStep(access:MemoryAccess,newCursor:number,stepId:string,levelId:string,revision:string,reviewHash:string,unit:'hello'|'colours'){
 if(!memoryEnabled()||newCursor!==access.cursor+1||access.step?.id!==stepId||!adaptiveMemoryRubric(levelId,revision,access.step))return
 try{
  const scope=await authorizeMemory(access,levelId,revision,reviewHash,unit),now=new Date()
  await GuidedLearningMemory.updateOne({_id:hash([scope.key,stepId])},{$setOnInsert:{owner:scope.owner,scope:scope.key,stepId,reviews:0,lastPractisedAt:now,dueAt:memoryDueAt(now,0),expiresAt:scope.expiresAt}},{upsert:true})
 }catch{ // Memory is optional. A storage/consent failure never suppresses valid progress ACK.
  logger.info('Optional guided memory not recorded')
 }
}
export function memoryTicket(row:MemoryRow,scope:MemoryScope,kind:'prompt'|'accepted'){
 return jwt.sign({purpose:'guided-memory-v1',key:scope.key,item:row._id,reviews:row.reviews,due:row.dueAt.getTime(),kind},env.jwtSecret,{algorithm:'HS256',expiresIn:'5m'})
}
export function verifyMemoryTicket(value:unknown,row:MemoryRow,scope:MemoryScope,kind:'prompt'|'accepted'){
 try{
  if(typeof value!=='string'||value.length>4096)throw Error()
  const r=jwt.verify(value,env.jwtSecret,{algorithms:['HS256']})
  if(typeof r==='string'||r.purpose!=='guided-memory-v1'||r.key!==scope.key||r.item!==row._id||r.reviews!==row.reviews||r.due!==row.dueAt.getTime()||r.kind!==kind)throw Error()
 }catch{throw ApiError.conflict('Revision session expired; refresh the practice list')}
}
export async function advanceMemoryReview(row:MemoryRow,scope:MemoryScope,now=new Date()){
 const reviews=Math.min(5,row.reviews+1),dueAt=memoryDueAt(now,reviews)
 const result=await GuidedLearningMemory.updateOne({_id:row._id,scope:scope.key,reviews:row.reviews,dueAt:row.dueAt,expiresAt:{$gt:now}},{$set:{reviews,dueAt,lastPractisedAt:now}})
 if(result.modifiedCount!==1)throw ApiError.conflict('Revision already recorded; refresh the practice list')
 return {reviews,dueAt,mastery:'not-assessed' as const}
}
