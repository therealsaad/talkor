import {GRADE_ROADMAP} from '../curriculum/roadmap'
import {spokenCatalog} from '../curriculum/spoken-v2/contract'
import {spokenTeachingRegistry} from '../curriculum/spoken-v2/teaching-registry'
import {GUIDED_LEVEL,GUIDED_REVISION,guidedSteps} from '../curriculum/spoken-v2/guided-classroom'
import {COLOURS_LEVEL,coloursDraft} from '../curriculum/spoken-v2/colours-authoring'
import {coloursSteps} from './colours-guided-progress'
import {registeredRubric} from './universal-semantic-answer'

/** Static code inventory only. Planned catalog entries are not proof of published
 * lessons. Explicit adapters, not title/name similarity, establish identity. */
export function semanticCurriculumReadiness(){
 const guided=[
  {address:'g01-l01',levelId:GUIDED_LEVEL,revision:GUIDED_REVISION,steps:guidedSteps},
  {address:'g01-l02',levelId:COLOURS_LEVEL,revision:coloursDraft.revision,steps:coloursSteps},
 ]
 const levels=GRADE_ROADMAP.filter(r=>r.grade!==0).map(r=>{
  const unit=guided.find(u=>u.address===r.id)
  const staff=r.id==='g02-l01'?spokenTeachingRegistry.getUnit('spoken-v2-g02-l01'):undefined
  const eligible=unit?.steps.filter(s=>s.listenAfter&&!s.independent)??[]
  const covered=unit?eligible.filter(s=>registeredRubric(unit.levelId,unit.revision,s)).length:0
  return {address:r.id,grade:r.grade,level:r.level,roadmapTitle:r.title,
   guidedLevelId:unit?.levelId??staff?.levelId??null,revision:unit?.revision??null,
   status:unit?'GUIDED_ADAPTER':staff?'STAFF_PREVIEW':'NO_GUIDED_ADAPTER',
   guidedSpeakingSteps:eligible.length,registeredSemanticSteps:covered,
   studentReleaseCertified:false as const,
   remaining:unit?['Verify live Qwen rubric suite','Verify reviewed narration and live voice','Confirm school review and individual consent','Exercise authenticated journey and signed progress']:['Author and review the level','Register a scoped guided adapter and semantic rubrics','Complete live release acceptance']}
 })
 return {roadmapAddresses:GRADE_ROADMAP.length,kgExcluded:GRADE_ROADMAP.length-levels.length,
  spokenCatalogPlanningEntries:spokenCatalog.levels.length,nonKgAddresses:levels.length,
  guidedAdapters:levels.filter(r=>r.status==='GUIDED_ADAPTER').length,
  studentReleaseCertified:false as const,levels}
}
