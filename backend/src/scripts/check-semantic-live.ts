/** Explicit operator-only synthetic live check: no student data, database, audio or release writes. */
import {universalSemanticEnabled} from '../services/universal-semantic-answer'
import {semanticMode} from '../services/semantic-answer-evaluator'
import {runSemanticAcceptance} from '../services/semantic-live-check'
import {env} from '../config/env'

async function main(){
 if(process.env.TALKORA_SEMANTIC_LIVE_CHECK!=='YES'||!universalSemanticEnabled()||semanticMode()!=='shadow'||(process.env.TALKORA_SERVICE_KEY||env.talkoraServiceKey).length<32){
  console.error('Set explicit live-check opt-in, universal semantic flags, shadow mode and configured service credential.')
  process.exitCode=1;return
 }
 const args=process.argv.slice(2)
 if(args.some(a=>a!=='--all')){console.error('Only --all is supported');process.exitCode=1;return}
 const report=await runSemanticAcceptance(args.includes('--all'))
 console.log(JSON.stringify(report,null,2))
 if(!report.passed)process.exitCode=1
}
void main().catch(()=>{console.error('Synthetic semantic acceptance failed; verify configured brain service');process.exitCode=1})
