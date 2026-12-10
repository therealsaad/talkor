import { createHash } from 'node:crypto'
import { helloPreviewPrompts } from './hello-preview'
export const HELLO_PRIYA_VOICE='talkora-priya-v7-female-teacher'
export const HELLO_NARRATION_REVISION='v2'
export const HELLO_NARRATION_TEMPO=0.85
export type HelloNarrationRevision='v1'|'v2'
/** Same authored English and Priya voice. V2 changes the actual audio tempo. */
export function buildHelloNarration(revision:HelloNarrationRevision){
 return helloPreviewPrompts.map(p=>{
  const text=p.model&&!p.independent?p.model+' '+p.question:p.question
  const textHash=createHash('sha256').update(text).digest('hex')
  return {id:p.id,text,textHash,voice:HELLO_PRIYA_VOICE,language:'en-IN' as const,revision,
   tempo:revision==='v2'?HELLO_NARRATION_TEMPO:1,
   s3Key:'spoken-v2/class-01/level-01/narration/'+revision+'/'+HELLO_PRIYA_VOICE+'/'+p.id+'-'+textHash+'.wav',
   output:p.id+'-'+textHash+'.wav'}
 })
}
export const helloNarration=buildHelloNarration(HELLO_NARRATION_REVISION)
export function activeHelloNarration(revision=process.env.TALKORA_SPOKEN_V2_NARRATION_REVISION||'v1'){
 if(revision!=='v1'&&revision!=='v2')throw Error('Invalid Hello and Me narration revision')
 return buildHelloNarration(revision)
}
