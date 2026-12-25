import {draftPracticeUnit,draftPracticeRows} from '../curriculum/spoken-v2/universal-draft-practice'
import {GRADE_ROADMAP} from '../curriculum/roadmap'
import {spokenCatalog} from '../curriculum/spoken-v2/contract'
import {spokenTeachingRegistry} from '../curriculum/spoken-v2/teaching-registry'
import {GUIDED_LEVEL,GUIDED_REVISION,guidedSteps} from '../curriculum/spoken-v2/guided-classroom'
import {COLOURS_LEVEL,coloursDraft} from '../curriculum/spoken-v2/colours-authoring'
import {coloursSteps} from './colours-guided-progress'
import {reviewedStaffSemanticScopes} from './class2-semantic-staff'
import {likesId,likesPrompts,LIKES_SEMANTIC_REVISION} from '../curriculum/spoken-v2/likes'
import {registeredRubric,registeredLessonWideRubric} from './universal-semantic-answer'

/** Static code inventory only. Planned catalog entries are not proof of published
 * lessons. Explicit adapters, not title/name similarity, establish identity. */
export function semanticCurriculumReadiness(){
 const guided=[
  {address:'g01-l01',levelId:GUIDED_LEVEL,revision:GUIDED_REVISION,steps:guidedSteps},
  {address:'g01-l02',levelId:COLOURS_LEVEL,revision:coloursDraft.revision,steps:coloursSteps},
 ]
 const levels=GRADE_ROADMAP.filter(r=>r.grade!==0).map(r=>{
  const draftSteps=draftPracticeUnit(r.id).length
  const unit=guided.find(u=>u.address===r.id)
  const staff=!unit?spokenTeachingRegistry.getUnit('spoken-v2-'+r.id):undefined
  const staffSteps=staff?.levelId===likesId
   ? likesPrompts.filter(p=>registeredLessonWideRubric(likesId,LIKES_SEMANTIC_REVISION,{id:p.id,text:p.question,targets:p.words,listenAfter:true,independent:p.independent}))
   : staff?reviewedStaffSemanticScopes(staff.levelId):[]
  const eligible=unit?.steps.filter(s=>s.listenAfter&&!s.independent)??[]
  const allSpeaking=unit?.steps.filter(s=>s.listenAfter)??[]
  const modelScopes=unit?allSpeaking.filter(s=>registeredRubric(unit.levelId,unit.revision,s)||registeredLessonWideRubric(unit.levelId,unit.revision,s)).length:0
  const covered=unit?eligible.filter(s=>registeredRubric(unit.levelId,unit.revision,s)).length:0
  return {address:r.id,grade:r.grade,level:r.level,roadmapTitle:r.title,
   guidedLevelId:unit?.levelId??staff?.levelId??null,revision:unit?.revision??(staffSteps.length?staff?.publishedRevision??null:null),
   status:unit?'GUIDED_ADAPTER':staff?'STAFF_PREVIEW':'NO_GUIDED_ADAPTER',
   guidedSpeakingSteps:eligible.length,totalSpeakingSteps:allSpeaking.length,modelSupportedSpeakingSteps:modelScopes,localOnlySpeakingSteps:allSpeaking.length-modelScopes,lessonWideSemanticSteps:unit?.steps.filter(s=>!!registeredLessonWideRubric(unit.levelId,unit.revision,s)).length??0,independentSpeakingSteps:unit?.steps.filter(s=>s.listenAfter&&s.independent).length??0,staffSemanticSteps:staffSteps.length,registeredSemanticSteps:covered+staffSteps.length,
   draftPracticeSteps:draftSteps,draftStatus:draftSteps?'ORIGINAL_STAFF_REHEARSAL_NOT_REVIEWED':null,
   studentReleaseCertified:false as const,
   remaining:unit?['Verify live Qwen rubric suite','Verify reviewed narration and live voice','Confirm school review and individual consent','Exercise authenticated journey and signed progress']:staffSteps.length?['Verify staff-only Qwen evaluation','Educator and consent review before any student semantic integration']:['Author and review the level','Register a scoped guided adapter and semantic rubrics','Complete live release acceptance']}
 })
 return {roadmapAddresses:GRADE_ROADMAP.length,kgExcluded:GRADE_ROADMAP.length-levels.length,
  spokenCatalogPlanningEntries:spokenCatalog.levels.length,nonKgAddresses:levels.length,
  guidedAdapters:levels.filter(r=>r.status==='GUIDED_ADAPTER').length,
  staffSemanticAdapters:levels.filter(r=>r.status==='STAFF_PREVIEW'&&r.registeredSemanticSteps>0).length,
  draftPracticeAdapters:levels.filter(r=>r.draftPracticeSteps>0).length,draftPracticeSteps:draftPracticeRows.length,
  universalPracticeCoverage:levels.filter(r=>r.draftPracticeSteps>0||r.modelSupportedSpeakingSteps>0||r.staffSemanticSteps>0).length,
  studentReleaseCertified:false as const,levels}
}


