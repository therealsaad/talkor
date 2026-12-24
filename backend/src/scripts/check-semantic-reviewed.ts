import {semanticMode} from '../services/semantic-answer-evaluator'
import {checkSemanticCapabilities,REQUIRED_SEMANTIC_EVALUATION_POLICY} from '../services/semantic-capabilities'
import {universalSemanticEnabled} from '../services/universal-semantic-answer'
import {runReviewedSemanticAcceptance} from '../services/semantic-reviewed-acceptance'
import {warmQwen} from '../services/qwen-warmup.service'
async function main(){
 if(process.env.TALKORA_SEMANTIC_LIVE_CHECK!=='YES'||semanticMode()!=='shadow'||!universalSemanticEnabled()||
  process.env.TALKORA_CLASS2_SEMANTIC_STAFF_ENABLED!=='true'||process.env.TALKORA_SEMANTIC_NEGATIVE_PROBE_ENABLED!=='true'){
  console.error('Reviewed acceptance requires shadow mode and synthetic staff opt-in');process.exitCode=1;return
 }
 const preflight=await checkSemanticCapabilities(REQUIRED_SEMANTIC_EVALUATION_POLICY)
 if(!preflight.passed||!await warmQwen()){console.error(JSON.stringify({preflight,passed:false,studentReleaseCertified:false}));process.exitCode=1;return}
 const report=await runReviewedSemanticAcceptance()
 const postflight=await checkSemanticCapabilities(REQUIRED_SEMANTIC_EVALUATION_POLICY)
 const passed=report.passed&&postflight.passed
 console.log(JSON.stringify({...report,preflight,postflight,passed},null,2))
 if(!passed)process.exitCode=1
}
void main().catch(()=>{console.error('Reviewed semantic acceptance unavailable');process.exitCode=1})
