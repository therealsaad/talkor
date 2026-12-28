import rows from './universal-draft-practice.json'
import {GRADE_ROADMAP} from '../roadmap'
import type {SemanticStep} from '../../services/universal-semantic-answer'

export type DraftPracticeRow=Omit<typeof rows[number],'matches'|'candidates'|'partials'>&{matches:string[];candidates:string[];partials:string[]}
export const EXISTING_QWEN_ADDRESSES=['g01-l01','g01-l02','g02-l01','g02-l02','g02-l03'] as const
export const DRAFT_REVISION='universal-draft-v1'
export const draftPracticeEnabled=()=>process.env.TALKORA_CURRICULUM_SEMANTIC_STAFF_ENABLED==='true'
const phrase=/^[a-z]+(?: [a-z]+){0,11}$/
const expected=new Set(GRADE_ROADMAP.filter(r=>r.grade>0&&!EXISTING_QWEN_ADDRESSES.some(a=>a===r.id)).map(r=>r.id))
const byAddress=new Map<string,DraftPracticeRow[]>()
const byStep=new Map<string,DraftPracticeRow>()
for(const r of rows){
 const roadmap=GRADE_ROADMAP.find(x=>x.id===r.address)
 const cases=[...r.matches,...r.candidates,...r.partials,r.negativeProbe]
 if(!expected.has(r.address)||!roadmap||roadmap.grade!==r.grade||r.lessonId!=='spoken-v2-'+r.address||
   r.revision!==DRAFT_REVISION||r.audience!=='staff-draft'||byStep.has(r.stepId)||!r.question.trim()||!r.draftModel.trim()||
   r.target!==r.matches[0]||!r.candidates.length||cases.some(x=>!phrase.test(x)||x.length>120)||new Set(cases).size!==cases.length)
   throw Error('Invalid universal draft practice scope: '+r.stepId)
 const unit=byAddress.get(r.address)??[]
 if(r.stepId!==r.lessonId+'-draft-s'+String(unit.length+1).padStart(2,'0'))throw Error('Unordered draft scope')
 byAddress.set(r.address,[...unit,r]);byStep.set(r.stepId,r)
}
if(expected.size!==byAddress.size||[...expected].some(a=>(byAddress.get(a)?.length??0)<2))throw Error('Incomplete universal draft practice coverage')
export const draftPracticeRows:readonly DraftPracticeRow[]=Object.freeze(rows)
export function draftPracticeUnit(address:string):readonly DraftPracticeRow[]{return byAddress.get(address)??[]}
export function draftPracticeRow(stepId:string){return byStep.get(stepId)}
export function draftSemanticStep(row:DraftPracticeRow):SemanticStep{
 return {id:row.stepId,text:row.question,targets:[row.target],listenAfter:true,independent:false}
}
export function draftPracticeRubric(lessonId:string,revision:string,step:SemanticStep){
 const row=draftPracticeRow(step.id)
 return draftPracticeEnabled()&&row&&row.lessonId===lessonId&&row.revision===revision&&step.listenAfter&&!step.independent&&
  step.targets.length===1&&step.targets[0]===row.target&&step.text===row.question?row:undefined
}
