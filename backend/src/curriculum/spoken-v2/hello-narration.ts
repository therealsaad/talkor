import { buildSpokenNarration,SPOKEN_PRIYA_VOICE } from './fixed-narration-manifest'
import { helloPreviewPrompts } from './hello-preview'
export const HELLO_PRIYA_VOICE=SPOKEN_PRIYA_VOICE
export const HELLO_NARRATION_REVISION='v2'
export const HELLO_NARRATION_TEMPO=0.85
export type HelloNarrationRevision='v1'|'v2'
/** Same authored English and Priya voice. V2 changes the actual audio tempo. */
export function buildHelloNarration(revision:HelloNarrationRevision){
 return buildSpokenNarration({grade:1,level:1,revision,tempo:revision==='v2'?HELLO_NARRATION_TEMPO:1},helloPreviewPrompts)
}
export const helloNarration=buildHelloNarration(HELLO_NARRATION_REVISION)
export function activeHelloNarration(revision=process.env.TALKORA_SPOKEN_V2_NARRATION_REVISION||'v1'){
 if(revision!=='v1'&&revision!=='v2')throw Error('Invalid Hello and Me narration revision')
 return buildHelloNarration(revision)
}
