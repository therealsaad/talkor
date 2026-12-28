import {env} from '../config/env'
import {semanticMode} from '../services/semantic-answer-evaluator'
import {universalSemanticEnabled} from '../services/universal-semantic-answer'
import {runHelloLessonWideAcceptance} from '../services/semantic-hello-acceptance'
async function main(){
 if(process.env.TALKORA_SEMANTIC_LIVE_CHECK!=='YES'||!universalSemanticEnabled()||semanticMode()!=='shadow'||
  process.env.TALKORA_HELLO_LESSON_WIDE_ENABLED!=='true'||process.env.TALKORA_SEMANTIC_RECALL_ENABLED!=='true'||
  process.env.TALKORA_SEMANTIC_NEGATIVE_PROBE_ENABLED!=='true'||(process.env.TALKORA_SERVICE_KEY||env.talkoraServiceKey).length<32){
  console.error('Set shadow mode, synthetic acceptance opt-in, universal, lesson-wide, recall and negative probe flags and shared service key.')
  process.exitCode=1;return
 }
 const result=await runHelloLessonWideAcceptance()
 console.log(JSON.stringify(result,null,2))
 if(!result.passed)process.exitCode=1
}
void main().catch(()=>{console.error('Hello lesson-wide acceptance unavailable');process.exitCode=1})
