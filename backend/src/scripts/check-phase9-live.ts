import {env} from '../config/env'
import {brainOrigin} from '../config/voice-service-origins'
import {GUIDED_LEVEL,GUIDED_REVISION,guidedSteps} from '../curriculum/spoken-v2/guided-classroom'
import {COLOURS_LEVEL,coloursDraft} from '../curriculum/spoken-v2/colours-authoring'
import {coloursSteps} from '../services/colours-guided-progress'
import {classroomGreeting} from '../curriculum/spoken-v2/classroom-greetings'
import {guidedSocialReply} from '../services/guided-classroom-conversation'
import {coloursBrainEncouragement} from '../services/colours-brain-encouragement'
import {checkSemanticCapabilities,REQUIRED_SEMANTIC_EVALUATION_POLICY} from '../services/semantic-capabilities'
import {warmQwen} from '../services/qwen-warmup.service'
import {semanticMode} from '../services/semantic-answer-evaluator'
import {evaluateUniversalAnswer,universalSemanticEnabled} from '../services/universal-semantic-answer'
import {runClassroomProbes,type ClassroomProbe} from '../services/phase9-classroom-probe'

async function main(){
 const flags=['TALKORA_TEACHER_CONTRACT_V2','TALKORA_GUIDED_QWEN_ENABLED','TALKORA_GUIDED_CONVERSATION_ENABLED',
 'TALKORA_COLOURS_QWEN_ENABLED','TALKORA_COLOURS_SOCIAL_ENABLED','TALKORA_SEMANTIC_MULTILINGUAL_ENABLED',
 'TALKORA_HELLO_LESSON_WIDE_ENABLED','TALKORA_COLOURS_LESSON_WIDE_ENABLED','TALKORA_SEMANTIC_RECALL_ENABLED']
 const missing=flags.filter(f=>process.env[f]!=='true')
 if(env.isProd||!['localhost','127.0.0.1','[::1]'].includes(new URL(brainOrigin()).hostname)||
 process.env.TALKORA_GUIDED_LOAD_TEST_ACK!=='LOCAL_SYNTHETIC'||!universalSemanticEnabled()||semanticMode()!=='shadow'||missing.length){
  console.error(JSON.stringify({reason:'requires_local_shadow_and_synthetic_opt_in',missing}));process.exitCode=1;return
 }
 const concurrency=Number(process.env.TALKORA_GUIDED_LOAD_CONCURRENCY||2)
 if(!Number.isInteger(concurrency)||concurrency<1||concurrency>8)throw Error('Concurrency must be 1–8')
 const preflight=await checkSemanticCapabilities(REQUIRED_SEMANTIC_EVALUATION_POLICY)
 if(!preflight.passed||!await warmQwen()){
  console.error(JSON.stringify({preflight,passed:false,studentReleaseCertified:false,actualMicCertified:false,reason:'canonical_brain_not_ready'}));process.exitCode=1;return
 }
 const hello=guidedSteps.find(s=>s.id.endsWith('s04-t06'))!,colour=coloursSteps.find(s=>s.id.endsWith('s04-t03'))!
 const cases:ClassroomProbe[]=[]
 for(const [locale,text] of [['en','Good morning'],['hi','आप कैसे हैं'],['mr','नमस्कार']] as const){
  const greeting=classroomGreeting(text,locale)!
  for(const [name,step,scope] of [
   ['hello',hello,{lessonId:GUIDED_LEVEL,revision:GUIDED_REVISION}],
   ['colours',colour,{lessonId:COLOURS_LEVEL,revision:coloursDraft.revision}],
  ] as const)cases.push({id:name+'-social-'+locale,run:async()=>{
   const reply=await guidedSocialReply(step,greeting,AbortSignal.timeout(9000),scope)
   return reply.source==='QWEN_CONVERSATION'
  }})
  cases.push({id:'colours-encouragement-'+locale,run:async()=>!!await coloursBrainEncouragement(colour.id,false,locale,AbortSignal.timeout(9000))})
 }
 for(const [lesson,suffix,phrase,expected,source] of [
  ['hello','s13-t05','this is my friend','match','QWEN_SEMANTIC'],
  ['hello','s13-t05','दिस इज माय फ्रेंड','match','QWEN_SEMANTIC'],
  ['hello','s13-t05','boy','match','QWEN_SEMANTIC'],
  ['hello','s13-t05','girl','match','QWEN_SEMANTIC'],
  ['hello','s13-t05','students','match','QWEN_SEMANTIC'],
  ['hello','s13-t05','a boy and a girl','match','QWEN_SEMANTIC'],
  ['hello','s13-t05','teacher','retry','RULE'],
  ['hello','s07-t05','a backpack?','match','QWEN_SEMANTIC'],
  ['colours','s04-t03','this card is red','match','QWEN_SEMANTIC'],
  ['colours','s13-t03','ब्लू?','match','QWEN_SEMANTIC'],
  ['colours','s13-t03','that card is blue and red','retry','RULE'],
  ['colours','s04-t03','this card is not red','retry','RULE'],
 ] as const)cases.push({id:lesson+'-'+suffix+'-'+cases.length,run:async()=>{
  const isHello=lesson==='hello',step=(isHello?guidedSteps:coloursSteps).find(s=>s.id.endsWith(suffix))!
  const result=await evaluateUniversalAnswer(isHello?GUIDED_LEVEL:COLOURS_LEVEL,isHello?GUIDED_REVISION:coloursDraft.revision,step,phrase,AbortSignal.timeout(9000))
  return result?.verdict===expected&&result.source===source
 }})
 const result=await runClassroomProbes(cases,concurrency)
 const postflight=await checkSemanticCapabilities(REQUIRED_SEMANTIC_EVALUATION_POLICY)
 const passed=result.passed&&postflight.passed
 console.log(JSON.stringify({...result,preflight,postflight,passed,scope:'Synthetic local model-only probe. Not a microphone, provider latency, or school capacity certificate.'},null,2))
 if(!passed)process.exitCode=1
}
void main().catch(()=>{console.error('Phase 9 local synthetic probe unavailable');process.exitCode=1})
