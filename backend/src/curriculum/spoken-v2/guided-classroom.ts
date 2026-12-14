import {createHash} from 'node:crypto'
import draft from './hello-guided-microturns-draft.json'
import {spokenCatalog} from './contract'
import {SPOKEN_PRIYA_VOICE,type FixedNarrationLine} from './fixed-narration-manifest'
export const GUIDED_REVISION=draft.revision
export const GUIDED_LEVEL=draft.levelId
const hash=(s:string)=>createHash('sha256').update(s).digest('hex')
export const guidedSteps=Object.freeze(draft.sessions.flatMap((session,i)=>{
 const canonical=spokenCatalog.referenceSessions[i]
 if(!canonical||canonical.id!==session.sessionId)throw Error('Guided session mismatch')
 return session.turns.map((turn,j)=>{
  if(turn.id!==session.sessionId+'-t'+String(j+1).padStart(2,'0')||turn.listenAfter!==['practice','recall'].includes(turn.kind)||turn.listenAfter!==(turn.targets.length>0)||session.independent&&turn.listenAfter&&turn.kind!=='recall')throw Error('Invalid guided step')
  const textHash=hash(turn.text),output=turn.id+'-'+textHash+'.wav'
  const line:FixedNarrationLine={id:turn.id,text:turn.text,textHash,voice:SPOKEN_PRIYA_VOICE,language:'en-IN',revision:GUIDED_REVISION,tempo:0.85,s3Key:'spoken-v2/class-01/level-01/narration/'+GUIDED_REVISION+'/'+SPOKEN_PRIYA_VOICE+'/'+output,output}
  return Object.freeze({...turn,sessionId:session.sessionId,independent:session.independent,support:session.support,line})
 })
}))
export type GuidedStep=typeof guidedSteps[number]
export function guidedPublicState(cursor:number){
 if(!Number.isInteger(cursor)||cursor<0||cursor>guidedSteps.length)throw Error('Invalid guided cursor')
 const step=guidedSteps[cursor]
 const practisedSessionIds=draft.sessions.filter(s=>s.turns.every(t=>guidedSteps.findIndex(x=>x.id===t.id)<cursor)).map(s=>s.sessionId)
 return {revision:GUIDED_REVISION,cursor,total:guidedSteps.length,practisedSessionIds,step:step?{id:step.id,sessionId:step.sessionId,text:step.text,kind:step.kind,cue:step.cue,gesture:step.gesture,listenAfter:step.listenAfter,independent:step.independent}:null}
}
// Evidence of the requested spoken language pattern, never a mastery or pronunciation score.
// Constrain matching to the exact current task and reject explicit negation or requests for help.
export function classifyGuidedAnswer(step:GuidedStep,transcript:string|null):'accepted'|'partial'|'help'|'silence'{
 if(!transcript?.trim())return 'silence'
 const words=transcript.toLowerCase().match(/[a-z]+/g)??[],text=words.join(' ')
 if(/\b(?:don t|do not|cannot|can t|not|no|help|understand|what is|how to)\b/.test(text)||/^(?:why|what|how|where|when|who|which|can you|could you|please explain)\b/.test(text))return 'help'
 // A target mentioned inside an unrelated statement is not necessarily an
 // answer. Accept a short response or natural classroom sentence, not a
 // bag-of-words match. These are text patterns, not pronunciation scoring.
 const nameSuffix='[a-z]+(?: [a-z]+)?'
 const namePhrase=(prefix:string)=>{
  const found=new RegExp('^'+prefix+' ('+nameSuffix+')$').exec(text)
  return !!found&&!/^(?:a |an |the )|^(?:happy|sad|fine|good|okay|ready|tired|hungry|thirsty|sorry|learning|trying|speaking|here|there|not|very)\b/.test(found[1])
 }
 const match=(target:string)=>{
  if(target==='name sentence')return namePhrase('(?:my name is|i am|i m)')
  if(target==='my name is sentence')return namePhrase('my name is')
  if(target==='greeting with i am')return namePhrase('(?:hello|hi) i am')
  if(target==='greeting with my name is')return namePhrase('(?:hello|hi) my name is')
  if(target==='bag and tag')return /^(?:bag and tag|bag tag|tag and bag|tag bag)$/.test(text)
  if(target==='book and look')return /^(?:book and look|book look|look and book|look book)$/.test(text)
  if(['hello','hi','goodbye','bye'].includes(target))return new RegExp('^'+target+'(?: (?:miss(?: julie)?|teacher|friend|everyone|there|to you))?$').test(text)
  return new RegExp('^(?:(?:this is|that is|it is|it s|i see|i can see|i have|she is|he is|she s|he s) )?(?:(?:a|an|the|my) )?'+target+'$').test(text)
 }
 if(step.listenAfter&&step.targets.some(match))return 'accepted'
 return 'partial'
}
