import { directionsId, directionsPrompts } from './directions'
import { retellingId, retellingPrompts } from './retelling'
import { marketId, marketPrompts } from './market'
import { likesId, likesPrompts } from './likes'
import { toysId, toyPrompts } from './toys-and-play'
import { homeId, homePrompts } from './my-home'
import { greetingsId, greetingsPrompts } from './greetings'
import { findSpokenLevel, sessionBlueprint } from './contract'
import { helloPreviewPrompts } from './hello-preview'
import { activeHelloNarration, HELLO_NARRATION_REVISION, HELLO_NARRATION_TEMPO } from './hello-narration'
import { buildSpokenNarration, type FixedNarrationLine } from './fixed-narration-manifest'
import type { TeachingPrompt, PreviewLocale } from './teaching-feedback'

export const HELLO_TEACHING_EXPERIENCE='spoken-v2-g01-l01'
export const HELLO_TEACHING_RELEASE='spoken-v2-g01-l01-r1'

export type TeachingUnitSpec=Readonly<{
 levelId:string;releaseId:string;publishedRevision:string;publishedTempo:number
 prompts:readonly TeachingPrompt[]
 staffNarration?:()=>readonly FixedNarrationLine[]
}>
export type TeachingUnit=Readonly<{
 levelId:string;releaseId:string;grade:number;level:number;publishedRevision:string
 prompts:readonly TeachingPrompt[]
 publishedNarration:readonly FixedNarrationLine[]
 staffNarration?:()=>readonly FixedNarrationLine[]
}>
export type TeachingSession=Readonly<{unit:TeachingUnit;prompt:TeachingPrompt}>
export type TeachingAudience='staff'|'published'

/** Registration is an explicit code/review decision, not a catalog or browser lookup. */
export function createSpokenTeachingRegistry(specs:readonly TeachingUnitSpec[]){
 const units=new Map<string,TeachingUnit>()
 const sessions=new Map<string,TeachingSession>()
 for(const spec of specs){
  const level=findSpokenLevel(spec.levelId),blueprint=sessionBlueprint(spec.levelId)
  if(!level||level.grade<1||level.grade>10||!blueprint||units.has(spec.levelId)||!spec.releaseId.startsWith(spec.levelId+'-r')||!/^r[1-9][0-9]*$/.test(spec.releaseId.slice(spec.levelId.length+1)))throw Error('Invalid teaching unit')
  if(spec.prompts.length!==blueprint.length)throw Error('Incomplete teaching unit')
  const prompts=Object.freeze(spec.prompts.map((p,i)=>{
   if(p.id!==blueprint[i].id||sessions.has(p.id)||!p.question.trim()||!p.locale.hi.trim()||!p.locale.mr.trim()||!p.words.length||p.words.some(w=>!level.vocabulary.includes(w))||(p.independent&&p.model!==null))throw Error('Invalid teaching prompt')
   return Object.freeze({...p,words:Object.freeze([...p.words]),locale:Object.freeze({...p.locale})})
  }))
  const publishedNarration=Object.freeze(buildSpokenNarration({grade:level.grade,level:level.level,revision:spec.publishedRevision,tempo:spec.publishedTempo},prompts).map(line=>Object.freeze(line)))
  const unit:TeachingUnit=Object.freeze({levelId:spec.levelId,releaseId:spec.releaseId,grade:level.grade,level:level.level,publishedRevision:spec.publishedRevision,prompts,publishedNarration,staffNarration:spec.staffNarration})
  units.set(unit.levelId,unit)
  for(const prompt of prompts)sessions.set(prompt.id,Object.freeze({unit,prompt}))
 }
 return Object.freeze({
  units:Object.freeze([...units.values()]),
  getUnit:(id:string)=>units.get(id),
  getSession:(id:string)=>sessions.get(id),
 })
}

// Teaching prompts do not confer a student release. Only Hello has a release adapter.
export const spokenTeachingRegistry=createSpokenTeachingRegistry([{
 levelId:HELLO_TEACHING_EXPERIENCE,releaseId:HELLO_TEACHING_RELEASE,
 publishedRevision:HELLO_NARRATION_REVISION,publishedTempo:HELLO_NARRATION_TEMPO,
 prompts:helloPreviewPrompts,staffNarration:()=>activeHelloNarration(),
},{
 levelId:greetingsId,releaseId:greetingsId+'-r1',publishedRevision:'v1',publishedTempo:1,
 prompts:greetingsPrompts,staffNarration:()=>[],
},{
 levelId:homeId,releaseId:homeId+'-r1',publishedRevision:'v1',publishedTempo:1,
 prompts:homePrompts,staffNarration:()=>[],
},{
 levelId:likesId,releaseId:likesId+'-r1',publishedRevision:'v1',publishedTempo:1,
 prompts:likesPrompts,staffNarration:()=>[],
},{
 levelId:toysId,releaseId:toysId+'-r1',publishedRevision:'v1',publishedTempo:1,
 prompts:toyPrompts,staffNarration:()=>[],
},{
 levelId:marketId,releaseId:marketId+'-r1',publishedRevision:'v1',publishedTempo:1,
 prompts:marketPrompts,staffNarration:()=>[],
},{
 levelId:directionsId,releaseId:directionsId+'-r1',publishedRevision:'v1',publishedTempo:1,
 prompts:directionsPrompts,staffNarration:()=>[],
},{
 levelId:retellingId,releaseId:retellingId+'-r1',publishedRevision:'v1',publishedTempo:1,
 prompts:retellingPrompts,staffNarration:()=>[],
}])

export function teachingNarrationLine(session:TeachingSession,audience:TeachingAudience){
 const lines=audience==='staff'&&session.unit.staffNarration?session.unit.staffNarration():session.unit.publishedNarration
 return lines.find(line=>line.id===session.prompt.id)
}

/** Existing authenticated AI bridge wire format; no learner transcript or browser-authored lesson context. */
export function buildTeachingCoachRequest(session:TeachingSession,locale:PreviewLocale,retry:boolean,audience:TeachingAudience){
 if(session.prompt.independent)return null
 return {grade:session.unit.grade,levelId:session.unit.levelId,
  studentMessage:audience==='published'?'Published speaking practice':'Staff rehearsal',
  spokenPreviewContext:{sessionId:session.prompt.id,locale,signal:retry?'needs_support':'english_attempt',audience,...(audience==='published'?{release:session.unit.releaseId}:{})}}
}
