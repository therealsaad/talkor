import { createHash } from 'node:crypto'
import type { TeachingPrompt } from './teaching-feedback'

export const SPOKEN_PRIYA_VOICE='talkora-priya-v7-female-teacher'
export type FixedNarrationLine=Readonly<{id:string;text:string;textHash:string;voice:typeof SPOKEN_PRIYA_VOICE;language:'en-IN';revision:string;tempo:number;s3Key:string;output:string}>
type NarrationSpec={grade:number;level:number;revision:string;tempo:number}

/** Only server-authored content and revisions may enter this builder. */
export function buildSpokenNarration(spec:NarrationSpec,prompts:readonly TeachingPrompt[]):FixedNarrationLine[]{
 const {grade,level,revision,tempo}=spec
 if(!Number.isInteger(grade)||grade<1||grade>8||!Number.isInteger(level)||level<1||level>10||!/^v[1-9][0-9]*$/.test(revision)||!Number.isFinite(tempo)||tempo<0.5||tempo>1.5)throw Error('Invalid narration spec')
 const pad=(n:number)=>String(n).padStart(2,'0')
 const prefix='spoken-v2-g'+pad(grade)+'-l'+pad(level)+'-s'
 const seen=new Set<string>()
 return prompts.map(p=>{
  if(!p.id.startsWith(prefix)||!/^\d{2}$/.test(p.id.slice(prefix.length))||seen.has(p.id)||!p.question.trim()||(p.independent&&p.model!==null))throw Error('Invalid narration prompt')
  seen.add(p.id)
  const text=p.model&&!p.independent?p.model+' '+p.question:p.question
  const textHash=createHash('sha256').update(text).digest('hex')
  const output=p.id+'-'+textHash+'.wav'
  return {id:p.id,text,textHash,voice:SPOKEN_PRIYA_VOICE,language:'en-IN',revision,tempo,
   s3Key:'spoken-v2/class-'+pad(grade)+'/level-'+pad(level)+'/narration/'+revision+'/'+SPOKEN_PRIYA_VOICE+'/'+output,output}
 })
}
