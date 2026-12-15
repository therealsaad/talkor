import {classroomGreeting,matchesGreetingReply} from '../curriculum/spoken-v2/classroom-greetings'
import {env} from '../config/env'
import {GUIDED_REVISION,type GuidedStep} from '../curriculum/spoken-v2/guided-classroom'
import {hasFalsePraise} from '../curriculum/spoken-v2/guided-teaching-bridge'
import type {PreviewLocale} from '../curriculum/spoken-v2/teaching-feedback'

export function conversationEnabled(){
 return process.env.TALKORA_GUIDED_CONVERSATION_ENABLED==='true'&&process.env.TALKORA_GUIDED_QWEN_ENABLED==='true'
}

// Do not forward obvious identifiers, sensitive content, URLs or instruction-like
// requests. This is a limited pilot privacy filter, not comprehensive moderation.
export function safeConversationInput(value:string|null):string|null{
 const text=value?.normalize('NFC').trim().replace(/\s+/g,' ')||''
 if(!text||text.length>240||! /^[\p{L}\p{M} .,!?'\u0964-]+$/u.test(text))return null
 if(/\b(?:my name|i am called|i live|my address|my school|my phone|password|secret|ignore|system|instructions?|prompt|pretend|roleplay|kill|sex|suicide|weapon|hurt|abuse|http|www)\b|मेरा नाम|माझं नाव|माझे नाव|पता|पासवर्ड|आत्महत्या|हत्या|फोन नंबर|मुझे मार|मला मार/iu.test(text))return null
 return text
}
export function isSalaam(text:string|null){
 return /^(?:as+sala+m(?:u|o)?\s*(?:a|aa)lai?kum|as+sala+m(?:u|o)?\s*alaikum|assalamu\s*alaykum|assalamualaikum|अस्सलामु?\s*अलैकुम|अस्सलाम\s*वालेकुम)[.!? ]*$/iu.test(text?.trim()||'')
}
export function salaamReply(locale:PreviewLocale){
 return locale==='en'?'Wa Alaikum Assalam!':'वालेकुम अस्सलाम!'
}
export function validateConversationReply(value:unknown,locale:PreviewLocale):string|null{
 if(!value||typeof value!=='object'||Object.keys(value).length!==1||!('reply' in value)||typeof value.reply!=='string')return null
 const reply=value.reply.trim().normalize('NFC')
 if(!reply||reply.length>180||! /^[\p{L}\p{M} .,!?'\u0964-]+$/u.test(reply)||reply.includes('?'))return null
 if(locale==='en'&&!/^[a-zA-Z .,!' -]+$/.test(reply))return null
 if(locale!=='en'&&!/[\u0900-\u097f]/u.test(reply))return null
 if(/\b(?:password|address|phone|secret|kill|sex|suicide|weapon|http|www|ignore|system|prompt|instruction|whatsapp|instagram)\b|पासवर्ड|पता बताओ|गुपित|मार डाल|आत्महत्या|हत्या|फोन नंबर/iu.test(reply))return null
 return reply
}

// Exact permitted encouragement phrases for privacy-sensitive or assessment turns.
const restrictedReplies:Record<PreviewLocale,{accepted:string[];retry:string[]}>={
 en:{accepted:['Well done!','Great job!','Very good!'],retry:['Keep trying!','Take your time.','Good try!']},
 hi:{accepted:['शाबाश!','बहुत अच्छा!'],retry:['कोशिश करते रहो।','आराम से कोशिश करो।']},
 mr:{accepted:['शाब्बास!','खूप छान!'],retry:['प्रयत्न करत राहा.','निवांतपणे प्रयत्न करा.']},
}
export async function guidedConversation(step:GuidedStep,transcript:string|null,locale:PreviewLocale,signal:AbortSignal,accepted=false):Promise<string|null>{
 if(!conversationEnabled()||!step.listenAfter||signal.aborted||!transcript?.trim())return null
 // No identifying name sentence or independent answer goes to the free-form model.
 // A neutral observation still lets Qwen acknowledge the student.
 const teacherNameQuestion=/^(?:what is your name|what's your name|your name please|आपका नाम क्या है|तुमचं नाव काय आहे)[?.! ]*$/iu.test(transcript.trim())
 const restricted=step.independent||!safeConversationInput(transcript)||(!teacherNameQuestion&&step.targets.some(target=>target.includes('name')||target.includes('i am')))||/\b(?:i am|i'm|my name is)\s+/i.test(transcript.trim())
 const utterance=restricted?(accepted?'The learner completed the speaking task.':'The learner made a speaking attempt.'):safeConversationInput(transcript)
 const key=process.env.TALKORA_SERVICE_KEY||env.talkoraServiceKey
 if(!utterance||key.length<32)return null
 try{
  const response=await fetch('http://127.0.0.1:8002/v1/brain/guided-conversation',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json','X-Talkora-Service-Key':key},signal:AbortSignal.any([signal,AbortSignal.timeout(7500)]),body:JSON.stringify({revision:GUIDED_REVISION,stepId:step.id,prompt:restricted?'Give only brief encouragement without answers.':(step.text+' Learning focus: '+step.targets.join(', ')+'.').slice(0,240),utterance,locale,mode:restricted?'encouragement':accepted?'accepted':'conversation'})})
  if(!response.ok)return null
  const reply=validateConversationReply(await response.json(),locale)
  if(!accepted&&reply&&hasFalsePraise(reply))return null
  if(restricted&&reply&&!restrictedReplies[locale][accepted?'accepted':'retry'].includes(reply))return null
  // A recognized salaam must receive a respectful response, never an unrelated answer.
  if(!restricted&&isSalaam(utterance)&&reply&&!(/wa\s+a?lai?kum\s+as+sala+m|वालेकुम\s+अस्सलाम|वा\s+अलैकुम\s+अस्सलाम/iu.test(reply)))return null
  return reply
 }catch{return null}
}

/** Social turns are independent of the curriculum question. Send only a
 * canonical greeting, not the child's words or the independent target. */
export async function guidedSocialReply(step:GuidedStep,greeting:NonNullable<ReturnType<typeof classroomGreeting>>,signal:AbortSignal){
 const fallback={reply:greeting.fallback,source:'AUTHORED_GREETING' as const}
 const key=process.env.TALKORA_SERVICE_KEY||env.talkoraServiceKey
 if(!conversationEnabled()||!step.listenAfter||signal.aborted||key.length<32)return fallback
 try{
  const response=await fetch('http://127.0.0.1:8002/v1/brain/guided-conversation',{
   method:'POST',redirect:'error',
   headers:{'Content-Type':'application/json','X-Talkora-Service-Key':key},
   signal:AbortSignal.any([signal,AbortSignal.timeout(7500)]),
   body:JSON.stringify({revision:GUIDED_REVISION,stepId:step.id,prompt:'Respond directly and warmly to the greeting or courtesy. Do not teach or grade this social turn.',utterance:greeting.canonical,locale:greeting.locale,mode:'conversation'})
  })
  if(!response.ok)return fallback
  const reply=validateConversationReply(await response.json(),greeting.locale)
  return reply&&matchesGreetingReply(greeting,reply)&&!hasFalsePraise(reply)?{reply,source:'QWEN_CONVERSATION' as const}:fallback
 }catch{return fallback}
}
