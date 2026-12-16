import draft from './colours-guided-microturns-draft.json'
import {findSpokenLevel,sessionBlueprint} from './contract'
import {createTeacherCurriculumRegistry} from '../../services/teacher-curriculum-adapters'

export const COLOURS_LEVEL=draft.levelId
export const COLOURS_REVISION=draft.revision
const level=findSpokenLevel(COLOURS_LEVEL),blueprint=sessionBlueprint(COLOURS_LEVEL)
const words=new Set(draft.vocabulary.map(w=>w.en))
if(!level||!blueprint||draft.studentPlayable!==false||draft.status!=='draft'||draft.sessions.length!==blueprint.length||words.size!==level.vocabulary.length||level.vocabulary.some(w=>!words.has(w)))throw Error('Invalid Colours draft')
export const colourDraftSteps=Object.freeze(draft.sessions.flatMap((session,i)=>{
 if(session.sessionId!==blueprint[i].id||!session.turns.length)throw Error('Invalid Colours session')
 return session.turns.map((turn,j)=>{
  if(turn.id!==session.sessionId+'-t'+String(j+1).padStart(2,'0')||turn.listenAfter!==['practice','recall'].includes(turn.kind)||turn.listenAfter!==(turn.targets.length>0)||session.independent&&turn.kind!=='recall'||!session.independent&&turn.kind==='recall'||turn.cue!==null&&!words.has(turn.cue)||!Object.values(turn.text).every(t=>t.trim()&&t.length<=240))throw Error('Invalid Colours teaching step')
  if(!['none','name','it-is','i-see','either-sentence','rhyme'].includes(turn.pattern)||turn.listenAfter===(turn.pattern==='none')||turn.targets.some(t=>!words.has(t)&&!(turn.pattern==='rhyme'&&t==='shoe')))throw Error('Invalid Colours target')
  if(turn.pattern==='rhyme'&&(turn.targets.join(' ')!=='blue shoe'||turn.cue!=='blue'))throw Error('Invalid rhyme')
  if(turn.cue&&turn.listenAfter&&turn.pattern!=='rhyme'&&(turn.targets.length!==1||turn.targets[0]!==turn.cue))throw Error('Cue and answer mismatch')
  return Object.freeze({...turn,targets:Object.freeze([...turn.targets]),text:Object.freeze({...turn.text}),sessionId:session.sessionId,independent:session.independent})
 })
}))
export type ColourDraftStep=typeof colourDraftSteps[number]
// A separate draft-only registry verifies reuse of the existing contract. The
// live teacherCurricula allowlist, access checks and Level 1 remain unchanged.
export const coloursDraftAdapter=createTeacherCurriculumRegistry([{
 lessonId:COLOURS_LEVEL,revision:COLOURS_REVISION,
 steps:colourDraftSteps.filter(s=>s.listenAfter).map(s=>({id:s.id,independent:s.independent}))
}])
export function classifyColourDraftAnswer(step:ColourDraftStep,transcript:string|null):'accepted'|'partial'|'help'|'silence'{
 if(!transcript?.trim())return 'silence'
 const text=transcript.normalize('NFKC').toLowerCase().replace(/[.!?,]+$/,'').trim().replace(/\s+/g,' ')
 if(/[?？]$/.test(transcript.trim())||/^(?:what|why|how|which|please|can you|could you)\b|\b(?:not|no|help|understand|cannot|can't|don't)\b/.test(text))return 'help'
 if(!step.listenAfter||! /^[a-z ']+$/.test(text))return 'partial'
 if(step.pattern==='rhyme')return /^(?:blue (?:and )?shoe|shoe (?:and )?blue)$/.test(text)?'accepted':'partial'
 for(const word of step.targets){
  const it=text==='it is '+word||text==="it's "+word
  const see=text==='i see '+word
  if(step.pattern==='name'&&(text===word||it||see)||step.pattern==='it-is'&&it||step.pattern==='i-see'&&see||step.pattern==='either-sentence'&&(it||see))return 'accepted'
 }
 return 'partial'
}
