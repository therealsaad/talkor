/** Read-only, authenticated effective configuration probe. Never enables flags,
 * makes a Qwen inference, accesses a student or grants release. */
import {checkSemanticCapabilities,localQwenFirstConfiguration,REQUIRED_SEMANTIC_EVALUATION_POLICY,requiredBrainSemanticFlags} from '../services/semantic-capabilities'
async function main(){
 const local=localQwenFirstConfiguration()
 const remote=await checkSemanticCapabilities(REQUIRED_SEMANTIC_EVALUATION_POLICY,requiredBrainSemanticFlags({...process.env,TALKORA_HELLO_LESSON_WIDE_ENABLED:'true',TALKORA_COLOURS_LESSON_WIDE_ENABLED:'true',TALKORA_SEMANTIC_RECALL_ENABLED:'true'}))
 const passed=local.passed&&remote.passed
 console.log(JSON.stringify({local,remote,passed,inferenceVerified:false,studentReleaseCertified:false,
  note:'Warmup and registry parity alone are not live semantic acceptance. Shadow mode records but does not authorize model-based advancement.'},null,2))
 if(!passed)process.exitCode=1
}
void main().catch(()=>{console.error('Semantic runtime configuration check unavailable');process.exitCode=1})
