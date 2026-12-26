import {Types} from 'mongoose'
import {Teacher} from '../models/Teacher'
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
import {GuidedLearningMemory} from '../models/GuidedLearningMemory'
import {memoryOwner,memoryScopeKey} from './guided-learning-memory'
import {adaptiveMemoryRubric,adaptiveLearningEnabled} from './adaptive-learning'
import {ApiError} from '../utils/ApiError'

type Step={id:string;sessionId:string;text:string;targets:readonly string[];listenAfter:boolean;independent:boolean}
type Skill='vocabulary'|'sentence'|'contextual'|'guided-speaking'|'independent-speaking'
type Count={skill:Skill;acknowledged:number;planned:number}
type Scope={schoolId:string;teacherId?:string}
type Unit={levelId:string;title:string;revision:string;reviewHash:string;grant:{_id:unknown;updatedAt:Date};steps:readonly Step[];key:(studentId:string)=>string}
type Consent={_id:unknown;studentId:unknown;revision:string;status:string;expiresAt:Date;updatedAt:Date;learningMemoryApproved?:unknown;learningInsightsApproved?:unknown;learningInsightsReview?:unknown;learningInsightsRevokedAt?:unknown}
type RevisionSummary={recordedItems:number;dueCount:number;reviewedItems:number;nextDueAt:string|null;recommendation:string}
export const dashboardEnabled=()=>process.env.TALKORA_GUIDED_DASHBOARD_ENABLED==='YES'
export function reportingApproved(consent:Consent|undefined,revision:string,now:Date){
 if(!consent||!studentConsentApproved(consent,revision,now)||consent.learningInsightsApproved===false||consent.learningInsightsRevokedAt)return false
 if(consent.learningInsightsApproved===true)return typeof consent.learningInsightsReview==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:-]{7,119}$/.test(consent.learningInsightsReview)
 return !dashboardEnabled()
}
const consentKey=(c:Consent)=>String(c.studentId)+':'+c.revision
const consentVersion=(c:Consent)=>JSON.stringify([String(c._id),c.updatedAt,c.expiresAt,c.status,c.learningInsightsApproved,c.learningInsightsReview,c.learningInsightsRevokedAt,c.learningMemoryApproved])
const unitVersion=(u:Unit)=>JSON.stringify([u.levelId,u.revision,u.reviewHash,String(u.grant._id),u.grant.updatedAt])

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
 const revisionTopics=[...new Set(steps.slice(0,cursor).reverse().flatMap(step=>{const rubric=registeredRubric(lessonId,revision,step);return rubric&&!step.independent?[rubric.target]:[]}))].slice(0,3)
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
 if(!scope.teacherId)return {schoolId:scope.schoolId}
 const filter=await teacherStudentFilter(scope.schoolId,scope.teacherId)
 if(!dashboardEnabled())return filter
 // Phase 11 requires current grade/section/division assignment as well as
 // direct roster ownership, even for older teacher records.
 const teacher=await Teacher.findOne({_id:scope.teacherId,schoolId:scope.schoolId,status:'active',teacherScope:'SCHOOL'}).select('assignedClasses assignedClassId assignedGrade').lean()
 if(!teacher)throw ApiError.forbidden('Teacher account is not available for guided reporting')
 const assignments=teacher.assignedClasses?.length?teacher.assignedClasses:teacher.assignedClassId&&teacher.assignedGrade===1?[{grade:1,sectionName:undefined,division:undefined}]:[]
 const classScopes=assignments.filter(a=>a.grade===1).map(a=>({grade:1,...(a.sectionName?{className:a.sectionName}:{}),...(a.division?{division:a.division}:{})}))
 if(!classScopes.length)throw ApiError.forbidden('Class 1 is not assigned to this teacher')
 return {$and:[filter,{$or:classScopes}]}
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
 if(helloGrant&&schoolReleaseApproved(helloGrant,GUIDED_REVISION,process.env.TALKORA_GUIDED_PILOT_REVIEW_HASH||'',now)){
  units.push({levelId:GUIDED_LEVEL,title:'Hello and Me',revision:GUIDED_REVISION,reviewHash:process.env.TALKORA_GUIDED_PILOT_REVIEW_HASH||'',grant:helloGrant,steps:guidedSteps,key:studentId=>[schoolId,studentId,grade._id,hello[0]._id,GUIDED_REVISION].join(':')})
 }
 if(!coloursLevel)return units
 const colours=await Lesson.find({levelId:coloursLevel._id,status:'active','settings.experienceId':COLOURS_LEVEL,'settings.guidedRevision':coloursDraft.revision,'settings.studentPlayable':true}).select('_id').limit(2).lean()
 if(colours.length!==1)return units
 const reviewHash=process.env.TALKORA_COLOURS_REVIEW_HASH||''
 const grant=await GuidedUnitSchoolRelease.findOne({schoolId,lessonId:colours[0]._id,revision:coloursDraft.revision}).lean()
 if(grant&&schoolReleaseApproved(grant,coloursDraft.revision,reviewHash,now))units.push({levelId:COLOURS_LEVEL,title:'Colours',revision:coloursDraft.revision,reviewHash,grant,steps:coloursSteps,key:studentId=>coloursProgressKey(schoolId,studentId,String(grade._id),String(colours[0]._id),reviewHash)})
 return units
}
async function currentConsents(scope:Scope,ids:string[],units:Unit[],now:Date){
 const consents=await GuidedStudentConsent.find({schoolId:scope.schoolId,studentId:{$in:ids},revision:{$in:units.map(u=>u.revision)},status:'APPROVED',expiresAt:{$gt:now}}).select('studentId revision status expiresAt updatedAt learningMemoryApproved learningInsightsApproved learningInsightsReview learningInsightsRevokedAt').lean()
 return new Map(consents.filter(c=>reportingApproved(c,c.revision,now)).map(c=>[consentKey(c),c]))
}
async function readEvidence(scope:Scope,ids:string[]){
 const now=new Date(),units=await releasedUnits(scope.schoolId,now)
 if(!units.length||!ids.length)return []
 const grants=await currentConsents(scope,ids,units,now)
 const authorized=ids.flatMap(studentId=>units.flatMap(unit=>{
  const consent=grants.get(studentId+':'+unit.revision)
  return consent?[{studentId,unit,consent,key:unit.key(studentId)}]:[]
 }))
 const docs=await GuidedClassroomProgress.find({_id:{$in:authorized.map(r=>r.key)}}).select('_id cursor').lean()
 const cursors=new Map(docs.map(d=>[String(d._id),d.cursor]))
 // Memory is a separate opt-in. Bind to the same exact revision, owner, consent
 // version and school-grant version as the student revision route.
 const memoryScopes=dashboardEnabled()&&adaptiveLearningEnabled()?authorized.flatMap(r=>r.consent.learningMemoryApproved===true&&r.consent.updatedAt&&r.unit.grant.updatedAt?[{
  key:memoryScopeKey(r.key,r.unit.levelId,r.unit.reviewHash,r.consent,r.unit.grant),
  owner:memoryOwner({id:r.studentId,schoolId:scope.schoolId,role:'STUDENT'}),r
 }]:[]):[]
 const memoryRows=memoryScopes.length?await GuidedLearningMemory.find({scope:{$in:memoryScopes.map(m=>m.key)},expiresAt:{$gt:now}}).select('owner scope stepId reviews dueAt expiresAt').lean():[]
 const revisionByKey=new Map<string,RevisionSummary&{validUntil:number}>()
 const rowsByScope=new Map<string,typeof memoryRows>()
 for(const row of memoryRows){const rows=rowsByScope.get(row.scope)||[];rows.push(row);rowsByScope.set(row.scope,rows)}
 for(const m of memoryScopes){
  const acknowledged=new Set(m.r.unit.steps.slice(0,cursors.get(m.r.key)??0).filter(step=>adaptiveMemoryRubric(m.r.unit.levelId,m.r.unit.revision,step)).map(step=>step.id))
  const seen=new Set<string>(),valid=(rowsByScope.get(m.key)||[]).filter(row=>{
   if(row.scope!==m.key||row.owner!==m.owner||!acknowledged.has(row.stepId)||seen.has(row.stepId)||!Number.isSafeInteger(row.reviews)||row.reviews<0||row.reviews>5||!(row.dueAt instanceof Date)||!Number.isFinite(row.dueAt.getTime()))return false
   seen.add(row.stepId);return true
  })
  const dueCount=valid.filter(row=>row.dueAt<=now).length
  const next=valid.filter(row=>row.dueAt>now&&row.dueAt<row.expiresAt).map(row=>row.dueAt.getTime()).sort((a,b)=>a-b)[0]
  revisionByKey.set(m.r.key,{validUntil:Math.min(...valid.map(row=>row.expiresAt.getTime())),recordedItems:valid.length,dueCount,reviewedItems:valid.filter(row=>row.reviews>0).length,nextDueAt:next===undefined?null:new Date(next).toISOString(),recommendation:dueCount?'Guide a short review of previously practised English prompts.':next!==undefined?'Return when the next spaced review is due.':valid.length?'No review is scheduled before memory expiry.':'No recorded revision prompts yet.'})
 }
 // Recheck current release and both consent purposes after evidence reads.
 // Never disclose a snapshot authorized only by an expired/revoked grant.
 const freshNow=new Date(),freshUnits=await releasedUnits(scope.schoolId,freshNow),fresh=await currentConsents(scope,ids,freshUnits,freshNow)
 return authorized.flatMap(({studentId,unit,consent,key})=>{
  const still=fresh.get(studentId+':'+unit.revision)
  if(!still||consentVersion(still)!==consentVersion(consent)||!freshUnits.some(u=>unitVersion(u)===unitVersion(unit)))return []
  const summary=revisionByKey.get(key)
  const revisionSummary=summary&&summary.validUntil>freshNow.getTime()?((({validUntil:_,...rest})=>rest)(summary)):undefined
  return [{studentId,levelId:unit.levelId,title:unit.title,revision:unit.revision,...guidedSkillCoverage(unit.levelId,unit.revision,unit.steps,cursors.get(key)??0),...(revisionSummary?{revisionSummary}:{})}]
 })
}
export async function guidedStudentInsights(scope:Scope,studentId:string){
 const filter=await rosterFilter(scope)
 if(!Types.ObjectId.isValid(studentId))throw ApiError.badRequest('Invalid student ID')
 const query={$and:[filter,{_id:studentId,grade:1,status:'active'}]}
 if(!await Student.exists(query))throw ApiError.notFound('Student not found within your scope')
 const rows=await readEvidence(scope,[studentId])
 const fresh=await rosterFilter(scope)
 if(!await Student.exists({$and:[fresh,{_id:studentId,grade:1,status:'active'}]}))throw ApiError.notFound('Student not found within your scope')
 return {scope:'student' as const,dashboardEnabled:dashboardEnabled(),units:rows.map(({studentId:_id,...r})=>r),disclaimer:guidedInsightsDisclaimer}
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
   sessionsAcknowledged:group.reduce((n,r)=>n+r.sessionsAcknowledged,0),totalSessions:group.reduce((n,r)=>n+r.totalSessions,0),
   ...(dashboardEnabled()?{revisionSummary:{participants:group.filter(r=>r.revisionSummary).length,recordedItems:group.reduce((n,r)=>n+(r.revisionSummary?.recordedItems??0),0),dueCount:group.reduce((n,r)=>n+(r.revisionSummary?.dueCount??0),0),reviewedItems:group.reduce((n,r)=>n+(r.revisionSummary?.reviewedItems??0),0)}}:{}),
   speakingAcknowledged:group.reduce((n,r)=>n+r.speakingAcknowledged,0),speakingPlanned:group.reduce((n,r)=>n+r.speakingPlanned,0),semanticScopePlanned:group.reduce((n,r)=>n+r.semanticScopePlanned,0),semanticScopeAcknowledged:group.reduce((n,r)=>n+r.semanticScopeAcknowledged,0),skills:[...skills.values()].map(s=>({...s,label:labels[s.skill]}))}
 })
 return {scope:'cohort' as const,dashboardEnabled:dashboardEnabled(),rosterSample:ids.length,truncated:roster.length>MAX_ROSTER,units,disclaimer:guidedInsightsDisclaimer}
}


