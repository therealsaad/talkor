import {Student} from '../models/Student'
import {Progress} from '../models/Progress'
import {GuidedClassroomProgress} from '../models/GuidedClassroomProgress'
import {GUIDED_REVISION,guidedSteps} from '../curriculum/spoken-v2/guided-classroom'
import {coloursStudentAccess} from './colours-guided-progress'
import type {HelloRelease} from './spoken-v2-release'
import {ApiError} from '../utils/ApiError'

/** Derive progression from existing durable evidence. Never write legacy mastery,
 * grant consent, publish content, or infer completion from a UI flag. */
export async function spokenClass1Journey(studentId:string,hello:HelloRelease,schoolId?:string){
 const school=schoolId??String((await Student.findOne({_id:studentId,grade:1,status:'active'}).select('schoolId').lean())?.schoolId??'')
 if(!school)return {helloComplete:false,colours:null}
 const [prior,legacy]=await Promise.all([
  GuidedClassroomProgress.findById([school,studentId,hello.classId,hello.lessonId,GUIDED_REVISION].join(':')).lean(),
  Progress.exists({studentId,classId:hello.classId,levels:{$elemMatch:{levelId:hello.levelId,status:'completed'}}})
 ])
 const helloComplete=prior?.cursor===guidedSteps.length||!!legacy
 if(!helloComplete)return {helloComplete,colours:null}
 try{
  const access=await coloursStudentAccess({id:studentId,role:'STUDENT',schoolId:school})
  return {helloComplete,colours:{levelId:access.levelId,lessonId:access.lessonId,cursor:access.cursor,total:access.state.total,complete:access.state.step===null}}
 }catch(error){
  if(error instanceof ApiError&&[403,503].includes(error.statusCode))return {helloComplete,colours:null}
  throw error
 }
}
