import {Types} from 'mongoose'
import {School} from '../models/School'
import {Student} from '../models/Student'
import {CurriculumClass} from '../models/CurriculumClass'
import {Level} from '../models/Level'
import {Lesson} from '../models/Lesson'
import {GuidedClassroomProgress} from '../models/GuidedClassroomProgress'
import {GuidedSchoolRelease,GuidedStudentConsent} from '../models/GuidedSchoolRelease'
import {GuidedUnitSchoolRelease} from '../models/GuidedUnitSchoolRelease'
import {teacherStudentFilter} from './teacher-student-access.service'
import {schoolReleaseApproved,studentConsentApproved} from './guided-school-release-policy'
import {HELLO_RELEASE_FILTER} from './spoken-v2-release'
import {guidedSteps,GUIDED_LEVEL,GUIDED_REVISION} from '../curriculum/spoken-v2/guided-classroom'
import {coloursSteps,coloursProgressKey} from './colours-guided-progress'
import {COLOURS_LEVEL,coloursDraft} from '../curriculum/spoken-v2/colours-authoring'
import {registeredRubric,registeredLessonWideRubric} from './universal-semantic-answer'
import {ApiError} from '../utils/ApiError'

type Step={id:string;sessionId:string;text:string;targets:readonly string[];listenAfter:boolean;independent:boolean}
type Skill='vocabulary'|'sentence'|'contextual'|'guided-speaking'|'independent-speaking'
type Count={skill:Skill;acknowledged:number;planned:number}
type Scope={schoolId:string;teacherId?:string}
type Unit={levelId:string;title:string;revision:string;steps:readonly Step[];key:(studentId:string)=>string}
const MAX_ROSTER=200
const labels:Record<Skill,string>={vocabulary:'Vocabulary',sentence:'Sentence formation',contextual:'Contextual answers','guided-speaking':'Other guided speaking','independent-speaking':'Independent speaking'}
const advice:Record<Skill,string>={vocabulary:'Review picture words together.',sentence:'Practise short complete English sentences.',contextual:'Ask simple questions about familiar classroom situations.','guided-speaking':'Practise the remaining guided speaking activities.','independent-speaking':'Observe independent speaking without supplying answers.'}
export const guidedInsightsDisclaimer='Acknowledged speaking practice, not a pronunciation score, accuracy rate or mastery determination. Educators must assess mastery separately.'

/** Existing atomic cursor is the only evidence. Narration, help, retry, or an
 * unacknowledged acceptance is not a completed speaking step. */
