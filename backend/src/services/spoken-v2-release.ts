import { Types } from 'mongoose'
import { createHash } from 'node:crypto'
import { Student } from '../models/Student'
import { CurriculumClass } from '../models/CurriculumClass'
import { Level } from '../models/Level'
import { Lesson } from '../models/Lesson'
import { Progress } from '../models/Progress'
import { ApiError } from '../utils/ApiError'
import { helloPreviewPrompt,helloPreviewPrompts } from '../curriculum/spoken-v2/hello-preview'
import { HELLO_TEACHING_RELEASE,HELLO_TEACHING_EXPERIENCE } from '../curriculum/spoken-v2/teaching-registry'
export const HELLO_RELEASE=HELLO_TEACHING_RELEASE
export const HELLO_EXPERIENCE=HELLO_TEACHING_EXPERIENCE
export function helloReleaseLessonId(levelId:Types.ObjectId){return new Types.ObjectId(createHash('sha256').update(String(levelId)+':'+HELLO_RELEASE).digest('hex').slice(0,24))}
export const HELLO_RELEASE_FILTER={
 status:'active' as const,'settings.experienceId':HELLO_EXPERIENCE,
 'settings.spokenV2Release':HELLO_RELEASE,'settings.narrationRevision':'v2',
 'settings.studentPlayable':true,
}
export async function publishedHelloForStudent(studentId:string,schoolId?:string){
 if(!Types.ObjectId.isValid(studentId))return null
 const student=await Student.findOne({_id:studentId,grade:1,status:'active',...(schoolId?{schoolId}:{})}).select('_id').lean()
 if(!student)return null
 const grade=await CurriculumClass.findOne({grade:1,status:'active'}).select('_id').lean()
 if(!grade)return null
 const level=await Level.findOne({classId:grade._id,number:1,status:'active',availability:'PUBLISHED'}).select('_id').lean()
 if(!level)return null
 const lessons=await Lesson.find({levelId:level._id,...HELLO_RELEASE_FILTER}).select('_id levelId').limit(2).lean()
 if(lessons.length>1)throw ApiError.conflict('Multiple active Hello and Me releases')
 if(!lessons.length)return null
 return {classId:grade._id,levelId:level._id,lessonId:lessons[0]._id}
}
export type HelloRelease=NonNullable<Awaited<ReturnType<typeof publishedHelloForStudent>>>
export async function resolveHelloBookmark(studentId:string,schoolId:string|undefined,lessonId:string){
 if(!Types.ObjectId.isValid(lessonId))return null
 const release=await publishedHelloForStudent(studentId,schoolId)
 if(!release)return null
 const bookmark=await Lesson.exists({_id:lessonId,levelId:release.levelId})
 return bookmark?release:null
}
export async function helloPracticeState(studentId:string,release:HelloRelease){
 const doc=await Progress.findOne({studentId,classId:release.classId}).select('spokenV2HelloPractice').lean()
 const ids=doc?.spokenV2HelloPractice?.practisedSessionIds??[]
 const practisedSessionIds=helloPreviewPrompts.map(p=>p.id).filter(id=>ids.includes(id))
 return {lessonId:String(release.lessonId),experienceId:HELLO_EXPERIENCE,practisedSessionIds,nextSessionId:helloPreviewPrompts.find(p=>!practisedSessionIds.includes(p.id))?.id??null}
}
/** Atomic evidence of a recognized speaking attempt only. No XP, accuracy, mastery, raw transcript, or unlocks. */
export async function recordHelloPractice(studentId:string,release:HelloRelease,sessionId:string){
 if(!helloPreviewPrompt(sessionId))throw ApiError.badRequest('Unknown speaking session')
 await Progress.updateOne({studentId,classId:release.classId},{
  $setOnInsert:{studentId,classId:release.classId,curriculumVersion:'legacy',levels:[],class1Volumes:[],xp:0,stars:0,streak:0},
  $addToSet:{'spokenV2HelloPractice.practisedSessionIds':sessionId},
 },{upsert:true,setDefaultsOnInsert:false})
 return helloPracticeState(studentId,release)
}
