import { createHash } from 'node:crypto'
import { helloPreviewPrompts } from './hello-preview'
export const HELLO_PRIYA_VOICE='talkora-priya-v7-female-teacher'
export const HELLO_NARRATION_REVISION='v1'
/** Fixed English curriculum only. Priya currently supports en-IN, not Marathi/Hindi. */
export const helloNarration=helloPreviewPrompts.map(p=>{
 const text=p.model&&!p.independent?p.model+' '+p.question:p.question
 const textHash=createHash('sha256').update(text).digest('hex')
 return {id:p.id,text,textHash,voice:HELLO_PRIYA_VOICE,language:'en-IN' as const,revision:HELLO_NARRATION_REVISION,
  s3Key:'spoken-v2/class-01/level-01/narration/'+HELLO_NARRATION_REVISION+'/'+HELLO_PRIYA_VOICE+'/'+p.id+'-'+textHash+'.wav',
  output:p.id+'-'+textHash+'.wav'}
})