export function guidedSkillCoverage(lessonId:string,revision:string,steps:readonly Step[],cursor:number){
 if(!Number.isSafeInteger(cursor)||cursor<0||cursor>steps.length)throw Error('Invalid stored guided cursor')
 const map=new Map<Skill,Count>()
 let semanticScopePlanned=0,semanticScopeAcknowledged=0
 const concepts=new Map<string,{concept:string;acknowledged:number;planned:number}>()
 for(const [i,step] of steps.entries()){
  if(!step.listenAfter)continue
  const rubric=registeredRubric(lessonId,revision,step)
  const validationRubric=rubric??registeredLessonWideRubric(lessonId,revision,step)
  if(validationRubric){semanticScopePlanned++;if(i<cursor)semanticScopeAcknowledged++}
  const kind=rubric?.kind
  const skill:Skill=step.independent?'independent-speaking':kind==='vocabulary'||kind==='sentence'||kind==='contextual'?kind:'guided-speaking'
  const row=map.get(skill)||{skill,acknowledged:0,planned:0}
  row.planned++;if(i<cursor)row.acknowledged++
  if(rubric&&!step.independent){const word=concepts.get(rubric.target)||{concept:rubric.target,acknowledged:0,planned:0};word.planned++;if(i<cursor)word.acknowledged++;concepts.set(rubric.target,word)}
  map.set(skill,row)
 }
 const skills=[...map.values()].map(r=>({...r,label:labels[r.skill],status:r.acknowledged===0?'not-recorded':r.acknowledged===r.planned?'evidence-complete':'in-practice'}))
 const pending=skills.find(r=>r.acknowledged<r.planned)
 // Revision recommendations only use previously acknowledged reviewed practice; no inferred weakness or independent answers.
 const revisionTopics=[...new Set(steps.slice(0,cursor).reverse().flatMap(step=>{const rubric=registeredRubric(lessonId,revision,step);return rubric?[rubric.target]:[]}))].slice(0,3)
 const revisionAdvice=revisionTopics.length?' Revisit previously practised concepts: '+revisionTopics.join(', ')+'.': ''
 const sessions=new Map<string,number>()
 for(const [i,step] of steps.entries())sessions.set(step.sessionId,i)
 return {cursor,totalSteps:steps.length,sessionsAcknowledged:[...sessions.values()].filter(i=>i<cursor).length,totalSessions:sessions.size,
  speakingAcknowledged:skills.reduce((n,r)=>n+r.acknowledged,0),speakingPlanned:skills.reduce((n,r)=>n+r.planned,0),complete:cursor===steps.length,semanticScopePlanned,semanticScopeAcknowledged,skills,concepts:[...concepts.values()],
  suggestedPractice:(pending?advice[pending.skill]:'Review independent performance with the educator.')+revisionAdvice,mastery:'not-assessed' as const}
}
async function rosterFilter(scope:Scope){
 if(process.env.TALKORA_GUIDED_INSIGHTS_ENABLED!=='YES')throw ApiError.notFound('Guided insights not enabled')
 if(!Types.ObjectId.isValid(scope.schoolId)||!await School.exists({_id:scope.schoolId,status:'active'}))throw ApiError.forbidden()
 return scope.teacherId?await teacherStudentFilter(scope.schoolId,scope.teacherId):{schoolId:scope.schoolId}
}
/** Reporting never grants student access. Require current published revision,
 * explicit school review and per-student consent, even for single-user pilots.
 * No media provider or student voice route needs to be called to read evidence. */
