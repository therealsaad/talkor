import { getTeacherPortalContext } from './teacher-portal.service'
import { likesId } from '../curriculum/spoken-v2/likes'
import { spokenTeachingRegistry, HELLO_TEACHING_EXPERIENCE, type TeachingSession } from '../curriculum/spoken-v2/teaching-registry'
import { ApiError } from '../utils/ApiError'
import { publishedHelloForStudent, recordHelloPractice, type HelloRelease } from './spoken-v2-release'

type Actor={id:string;schoolId?:string;role:string}
type Practice=Awaited<ReturnType<typeof recordHelloPractice>>
type ReleaseAdapter={
 authorize:(id:string,schoolId?:string)=>Promise<HelloRelease|null>
 record:(id:string,release:HelloRelease,sessionId:string)=>Promise<Practice>
}
const releases:Readonly<Partial<Record<string,ReleaseAdapter>>>=Object.freeze({
 [HELLO_TEACHING_EXPERIENCE]:{authorize:publishedHelloForStudent,record:recordHelloPractice},
})

export type TeachingAccess=
 | {audience:'staff';session:TeachingSession}
 | {audience:'published';session:TeachingSession;actor:Actor;release:HelloRelease;adapter:ReleaseAdapter}

/** Authorization uses the server registry plus the current student/school release;
 * no session prefix, browser curriculum payload or catalog entry grants access. */
export async function resolveTeachingAccess(session:TeachingSession,actor:Actor|undefined):Promise<TeachingAccess>{
 if(spokenTeachingRegistry.getSession(session.prompt.id)!==session)throw ApiError.forbidden('Speaking lesson is not published for your class')
 if(session.unit.levelId===likesId && actor?.role==='TEACHER'){
  if(!actor.schoolId || !(await getTeacherPortalContext(actor.schoolId,actor.id)).classrooms.some(c=>c.grade===4))throw ApiError.forbidden()
 }
 if(actor?.role==='TEACHER'||actor?.role==='SCHOOL_ADMIN')return {audience:'staff',session}
 if(actor?.role!=='STUDENT')throw ApiError.forbidden('Speaking practice requires authentication')
 const adapter=releases[session.unit.levelId]
 const release=adapter?await adapter.authorize(actor.id,actor.schoolId):null
 if(!adapter||!release)throw ApiError.forbidden('Speaking lesson is not published for your class')
 return {audience:'published',session,actor,release,adapter}
}
export async function hasPublishedTeachingAccess(actor:Actor){
 if(actor.role!=='STUDENT')return false
 for(const unit of spokenTeachingRegistry.units){
  const adapter=releases[unit.levelId]
  if(adapter&&await adapter.authorize(actor.id,actor.schoolId))return true
 }
 return false
}

/** Recheck publication and identity after provider work; never write staff practice. */
export async function recordTeachingPractice(access:TeachingAccess):Promise<Practice|undefined>{
 if(access.audience!=='published')return undefined
 const {adapter,actor,session,release}=access
 const current=await adapter.authorize(actor.id,actor.schoolId)
 if(!current||String(current.classId)!==String(release.classId)||String(current.levelId)!==String(release.levelId)||String(current.lessonId)!==String(release.lessonId))throw ApiError.forbidden('Lesson is no longer published')
 return adapter.record(actor.id,current,session.prompt.id)
}
