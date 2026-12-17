import {brainOrigin} from '../config/voice-service-origins'
import {env} from '../config/env'
import {GUIDED_LEVEL,GUIDED_REVISION,type GuidedStep} from '../curriculum/spoken-v2/guided-classroom'

export const SEMANTIC_VERSION='semantic-answer-v1'
export type SemanticVerdict='match'|'retry'|'uncertain'
export function semanticMode(): 'off'|'shadow'|'approve'{
 const mode=process.env.TALKORA_SEMANTIC_EVALUATION_MODE
 return process.env.TALKORA_GUIDED_QWEN_ENABLED==='true'&&(mode==='shadow'||mode==='approve')?mode:'off'
}
// Restrict this initial adapter to reviewed, supported English picture questions.
// Do not send open-ended child speech, personal names, independent recall,
// raw recordings or native-language translations across the new boundary.
const concepts:Readonly<Record<string,readonly string[]>>={
 bag:'bag schoolbag backpack rucksack satchel bookbag'.split(' '),
 book:'book textbook storybook notebook'.split(' '),
 school:'school schoolhouse'.split(' '),
 teacher:'teacher educator instructor'.split(' '),
}
const glue='a an the this that it is s i see can have my our we carry use she he who helps learn teaches me us in for to with at'.split(' ')
const words=new Set([...glue,...Object.values(concepts).flat()])
const phonetic:Readonly<Record<string,string>>={
 'बैग':'bag','बॅग':'bag','बैकपैक':'backpack','बॅकपॅक':'backpack',
 'बुक':'book','टेक्स्टबुक':'textbook','नोटबुक':'notebook','स्कूल':'school','टीचर':'teacher',
}
export function boundedSemanticPhrase(step:GuidedStep,transcript:string|null):string|null{
 if(!step.listenAfter||step.independent||step.targets.length!==1||!Object.prototype.hasOwnProperty.call(concepts,step.targets[0])||! /^(?:What|Who) /.test(step.text)||!transcript||transcript.length>160)return null
 const raw=transcript.normalize('NFKC').toLowerCase().trim()
 if(!/^[\p{L}\p{M} '’.,!?।-]+$/u.test(raw))return null
 const tokens=(raw.match(/[\p{L}\p{M}]+/gu)??[]).map(w=>phonetic[w]??w)
 if(!tokens.length||tokens.length>12||tokens.some(w=>!words.has(w)))return null
 const candidates=Object.entries(concepts).filter(([,aliases])=>tokens.some(w=>aliases.includes(w))).map(([concept])=>concept)
 if(candidates.length!==1||candidates[0]!==step.targets[0])return null
 const phrase=tokens.join(' ')
 return phrase.length<=100?phrase:null
}
export async function requestSemanticVerdict(step:GuidedStep,transcript:string|null,signal:AbortSignal):Promise<SemanticVerdict|null>{
 if(semanticMode()==='off'||signal.aborted)return null
 const phrase=boundedSemanticPhrase(step,transcript)
 const key=process.env.TALKORA_SERVICE_KEY||env.talkoraServiceKey
 if(!phrase||key.length<32)return null
 const scope={version:SEMANTIC_VERSION,lessonId:GUIDED_LEVEL,revision:GUIDED_REVISION,stepId:step.id}
 try{
  const response=await fetch(brainOrigin()+'/v2/brain/semantic-answer',{method:'POST',redirect:'error',
   headers:{'Content-Type':'application/json','X-Talkora-Service-Key':key},
   body:JSON.stringify({...scope,phrase}),signal:AbortSignal.any([signal,AbortSignal.timeout(4500)])})
  if(!response.ok||signal.aborted)return null
  const result:unknown=await response.json()
  if(signal.aborted||!result||typeof result!=='object'||Array.isArray(result)||Object.keys(result).length!==5)return null
  const value=result as Record<string,unknown>
  if(Object.entries(scope).some(([k,v])=>value[k]!==v))return null
  return value.verdict==='match'||value.verdict==='retry'||value.verdict==='uncertain'?value.verdict:null
 }catch{return null}
}
