import {draftPracticeRows,draftPracticeEnabled,DRAFT_REVISION} from '../curriculum/spoken-v2/universal-draft-practice'
import {GUIDED_LEVEL,GUIDED_REVISION,guidedSteps} from '../curriculum/spoken-v2/guided-classroom'

import {coloursDraft,COLOURS_LEVEL} from '../curriculum/spoken-v2/colours-authoring'
import {spokenTeachingRegistry} from '../curriculum/spoken-v2/teaching-registry'
import {reviewedStaffSemanticScopes,reviewedStaffSemanticFlag} from './class2-semantic-staff'

export const TEACHER_CONTRACT_VERSION='teacher-turn-v2' as const
export type TeacherIntent='conversation'|'accepted'|'encouragement'|'social'
export type TeacherLocale='en'|'hi'|'mr'
export type TeacherTurnV2={version:typeof TEACHER_CONTRACT_VERSION;lessonId:string;revision:string;stepId:string;utterance:string;locale:TeacherLocale;intent:TeacherIntent}
type StepSpec=Readonly<{id:string;independent:boolean}>
export type TeacherCurriculumSpec=Readonly<{lessonId:string;revision:string;steps:readonly StepSpec[];restrictedStaff?:boolean}>
export function createTeacherCurriculumRegistry(specs:readonly TeacherCurriculumSpec[]){
 const registered=new Map<string,TeacherCurriculumSpec>()
 for(const spec of specs){
  if(!/^spoken-v2-g(?:0[1-9]|10)-l(?:0[1-9]|[1-9][0-9])$/.test(spec.lessonId)||! /^[a-z0-9][a-z0-9-]{0,63}$/.test(spec.revision)||registered.has(spec.lessonId)||!spec.steps.length)throw Error('Invalid teacher adapter')
  const ids=new Set<string>()
  const steps=spec.steps.map(step=>{
   if(!step.id.startsWith(spec.lessonId+'-')||step.id.length>100||ids.has(step.id))throw Error('Invalid speaking step')
   ids.add(step.id)
   return Object.freeze({id:step.id,independent:step.independent})
  })
  registered.set(spec.lessonId,Object.freeze({lessonId:spec.lessonId,revision:spec.revision,steps:Object.freeze(steps),...(spec.restrictedStaff?{restrictedStaff:true}:{})}))
 }
 return Object.freeze({get:(lessonId:string)=>registered.get(lessonId)})
}
// Future lessons must have their own reviewed manifest and explicit registration
// in both repositories. A catalog entry is not a student release.
const reviewedStaffSpecs=spokenTeachingRegistry.units.filter(unit=>unit.levelId!==GUIDED_LEVEL&&unit.levelId!==COLOURS_LEVEL).map(unit=>({
 lessonId:unit.levelId,revision:unit.publishedRevision,restrictedStaff:true,
 steps:reviewedStaffSemanticScopes(unit.levelId).map(r=>({id:r.stepId,independent:false}))
})).filter(spec=>spec.steps.length>0)
const draftStaffSpecs=[...new Set(draftPracticeRows.map(r=>r.lessonId))].map(lessonId=>({lessonId,revision:DRAFT_REVISION,restrictedStaff:true,steps:draftPracticeRows.filter(r=>r.lessonId===lessonId).map(r=>({id:r.stepId,independent:false}))}))
export const teacherCurricula=createTeacherCurriculumRegistry([{
 lessonId:GUIDED_LEVEL,revision:GUIDED_REVISION,steps:guidedSteps.filter(s=>s.listenAfter).map(s=>({id:s.id,independent:s.independent}))
},{lessonId:COLOURS_LEVEL,revision:coloursDraft.revision,steps:coloursDraft.sessions.flatMap(s=>s.turns.filter(t=>t.listenAfter).map(t=>({id:t.id,independent:s.independent||s.recall}))) },...reviewedStaffSpecs,...draftStaffSpecs])
const socialWords=new Set(['Assalamualaikum','Hello','Good morning','Good afternoon','Good evening','Namaste','Namaskar','How are you','Thank you','Goodbye'])
const observations=new Set(['The learner completed the speaking task.','The learner made a speaking attempt.'])
export function buildTeacherTurnV2(input:{lessonId:string;revision:string;stepId:string;utterance:string;locale:TeacherLocale;intent:TeacherIntent}):TeacherTurnV2|null{
 const adapter=teacherCurricula.get(input.lessonId),step=adapter?.steps.find(s=>s.id===input.stepId)
 if(!adapter||adapter.revision!==input.revision||!step||!input.utterance.trim()||input.utterance.length>240||!['en','hi','mr'].includes(input.locale))return null
 if(!['conversation','accepted','encouragement','social'].includes(input.intent))return null
 if(adapter.restrictedStaff&&(input.intent!=='encouragement'||(adapter.revision===DRAFT_REVISION?!draftPracticeEnabled():process.env[reviewedStaffSemanticFlag(input.lessonId)]!=='true')))return null
 // Colours is categorical by default; the optional social scope accepts only
 // canonical greetings, never free learner conversation or accepted answers.
 if(input.lessonId===COLOURS_LEVEL&&input.intent!=='encouragement'&&!(input.intent==='social'&&process.env.TALKORA_COLOURS_SOCIAL_ENABLED==='true'))return null
 if(step.independent&&input.intent!=='social'&&input.intent!=='encouragement')return null
 if(input.intent==='social'&&!socialWords.has(input.utterance))return null
 if(input.intent==='encouragement'&&!observations.has(input.utterance))return null
 return {version:TEACHER_CONTRACT_VERSION,lessonId:input.lessonId,revision:input.revision,stepId:input.stepId,utterance:input.utterance,locale:input.locale,intent:input.intent}
}
export function unwrapTeacherReply(value:unknown):{reply:string}|null{
 if(!value||typeof value!=='object'||Object.keys(value).length!==2||!('version' in value)||value.version!==TEACHER_CONTRACT_VERSION||!('reply' in value)||typeof value.reply!=='string')return null
 return {reply:value.reply}
}
