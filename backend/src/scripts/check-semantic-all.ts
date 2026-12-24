import {semanticMode} from '../services/semantic-answer-evaluator'
import {universalSemanticEnabled} from '../services/universal-semantic-answer'
import {checkSemanticCapabilities,REQUIRED_SEMANTIC_EVALUATION_POLICY} from '../services/semantic-capabilities'
import {runExpandedSemanticAcceptance} from '../services/semantic-expanded-acceptance'
import {runHelloLessonWideAcceptance,runColoursLessonWideAcceptance,runComposedPictureAcceptance,runComposedClassroomAcceptance} from '../services/semantic-hello-acceptance'
import {semanticCurriculumReadiness} from '../services/semantic-curriculum-readiness'
import {runReviewedSemanticAcceptance} from '../services/semantic-reviewed-acceptance'
import {runDraftSemanticAcceptance} from '../services/semantic-draft-acceptance'
import {warmQwen} from '../services/qwen-warmup.service'

async function main(){
 const flags=['TALKORA_QWEN_FIRST_VALIDATION_ENABLED','TALKORA_SEMANTIC_MULTILINGUAL_ENABLED','TALKORA_CLASS2_SEMANTIC_STAFF_ENABLED',
  'TALKORA_HELLO_LESSON_WIDE_ENABLED','TALKORA_COLOURS_LESSON_WIDE_ENABLED','TALKORA_SEMANTIC_RECALL_ENABLED','TALKORA_SEMANTIC_NEGATIVE_PROBE_ENABLED']
 const missing=flags.filter(k=>process.env[k]!=='true')
 if(process.env.TALKORA_SEMANTIC_LIVE_CHECK!=='YES'||!universalSemanticEnabled()||semanticMode()!=='shadow'||missing.length){
  console.error(JSON.stringify({reason:'requires_shadow_and_synthetic_opt_in',missing}));process.exitCode=1;return
 }
 const preflight=await checkSemanticCapabilities(REQUIRED_SEMANTIC_EVALUATION_POLICY)
 if(!preflight.passed){console.error(JSON.stringify({preflight,passed:false,studentReleaseCertified:false}));process.exitCode=1;return}
 const warmupPassed=await warmQwen()
 if(!warmupPassed){console.error(JSON.stringify({preflight,warmupPassed,reason:'canonical_runner_not_ready',passed:false,studentReleaseCertified:false}));process.exitCode=1;return}
 const expanded=await runExpandedSemanticAcceptance()
 const hello=await runHelloLessonWideAcceptance()
 const colours=await runColoursLessonWideAcceptance()
 const composed=await runComposedPictureAcceptance()
 const classroom=await runComposedClassroomAcceptance()
 const reviewed=await runReviewedSemanticAcceptance()
 const drafts=process.env.TALKORA_CURRICULUM_SEMANTIC_STAFF_ENABLED==='true'?await runDraftSemanticAcceptance():null
 const postflight=await checkSemanticCapabilities(REQUIRED_SEMANTIC_EVALUATION_POLICY)
 const passed=expanded.passed&&hello.passed&&colours.passed&&composed.passed&&classroom.passed&&reviewed.passed&&(drafts?.passed??true)&&postflight.passed
 // A failed run must be diagnosable without scrolling hundreds of cases or printing learner speech.
 const groups={baseline:expanded.baseline.checks,multilingual:expanded.multilingualChecks,negative:expanded.negativeChecks,
  hello:hello.checks,colours:colours.checks,composed:composed.checks,classroom:classroom.checks,reviewed:reviewed.checks,drafts:drafts?.checks??[]}
 const failedChecks=Object.entries(groups).flatMap(([suite,checks])=>checks.filter(c=>!c.passed).map(c=>({suite,...c})))
 console.log(JSON.stringify({preflight,warmupPassed,postflight,expanded,hello,colours,composed,classroom,reviewed,drafts,universalDraftInferenceVerified:drafts?.passed===true,curriculum:semanticCurriculumReadiness(),
  failedChecks,passed,studentReleaseCertified:false},null,2))
 if(!passed)process.exitCode=1
}
void main().catch(()=>{console.error('Combined semantic acceptance unavailable');process.exitCode=1})
