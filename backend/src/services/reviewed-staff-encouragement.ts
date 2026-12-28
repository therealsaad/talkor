import {requestTeacherBrain} from './teacher-brain-client'
import {reviewedStaffSemanticStep,reviewedStaffSemanticFlag} from './class2-semantic-staff'
import type {PreviewLocale} from '../curriculum/spoken-v2/teaching-feedback'

const replies={
 en:[['Well done!','Great job!','Very good!'],['Keep trying!','Take your time.','Good try!']],
 hi:[['शाबाश!','बहुत अच्छा!'],['कोशिश करते रहो।','आराम से कोशिश करो।']],
 mr:[['शाब्बास!','खूप छान!'],['प्रयत्न करत राहा.','निवांतपणे प्रयत्न करा.']],
} as const

export async function reviewedStaffEncouragement(input:{
 levelId:string;stepId:string;staff:boolean;heard:boolean;accepted:boolean;locale:PreviewLocale;signal:AbortSignal
}):Promise<string|null>{
 if(!input.staff||!input.heard||input.signal.aborted||process.env[reviewedStaffSemanticFlag(input.levelId)]!=='true'||
  process.env.TALKORA_GUIDED_QWEN_ENABLED!=='true'||process.env.TALKORA_GUIDED_CONVERSATION_ENABLED!=='true'||
  process.env.TALKORA_TEACHER_CONTRACT_V2!=='true')return null
 const scope=reviewedStaffSemanticStep(input.levelId,input.stepId)
 if(!scope)return null
 const result=await requestTeacherBrain({lessonId:input.levelId,revision:scope.revision,stepId:input.stepId,
  prompt:'Give only brief encouragement without answers.',utterance:input.accepted?'The learner completed the speaking task.':'The learner made a speaking attempt.',
  locale:input.locale,mode:'encouragement'},input.signal)
 const reply=result&&typeof result==='object'&&'reply' in result?result.reply:null
 const allowed:readonly string[]=replies[input.locale][input.accepted?0:1]
 return typeof reply==='string'&&allowed.includes(reply)?reply:null
}