async function releasedUnits(schoolId:string,now:Date):Promise<Unit[]>{
 const grade=await CurriculumClass.findOne({grade:1,status:'active'}).select('_id').lean()
 if(!grade)return []
 const [helloLevel,coloursLevel]=await Promise.all([1,2].map(number=>Level.findOne({classId:grade._id,number,status:'active',availability:'PUBLISHED'}).select('_id').lean()))
 if(!helloLevel)return []
 const hello=await Lesson.find({levelId:helloLevel._id,...HELLO_RELEASE_FILTER}).select('_id').limit(2).lean()
 if(hello.length!==1)return []
 const units:Unit[]=[]
 const helloGrant=await GuidedSchoolRelease.findById(schoolId).lean()
 if(schoolReleaseApproved(helloGrant,GUIDED_REVISION,process.env.TALKORA_GUIDED_PILOT_REVIEW_HASH||'',now)){
  units.push({levelId:GUIDED_LEVEL,title:'Hello and Me',revision:GUIDED_REVISION,steps:guidedSteps,key:studentId=>[schoolId,studentId,grade._id,hello[0]._id,GUIDED_REVISION].join(':')})
 }
 if(!coloursLevel)return units
 const colours=await Lesson.find({levelId:coloursLevel._id,status:'active','settings.experienceId':COLOURS_LEVEL,'settings.guidedRevision':coloursDraft.revision,'settings.studentPlayable':true}).select('_id').limit(2).lean()
 if(colours.length!==1)return units
 const reviewHash=process.env.TALKORA_COLOURS_REVIEW_HASH||''
 const grant=await GuidedUnitSchoolRelease.findOne({schoolId,lessonId:colours[0]._id,revision:coloursDraft.revision}).lean()
 if(schoolReleaseApproved(grant,coloursDraft.revision,reviewHash,now))units.push({levelId:COLOURS_LEVEL,title:'Colours',revision:coloursDraft.revision,steps:coloursSteps,key:studentId=>coloursProgressKey(schoolId,studentId,String(grade._id),String(colours[0]._id),reviewHash)})
 return units
}
async function readEvidence(scope:Scope,ids:string[]){
 const now=new Date(),units=await releasedUnits(scope.schoolId,now)
 if(!units.length||!ids.length)return []
 const consents=await GuidedStudentConsent.find({schoolId:scope.schoolId,studentId:{$in:ids},revision:{$in:units.map(u=>u.revision)},status:'APPROVED',expiresAt:{$gt:now}}).select('studentId revision status expiresAt').lean()
 const grants=new Set(consents.filter(c=>studentConsentApproved(c,c.revision,now)).map(c=>String(c.studentId)+':'+c.revision))
 const authorized=ids.flatMap(studentId=>units.filter(u=>grants.has(studentId+':'+u.revision)).map(unit=>({studentId,unit,key:unit.key(studentId)})))
 const docs=await GuidedClassroomProgress.find({_id:{$in:authorized.map(r=>r.key)}}).select('_id cursor').lean()
 const cursors=new Map(docs.map(d=>[String(d._id),d.cursor]))
 return authorized.map(({studentId,unit,key})=>({studentId,levelId:unit.levelId,title:unit.title,revision:unit.revision,...guidedSkillCoverage(unit.levelId,unit.revision,unit.steps,cursors.get(key)??0)}))
}
export async function guidedStudentInsights(scope:Scope,studentId:string){
 const filter=await rosterFilter(scope)
 if(!Types.ObjectId.isValid(studentId))throw ApiError.badRequest('Invalid student ID')
 const query={$and:[filter,{_id:studentId,grade:1,status:'active'}]}
 if(!await Student.exists(query))throw ApiError.notFound('Student not found within your scope')
 const rows=await readEvidence(scope,[studentId])
 const fresh=await rosterFilter(scope)
 if(!await Student.exists({$and:[fresh,{_id:studentId,grade:1,status:'active'}]}))throw ApiError.notFound('Student not found within your scope')
 return {scope:'student' as const,units:rows.map(({studentId:_id,...r})=>r),disclaimer:guidedInsightsDisclaimer}
}
export async function guidedCohortInsights(scope:Scope,division?:'A'|'B'|'C'|'D'){
 const filter=await rosterFilter(scope)
 const query={$and:[filter,{grade:1,status:'active',...(division?{division}:{})}]}
 const roster=await Student.find(query).select('_id').sort({_id:1}).limit(MAX_ROSTER+1).lean()
 const ids=roster.slice(0,MAX_ROSTER).map(s=>String(s._id))
 const rows=await readEvidence(scope,ids)
 const fresh=await rosterFilter(scope)
 const visible=await Student.countDocuments({$and:[fresh,{_id:{$in:ids},grade:1,status:'active',...(division?{division}:{})}]})
 if(visible!==ids.length)throw ApiError.conflict('Roster changed; refresh the report')
 const groups=new Map<string,typeof rows>()
 for(const row of rows){const key=row.levelId;const group=groups.get(key)||[];group.push(row);groups.set(key,group)}
 const units=[...groups.values()].map(group=>{
  const first=group[0],skills=new Map<Skill,Count>()
  for(const r of group)for(const s of r.skills){
   const row=skills.get(s.skill)||{skill:s.skill,acknowledged:0,planned:0}
   row.acknowledged+=s.acknowledged;row.planned+=s.planned;skills.set(s.skill,row)
  }
  return {levelId:first.levelId,title:first.title,revision:first.revision,participants:group.length,started:group.filter(r=>r.cursor>0).length,completed:group.filter(r=>r.complete).length,
   speakingAcknowledged:group.reduce((n,r)=>n+r.speakingAcknowledged,0),speakingPlanned:group.reduce((n,r)=>n+r.speakingPlanned,0),semanticScopePlanned:group.reduce((n,r)=>n+r.semanticScopePlanned,0),semanticScopeAcknowledged:group.reduce((n,r)=>n+r.semanticScopeAcknowledged,0),skills:[...skills.values()].map(s=>({...s,label:labels[s.skill]}))}
 })
 return {scope:'cohort' as const,rosterSample:ids.length,truncated:roster.length>MAX_ROSTER,units,disclaimer:guidedInsightsDisclaimer}
}

