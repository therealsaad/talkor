import type { Server } from 'node:http'
import { brainOrigin } from '../config/voice-service-origins'
import { env } from '../config/env'
import { logger } from '../utils/logger'
import { capacityInt } from '../providers/voice/azure-capacity'
import { CANONICAL_QWEN_MODEL } from '../config/qwen-runtime'
import { productionClassroomSemanticConfiguration } from '../config/semantic-runtime'
import { REQUIRED_SEMANTIC_EVALUATION_POLICY,requiredBrainSemanticFlags,expectedCloudProviderChain,verifySemanticCapabilities } from './semantic-capabilities'

export const productionVoiceGuard = () => process.env.TALKORA_PRODUCTION_VOICE_GUARD === 'true'

/** This guard applies to the new voice deployment, not legacy installations. */
export function validateVoiceRelease(config: NodeJS.ProcessEnv = process.env) {
  if (config.TALKORA_PRODUCTION_VOICE_GUARD !== 'true') return
  const issues: string[] = []
  const secret = (name: string) => {
    const value = config[name]?.trim() || ''
    if (value.length < 32 || /^(test|demo|change.?me|replace.?me|placeholder)/i.test(value)) issues.push(name)
  }
  secret('JWT_SECRET')
  secret('TALKORA_SERVICE_KEY')
  if (config.JWT_SECRET?.trim() === config.TALKORA_SERVICE_KEY?.trim()) issues.push('distinct JWT and bridge secrets')
  for (const name of ['MONGODB_URI','AZURE_SPEECH_KEY','SARVAM_API_KEY']) if (!config[name]?.trim()) issues.push(name)
  for (const [name,value] of Object.entries({
    SPEECH_PROVIDER:'sarvam', SARVAM_STT_MODEL:'saaras:v4',
    TALKORA_VOICE_CAPACITY_ENABLED:'true',
  })) if (config[name] !== value) issues.push(name)
  if (config.CLASS2_SHARED_BRAIN_ENABLED !== 'true') issues.push('CLASS2_SHARED_BRAIN_ENABLED')
  if (config.TALKORA_CLASS1_QWEN_PILOT !== 'true') issues.push('TALKORA_CLASS1_QWEN_PILOT')
  if (config.CLASS2_LOCAL_QWEN_ENABLED === 'true') issues.push('CLASS2_LOCAL_QWEN_ENABLED must be off (bypasses Python admission)')
  try {
    const origin=new URL(brainOrigin(config))
    const local=['127.0.0.1','localhost','[::1]'].includes(origin.hostname)
    if (!local && config.TALKORA_BRAIN_REMOTE_APPROVED !== 'YES') issues.push('TALKORA_BRAIN_REMOTE_APPROVED')
    if (local && config.TALKORA_CLASS1_AI_URL && origin.port!=='8002') issues.push('TALKORA_CLASS1_AI_URL')
  } catch { issues.push('TALKORA_CLASS1_AI_URL') }
  if (config.NODE_ENV === 'production' && config.CLASS2_LOCAL_REAL_VOICE === 'true') issues.push('CLASS2_LOCAL_REAL_VOICE')
  if (config.CONVERSATION_VOICE_PROVIDER && config.CONVERSATION_VOICE_PROVIDER !== 'azure') issues.push('CONVERSATION_VOICE_PROVIDER')
  if (config.TALKORA_UNIVERSAL_VOICE_ENABLED === 'true') {
    const canonical = /^g(?:0[0-9]|10)-l(?:0[1-9]|10)$/
    const levels = (value?: string) => (value || '').split(',').map(v => v.trim()).filter(Boolean)
    const voice = levels(config.TALKORA_UNIVERSAL_VOICE_LEVELS)
    const brain = levels(config.TALKORA_SHARED_BRAIN_LEVELS)
    if (config.TALKORA_SHARED_BRAIN_ENABLED !== 'true' || config.TALKORA_REALTIME_STT_ENABLED !== 'true') issues.push('universal voice requires shared brain and realtime STT')
    if ([...voice,...brain].some(key => !canonical.test(key)) || voice.some(key => !brain.includes(key))) issues.push('universal voice requires exact reviewed level allowlists')
  }
  const distributedStateKey=(config.TALKORA_REDIS_STATE_ENCRYPTION_KEY||'').trim()
  const decodedDistributedStateKey=Buffer.from(distributedStateKey,'base64')
  const distributedStateReady=config.TALKORA_DISTRIBUTED_VOICE_ADMISSION_ENABLED==='true'&&
    config.TALKORA_DISTRIBUTED_REALTIME_STATE_ENABLED==='true'&&
    decodedDistributedStateKey.length===32&&decodedDistributedStateKey.toString('base64')===distributedStateKey
  const expectedReplicas=Number(config.TALKORA_EXPECTED_BACKEND_REPLICAS)
  const replicaContract=expectedReplicas===1||
    (Number.isInteger(expectedReplicas)&&expectedReplicas>1&&distributedStateReady)
  const guidedRealtimeRequested=config.TALKORA_GUIDED_REALTIME_STT_ENABLED==='true'||
    config.TALKORA_COLOURS_GUIDED_REALTIME_STT_ENABLED==='true'
  const realtimeRequested=config.TALKORA_REALTIME_STT_ENABLED==='true'||guidedRealtimeRequested
  if(config.TALKORA_REVIEW_REALTIME_STT_ENABLED==='true'){
    if(config.TALKORA_REALTIME_STT_ENABLED!=='true')issues.push('TALKORA_REALTIME_STT_ENABLED')
    if(config.TALKORA_REVIEW_VOICE_RUNTIME_ENABLED!=='true')issues.push('TALKORA_REVIEW_VOICE_RUNTIME_ENABLED')
  }
  if(realtimeRequested){
    if(config.TALKORA_REALTIME_STT_PRODUCTION_APPROVED!=='YES')issues.push('TALKORA_REALTIME_STT_PRODUCTION_APPROVED')
    if(config.TALKORA_VOICE_CAPACITY_ENABLED!=='true')issues.push('TALKORA_VOICE_CAPACITY_ENABLED')
    if(!replicaContract)issues.push('TALKORA_EXPECTED_BACKEND_REPLICAS=1 unless encrypted distributed realtime state is enabled')
  }
  if(guidedRealtimeRequested){
    if(config.TALKORA_REALTIME_STT_ENABLED!=='true')issues.push('TALKORA_REALTIME_STT_ENABLED')
    if(config.TALKORA_GUIDED_REALTIME_STT_ENABLED!=='true')issues.push('TALKORA_GUIDED_REALTIME_STT_ENABLED')
    if(config.TALKORA_GUIDED_REALTIME_PRODUCTION_APPROVED!=='YES')issues.push('TALKORA_GUIDED_REALTIME_PRODUCTION_APPROVED')
  }
  if (issues.length) throw new Error('Voice release configuration invalid: ' + issues.join(', '))
  capacityInt('TALKORA_SARVAM_REST_MAX_ACTIVE',4,1,32)
  capacityInt('TALKORA_SARVAM_REST_MAX_QUEUED',4,0,32)
  capacityInt('TALKORA_SARVAM_REST_QUEUE_WAIT_MS',250,50,2000)
}

