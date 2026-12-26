import { acquireRuntime,distributedRuntimeEnabled } from './runtime/redis-coordination'
import {capacityInt} from '../providers/voice/azure-capacity'
import {ApiError} from '../utils/ApiError'
import type {Request,Response,NextFunction} from 'express'
type Owner={id:string;schoolId?:string}
export class GuidedTurnAdmission {
 private students=new Set<string>()
 private schools=new Map<string,number>()
 constructor(readonly maxActive:number,readonly maxPerSchool:number){}
 acquire(owner:Owner):(()=>void)|null{
  if(!owner.id||!owner.schoolId)return null
  const school=owner.schoolId,student=school+':'+owner.id
  const count=this.schools.get(school)||0
  if(this.students.has(student)||this.students.size>=this.maxActive||count>=this.maxPerSchool)return null
  this.students.add(student);this.schools.set(school,count+1)
  let released=false
  return ()=>{
   if(released)return
   released=true;this.students.delete(student)
   const remaining=(this.schools.get(school)||1)-1
   if(remaining)this.schools.set(school,remaining);else this.schools.delete(school)
  }
 }
 snapshot(){return {active:this.students.size,schools:this.schools.size,maxActive:this.maxActive,maxPerSchool:this.maxPerSchool}}
}
let admission:GuidedTurnAdmission|undefined
/** Separate from shared request rate limits and provider-specific admission.
 * Fail quickly rather than queue student audio in memory. Process-local only;
 * horizontal deployment still requires routing and measured global capacity. */
export function guidedTurnAdmission(req:Request,res:Response,next:NextFunction){
 if(distributedRuntimeEnabled()){
  const owner=req.auth
  if(owner?.role!=='STUDENT'||!owner.schoolId)return next(ApiError.forbidden())
  const abort=new AbortController(),cancel=()=>abort.abort()
  res.once('close',cancel)
  void acquireRuntime('guided-turn',{active:capacityInt('TALKORA_GUIDED_MAX_ACTIVE',8,1,32),queued:0,waitMs:0,owner:{id:owner.id,schoolId:owner.schoolId},perSchool:capacityInt('TALKORA_GUIDED_MAX_PER_SCHOOL',4,1,32)},abort.signal).then(release=>{
   res.off('close',cancel)
   const done=()=>{res.off('finish',done);res.off('close',done);release()}
   res.once('finish',done);res.once('close',done)
   if(res.destroyed||abort.signal.aborted){done();return}
   next()
  }).catch(error=>{res.off('close',cancel);if(!res.destroyed)next(error)})
  return
 }
 if(process.env.TALKORA_VOICE_CAPACITY_ENABLED!=='true'&&process.env.TALKORA_GUIDED_SCHOOL_RELEASE_ENABLED!=='YES')return next()
 if(req.auth?.role!=='STUDENT')return next(ApiError.forbidden())
 admission??=new GuidedTurnAdmission(capacityInt('TALKORA_GUIDED_MAX_ACTIVE',8,1,32),capacityInt('TALKORA_GUIDED_MAX_PER_SCHOOL',4,1,32))
 const release=admission.acquire(req.auth)
 if(!release)return next(ApiError.rateLimited('The classroom is busy. Please try again with your teacher.'))
 const done=()=>{res.off('finish',done);res.off('close',done);release()}
 res.once('finish',done);res.once('close',done)
 if(res.destroyed){done();return}
 next()
}