const consentUnits=[{unit:'hello',title:'Hello and Me',revision:GUIDED_REVISION},{unit:'colours',title:'Colours',revision:coloursDraft.revision}] as const
async function adminConsentScope(scope:Scope,studentId:string){
 if(scope.teacherId||!dashboardEnabled())throw ApiError.forbidden('School administration controls unavailable')
 await rosterFilter(scope)
 if(!Types.ObjectId.isValid(studentId))throw ApiError.badRequest('Invalid student ID')
 if(!await Student.exists({_id:studentId,schoolId:scope.schoolId,grade:1,status:'active'}))throw ApiError.notFound('Student not found within your scope')
}
export async function guidedConsentStatus(scope:Scope,studentId:string){
 await adminConsentScope(scope,studentId)
 const now=new Date(),records=await GuidedStudentConsent.find({schoolId:scope.schoolId,studentId,revision:{$in:consentUnits.map(u=>u.revision)}}).lean()
 await adminConsentScope(scope,studentId)
 return {units:consentUnits.map(unit=>{
  const c=records.find(r=>r.revision===unit.revision),active=studentConsentApproved(c,unit.revision,now)
  return {unit:unit.unit,title:unit.title,voice:active,reporting:reportingApproved(c,unit.revision,now),memory:active&&c?.learningMemoryApproved===true,expiresAt:active?c!.expiresAt.toISOString():null,
   reportingRevoked:!!c?.learningInsightsRevokedAt||c?.learningInsightsApproved===false}
 })}
}
/** Revocation only. The deployment operator records independently verified
 * consent. Reporting revocation deliberately does not rotate the learning
 * memory scope or touch the voice consent/progress. */
export async function revokeGuidedConsent(scope:Scope,studentId:string,body:unknown){
 await adminConsentScope(scope,studentId)
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==2||!('unit' in body)||!('kind' in body))throw ApiError.badRequest('Choose a lesson and consent purpose')
 const unit=consentUnits.find(u=>u.unit===body.unit)
 if(!unit||(body.kind!=='reporting'&&body.kind!=='memory'))throw ApiError.badRequest('Invalid lesson or consent purpose')
 const filter={schoolId:scope.schoolId,studentId,revision:unit.revision}
 if(body.kind==='reporting'){
  // An explicit denial also blocks legacy reports if Phase 11 is disabled.
  await GuidedStudentConsent.updateOne(filter,{$set:{learningInsightsApproved:false,learningInsightsRevokedAt:new Date()},$unset:{learningInsightsReview:1}},{timestamps:false})
 }else{
  // Rotate memory scope only when the memory purpose changes; expired rows
  // remain subject to the existing TTL and student deletion endpoint.
  await GuidedStudentConsent.updateOne({...filter,learningMemoryApproved:true},{$set:{learningMemoryApproved:false}})
 }
 return guidedConsentStatus(scope,studentId)
}
