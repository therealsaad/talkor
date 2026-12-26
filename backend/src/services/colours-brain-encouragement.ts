import {COLOURS_LEVEL,coloursDraft} from '../curriculum/spoken-v2/colours-authoring'
import {requestTeacherBrain} from './teacher-brain-client'
import {validateConversationReply} from './guided-classroom-conversation'
import type {PreviewLocale} from '../curriculum/spoken-v2/teaching-feedback'

const allowed:Record<PreviewLocale,{yes:string[];no:string[]}>={
 en:{yes:['Well done!','Great job!','Very good!'],no:['Keep trying!','Take your time.','Good try!']},
 hi:{yes:['शाबाश!','बहुत अच्छा!'],no:['कोशिश करते रहो।','आराम से कोशिश करो।']},
 mr:{yes:['शाब्बास!','खूप छान!'],no:['प्रयत्न करत राहा.','निवांतपणे प्रयत्न करा.']}
}
/** Shared brain, bounded advisory encouragement only. Never send a recording,
 * transcript, child identity, colour answer or independent assessment target.
 * The deterministic classifier, never Qwen, decides practice evidence. */
export async function coloursBrainEncouragement(stepId:string,accepted:boolean,locale:PreviewLocale,signal:AbortSignal){
 if(process.env.TALKORA_COLOURS_QWEN_ENABLED!=='true'||signal.aborted)return null
 if(!coloursDraft.sessions.some(s=>s.turns.some(t=>t.id===stepId&&t.listenAfter)))return null
 const body=await requestTeacherBrain({lessonId:COLOURS_LEVEL,revision:coloursDraft.revision,stepId,
 prompt:'Give only brief encouragement without answers.',utterance:accepted?'The learner completed the speaking task.':'The learner made a speaking attempt.',locale,mode:'encouragement'},signal)
 const reply=validateConversationReply(body,locale)
 return reply&&allowed[locale][accepted?'yes':'no'].includes(reply)?reply:null
}
