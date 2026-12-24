import {createHash} from 'node:crypto'
import {reviewedGuidedPicture} from './reviewed-picture-context'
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
// Sarvam code-mix may spell an English classroom word in Devanagari. These
// are curated spellings of the same spoken English word, not translations.
const englishTranscriptions:Readonly<Record<string,string>>=Object.freeze({
 'बैग':'bag','बॅग':'bag','बुक':'book','स्कूल':'school','टीचर':'teacher','फ्रेंड':'friend','बॉय':'boy','गर्ल':'girl','स्टूडेंट':'student','स्टूडेंट्स':'students','फ्रेंड्स':'friends','चिल्ड्रन':'children','एंड':'and','अ':'a','टू':'two',
})
const pictureTargets=new Set(['bag','book','school','teacher','friend','boy','girl'])
function spokenTokens(transcript:string){
 const tokens=transcript.normalize('NFKC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu)??[]
 return tokens.map(token=>englishTranscriptions[token]??token)
}
// Evidence of the requested spoken language pattern, never a mastery or pronunciation score.
// Constrain matching to the exact current task and reject explicit negation or requests for help.
export function classifyGuidedAnswer(step:GuidedStep,transcript:string|null):'accepted'|'partial'|'help'|'silence'{
 if(!transcript?.trim())return 'silence'
 const words=spokenTokens(transcript),text=words.join(' ')
 if(!words.length)return 'silence'
 // Never drop unmatched Hindi/Marathi words or digits from an answer, which
 // could accidentally turn a negation or unrelated sentence into evidence.
 if(words.some(word=>! /^[a-z]+$/.test(word)))return 'partial'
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
  if(pictureTargets.has(target)){
   const noun=target==='bag'?'(?:bag|school bag|schoolbag|book bag|bookbag)':
    target
   // Accept concise natural modeled answers, including a repeated vocabulary
   // word. Match the whole utterance; wrong objects and negation still fail.
   return new RegExp('^(?:(?:this is|that is|it is|it s|i see|i can see|i have|we carry|we use|i carry|i use|she is|he is|she s|he s) )?(?:(?:a|an|the|my|our) )?'+noun+'(?: (?:miss julie|miss|teacher|please))?$').test(text)||
    (!step.independent&&new RegExp('^'+target+'(?: '+target+'){1,2}$').test(text))
  }
  return new RegExp('^(?:(?:this is|that is|it is|it s|i see|i can see|i have|she is|he is|she s|he s) )?(?:(?:a|an|the|my) )?'+target+'$').test(text)
 }
 // Correct picture identification is valid even when the optional Qwen bridge is unavailable.
 if(reviewedGuidedPicture(step)?.matches.includes(text))return 'accepted'
 if(step.listenAfter&&step.targets.some(match))return 'accepted'
 return 'partial'
}

/** The recognizer's language label is a coaching hint, never a veto of a
 * verified English answer. Do not advance on native translations or silence. */
export function guidedAnswerEvidence(step:GuidedStep,transcript:string|null){
 const category=classifyGuidedAnswer(step,transcript)
 return {category,accepted:category==='accepted'}
}
/** Only supported picture practice may supply an exact vocabulary model.
 * Independent recall remains unhinted, including after repeated failures. */
export function guidedPictureRetryHint(step:GuidedStep):string{
 return step.listenAfter&&!step.independent&&step.targets.length===1&&step.targets[0]===step.cue&&pictureTargets.has(step.targets[0])?'Say '+step.targets[0]+'.':''
}
