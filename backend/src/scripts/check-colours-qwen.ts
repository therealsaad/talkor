/** Local, synthetic model-only acceptance. No database, STT, TTS or student data. */
import { performance } from 'node:perf_hooks'
import { brainOrigin } from '../config/voice-service-origins'
import { env } from '../config/env'
import { coloursDraft, COLOURS_LEVEL } from '../curriculum/spoken-v2/colours-authoring'
import { coloursBrainEncouragement } from '../services/colours-brain-encouragement'
import { teacherContractVersion } from '../services/teacher-brain-client'

async function main() {
 if (env.isProd || process.env.TALKORA_COLOURS_QWEN_TEST_ACK !== 'LOCAL_SYNTHETIC') throw Error('Use LOCAL_SYNTHETIC acknowledgement on a non-production brain')
 if (teacherContractVersion() !== 'teacher-turn-v2' || process.env.TALKORA_COLOURS_QWEN_ENABLED !== 'true') throw Error('Enable the v2 contract and Colours Qwen flag')
 if ((process.env.TALKORA_SERVICE_KEY || env.talkoraServiceKey).length < 32) throw Error('Configure your existing local brain service key; do not print or share it')
 const readiness = await fetch(brainOrigin()+'/v1/brain/ready', {redirect:'error',headers:{'X-Talkora-Service-Key':process.env.TALKORA_SERVICE_KEY||env.talkoraServiceKey},signal:AbortSignal.timeout(20000)})
 if (!readiness.ok) throw Error('Local brain readiness failed (HTTP '+readiness.status+')')
 const normal = coloursDraft.sessions.filter(s=>!s.independent&&!s.recall).flatMap(s=>s.turns).find(t=>t.listenAfter)
 const independent = coloursDraft.sessions.filter(s=>s.independent||s.recall).flatMap(s=>s.turns).find(t=>t.listenAfter)
 if (!normal || !independent) throw Error('Both supported and independent speaking steps are required')
 const rows: {scope:string;locale:string;category:string;result:string;ms:number}[]=[]
 for (const [scope,step] of [['supported',normal],['independent',independent]] as const) {
  for (const locale of ['en','hi','mr'] as const) {
   for (const accepted of [true,false]) {
    const start=performance.now()
    const reply=await coloursBrainEncouragement(step.id,accepted,locale,AbortSignal.timeout(9000))
    rows.push({scope,locale,category:accepted?'accepted':'retry',result:reply?'VALIDATED_QWEN':'FALLBACK_OR_FAILURE',ms:Math.round(performance.now()-start)})
   }
  }
 }
 const validated=rows.filter(row=>row.result==='VALIDATED_QWEN').length
 console.log(JSON.stringify({lessonId:COLOURS_LEVEL,revision:coloursDraft.revision,contract:teacherContractVersion(),validated,total:rows.length,rows,scope:'Synthetic live model probe, not classroom acceptance; no student data'},null,2))
 if(validated!==rows.length)process.exitCode=1
}
void main().catch(error=>{console.error(error instanceof Error?error.message:'Colours Qwen acceptance failed');process.exitCode=1})