export class VoiceLifecycle {
  draining = false
  private brainReady = false
  private checked = 0
  private pending: Promise<void> | undefined
  private timer: ReturnType<typeof setInterval> | undefined
  constructor(private dbConnected: () => boolean, private probe: () => Promise<boolean>, private clock = Date.now) {}
  coreReady() { return !this.draining && this.dbConnected() }
  voiceReady() { return this.coreReady() && this.brainReady && this.checked > 0 && this.clock() - this.checked <= 15_000 }
  refresh(): Promise<void> {
    if (this.draining) return Promise.resolve()
    if (this.pending) return this.pending
    this.pending = Promise.resolve().then(this.probe).then(ready => {
      if (!this.draining) {
        const changed = ready !== this.brainReady
        this.brainReady = ready === true; this.checked = this.clock()
        if (changed) logger.info('Local brain readiness changed', { ready:this.brainReady })
      }
    }).catch(() => {
      if (!this.draining) {
        if (this.brainReady) logger.warn('Local brain readiness unavailable')
        this.brainReady=false; this.checked=this.clock()
      }
    }).finally(() => { this.pending=undefined })
    return this.pending
  }
  start() {
    if (this.timer || this.draining) return
    void this.refresh()
    this.timer=setInterval(() => { void this.refresh() },5000)
    this.timer.unref?.()
  }
  beginDrain() {
    this.draining=true; this.brainReady=false
    clearInterval(this.timer); this.timer=undefined
  }
}
/** Probe the same server-owned origin used by teaching/semantic calls. */
export async function probeLocalBrain(fetcher: typeof fetch = fetch, config:NodeJS.ProcessEnv=process.env): Promise<boolean> {
  const key=(config.TALKORA_SERVICE_KEY||'').trim()
  if(key.length<32)return false
  try{
    const result=await fetcher(brainOrigin(config)+'/v1/brain/ready',{
      headers:{'X-Talkora-Service-Key':key}, redirect:'error', signal:AbortSignal.timeout(3000),
    })
    if(!result.ok){ await result.body?.cancel().catch(()=>undefined); return false }
    if((await result.json() as {ready?:unknown}).ready!==true)return false
    if(config.TALKORA_CLOUD_DEPLOYMENT_GUARD!=='YES')return true
    // A warm model is not enough: the deployed evaluator must have the same
    // registry, policy and enabled scopes as the student-facing backend.
    if(config.TALKORA_QWEN_EXPECTED_MODEL!==CANONICAL_QWEN_MODEL||!productionClassroomSemanticConfiguration(config).passed)return false
    const capabilities=await fetcher(brainOrigin(config)+'/v2/brain/semantic-capabilities',{
      headers:{'X-Talkora-Service-Key':key},redirect:'error',signal:AbortSignal.timeout(3000),
    })
    if(!capabilities.ok){await capabilities.body?.cancel().catch(()=>undefined);return false}
    return verifySemanticCapabilities(await capabilities.json(),CANONICAL_QWEN_MODEL,REQUIRED_SEMANTIC_EVALUATION_POLICY,requiredBrainSemanticFlags(config),expectedCloudProviderChain(config)).passed
  }catch{return false}
}

/** Stop accepting new HTTP connections, then force-close remaining HTTP
 * connections at the deadline. WebSocket cleanup belongs to the caller. */
export async function drainHttp(server: Server, timeoutMs=15_000): Promise<boolean> {
  return new Promise(resolve=>{
    let finished=false
    const finish=(clean:boolean)=>{if(finished)return;finished=true;clearTimeout(timer);resolve(clean)}
    const timer=setTimeout(()=>{server.closeAllConnections();finish(false)},timeoutMs)
    server.close(error=>finish(!error))
    server.closeIdleConnections()
  })
}
