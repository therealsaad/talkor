import {env} from '../config/env'
import {semanticMode} from '../services/semantic-answer-evaluator'
import {universalSemanticEnabled} from '../services/universal-semantic-answer'
import {runExpandedSemanticAcceptance} from '../services/semantic-expanded-acceptance'
async function main(){
 if(process.env.TALKORA_SEMANTIC_LIVE_CHECK!=='YES'||!universalSemanticEnabled()||semanticMode()!=='shadow'||
    process.env.TALKORA_SEMANTIC_MULTILINGUAL_ENABLED!=='true'||process.env.TALKORA_CLASS2_SEMANTIC_STAFF_ENABLED!=='true'||
    process.env.TALKORA_SEMANTIC_NEGATIVE_PROBE_ENABLED!=='true'||(process.env.TALKORA_SERVICE_KEY||env.talkoraServiceKey).length<32){
  console.error('Set synthetic live opt-in, shadow mode, universal, multilingual, Class 2 staff and negative probe flags, and service credential.')
  process.exitCode=1;return
 }
 const report=await runExpandedSemanticAcceptance()
 console.log(JSON.stringify(report,null,2))
 if(!report.passed)process.exitCode=1
}
void main().catch(()=>{console.error('Expanded semantic acceptance unavailable');process.exitCode=1})
