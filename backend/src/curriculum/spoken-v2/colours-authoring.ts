import {createHash} from 'node:crypto'
import {SPOKEN_PRIYA_VOICE,type FixedNarrationLine} from './fixed-narration-manifest'
import draft from './colours-guided-microturns-draft.json'
import prompts from './colours-preview-prompts.json'
import {createSpokenTeachingRegistry, spokenTeachingRegistry} from './teaching-registry'
import {buildSpokenNarration} from './fixed-narration-manifest'
import {findSpokenLevel, sessionBlueprint} from './contract'

export const COLOURS_LEVEL = 'spoken-v2-g01-l02'
export const coloursDraft = draft
export const coloursPrompts = prompts
/** Isolated authoring registry: never passed to student or staff voice routes. */
export function createColoursReviewRegistry() {
  return createSpokenTeachingRegistry([{levelId:COLOURS_LEVEL,releaseId:COLOURS_LEVEL+'-r1',publishedRevision:'v1',publishedTempo:0.85,prompts:coloursPrompts}])
}
export function coloursNarrationDraft() {
  return buildSpokenNarration({grade:1,level:2,revision:'v1',tempo:0.85},coloursPrompts)
}
export function validateColoursDraft() {
  const blueprint=sessionBlueprint(COLOURS_LEVEL)
  const level=findSpokenLevel(COLOURS_LEVEL)
  if (!blueprint||!level||draft.sessions.length!==16||spokenTeachingRegistry.getUnit(COLOURS_LEVEL)) throw Error('Colours review gate failed')
  for (const [i,s] of draft.sessions.entries()) {
    if (s.sessionId!==blueprint[i].id||s.week!==blueprint[i].week||s.words.some(w=>!level.vocabulary.includes(w))) throw Error('Invalid Colours session')
    if (Object.values(s.support).some(t=>!t.trim())) throw Error('Missing language support')
    for (const [j,t] of s.turns.entries()) {
      if (t.id!==s.sessionId+'-t'+String(j+1).padStart(2,'0')||t.listenAfter!==(t.targets.length>0)||t.targets.some(w=>!s.words.includes(w))) throw Error('Invalid Colours turn')
      if (t.localized.en!==t.text||Object.values(t.localized).some(x=>!x.trim())) throw Error('Missing localized turn')
      if ((s.independent||s.recall)&&(t.kind==='model'||(t.listenAfter&&t.kind!=='recall'))) throw Error('Recall model disclosure')
    }
    if (s.words.some(w=>!s.turns.some(t=>t.listenAfter&&t.targets.includes(w)))) throw Error('Missing word practice')
  }
  return createColoursReviewRegistry()
}

/** Per-turn English fixed-line authoring manifest. No network, S3 upload or paid synthesis. */
export function coloursMicroturnNarrationDraft(): FixedNarrationLine[] {
  return draft.sessions.flatMap(s=>s.turns.map(t=>{
    const textHash=createHash('sha256').update(t.text).digest('hex')
    const output=t.id+'-'+textHash+'.wav'
    return {id:t.id,text:t.text,textHash,voice:SPOKEN_PRIYA_VOICE,language:'en-IN' as const,revision:draft.revision,tempo:0.85,
      s3Key:'spoken-v2/class-01/level-02/narration/'+draft.revision+'/'+SPOKEN_PRIYA_VOICE+'/'+output,output}
  }))
}
type ColourTurn = typeof draft.sessions[number]['turns'][number]
/** Draft evidence classifier only. An exact spoken-language pattern is not pronunciation,
 * mastery, attendance or a permission to advance. Only the current server-owned turn is accepted. */
export function classifyColoursAttempt(turn:ColourTurn,transcript:string|null):'accepted'|'retry'|'silence'|'not-requested' {
  if(!turn.listenAfter||!turn.targets.length)return 'not-requested'
  const tokens=(transcript??'').normalize('NFC').toLowerCase().trim()
  if(!tokens)return 'silence'
  if(/[^a-z\s.,!?']/u.test(tokens))return 'retry'
  const text=tokens.replace(/[.,!?]+$/,'').replace(/\s+/g,' ')
  const allowed=new Set(turn.targets.flatMap(w=>turn.pattern==='colour-sentence'?['it is '+w,"it's "+w,'i see '+w]:[w,'it is '+w,"it's "+w,'i see '+w]))
  return allowed.has(text)?'accepted':'retry'
}
