import {brainOrigin} from './voice-service-origins'
import {buildCorsOptions} from './cors-options'
import {productionClassroomSemanticConfiguration} from './semantic-runtime'
import {expectedCloudProviderChain} from '../services/semantic-capabilities'

type Check={name:string;passed:boolean}
/** Config-only preflight. No credentials, URLs, DB connection, provider calls,
 * publication changes, storage uploads or student data. */
export function cloudDeploymentChecks(config:NodeJS.ProcessEnv):Check[]{
 const checks:Check[]=[]
 const add=(name:string,passed:boolean)=>checks.push({name,passed})
 const present=(name:string)=>!!config[name]?.trim()
 const strong=(name:string)=>{const v=config[name]?.trim()||'';return v.length>=32&&!/^(test|demo|change.?me|replace.?me|placeholder)/i.test(v)}
 add('production_environment',config.NODE_ENV==='production')
 add('jwt_secret',strong('JWT_SECRET'))
 add('service_secret',strong('TALKORA_SERVICE_KEY')&&config.JWT_SECRET?.trim()!==config.TALKORA_SERVICE_KEY?.trim())
 add('mongodb_uri',/^mongodb(?:\+srv)?:\/\//.test(config.MONGODB_URI||''))
 add('s3_configuration',['AWS_ACCESS_KEY_ID','AWS_SECRET_ACCESS_KEY','AWS_REGION','AWS_S3_BUCKET'].every(present))
 add('sarvam_saaras',config.SPEECH_PROVIDER==='sarvam'&&config.SARVAM_STT_MODEL==='saaras:v4'&&present('SARVAM_API_KEY'))
 add('azure_voice',present('AZURE_SPEECH_KEY')&&present('AZURE_SPEECH_REGION')&&config.CONVERSATION_VOICE_PROVIDER==='azure')
 add('canonical_model',config.TALKORA_QWEN_EXPECTED_MODEL==='qwen3:4b-instruct')
 const cloudRequested=config.TALKORA_CLOUD_STUDENT_TRAFFIC_ENABLED==='YES'
 const approvals=['TALKORA_CLOUD_PROVIDER_TERMS_APPROVED','TALKORA_CLOUD_CHILD_DATA_APPROVED',
  'TALKORA_CLOUD_CAPACITY_APPROVED','TALKORA_CLOUD_CLASSROOM_ACCEPTANCE_APPROVED','TALKORA_CLOUD_SCHOOL_RELEASE_APPROVED']
 const expectedCloud=expectedCloudProviderChain(config)
 const expectedModel=expectedCloud?.primaryModel==='qwen/qwen3.5-4b-free'&&
  config.TALKORA_EXPECTED_BRAIN_PRIMARY_MODEL==='qwen/qwen3.5-4b-free'&&
  config.TALKORA_EXPECTED_BRAIN_PROVIDER_CHAIN==='mixlayer,bytez,ollama'&&
  config.TALKORA_EXPECTED_BRAIN_FALLBACK_MODEL==='qwen3:4b-instruct'
 const distinctOrigin=!!config.TALKORA_CLASS1_AI_URL&&
  config.TALKORA_CLASS1_AI_URL!==config.TALKORA_CLOUD_PILOT_URL
 add('cloud_provider_release',!cloudRequested||(
  config.TALKORA_CLOUD_DEPLOYMENT_GUARD==='YES'&&expectedCloud!==null&&expectedModel&&
  approvals.every(name=>config[name]==='YES')&&distinctOrigin&&
  config.TALKORA_CLASS1_QWEN_PILOT==='true'
 ))
 add('semantic_authority',productionClassroomSemanticConfiguration(config).passed)
 add('voice_guard',config.TALKORA_PRODUCTION_VOICE_GUARD==='true')
 add('voice_capacity',config.TALKORA_VOICE_CAPACITY_ENABLED==='true')
 add('no_demo_or_local_bypass',config.TALKORA_CLASS1_DEMO_ALL_STUDENTS!=='true'&&config.TALKORA_CLASS1_STUDENT_DEMO!=='true'&&config.CLASS2_LOCAL_QWEN_ENABLED!=='true')
 // Realtime can use multiple replicas only with both shared Redis features
 // enabled and the exact shared AES-256 state key configured.
 const stateKey=(config.TALKORA_REDIS_STATE_ENCRYPTION_KEY||'').trim()
 const decodedStateKey=Buffer.from(stateKey,'base64')
 const sharedRealtimeState=config.TALKORA_DISTRIBUTED_VOICE_ADMISSION_ENABLED==='true'&&
  config.TALKORA_DISTRIBUTED_REALTIME_STATE_ENABLED==='true'&&
  decodedStateKey.length===32&&decodedStateKey.toString('base64')===stateKey
 const replicas=Number(config.TALKORA_EXPECTED_BACKEND_REPLICAS)
 add('backend_replica_contract',replicas===1||(Number.isInteger(replicas)&&replicas>1&&sharedRealtimeState))
 add('port',/^[0-9]+$/.test(config.PORT||'5000')&&Number(config.PORT||5000)>0&&Number(config.PORT||5000)<=65535)
 try{
  buildCorsOptions({clientUrl:config.CLIENT_URL||'',extraClientUrls:config.CLIENT_URLS,isProd:true})
  add('https_frontend_origin',true)
 }catch{add('https_frontend_origin',false)}
 try{
  const url=new URL(brainOrigin(config)),local=['localhost','127.0.0.1','[::1]'].includes(url.hostname)
  add('approved_brain_origin',local?config.TALKORA_BRAIN_COLOCATED==='YES'&&url.port==='8002':config.TALKORA_BRAIN_REMOTE_APPROVED==='YES')
 }catch{add('approved_brain_origin',false)}
 return checks
}

export function validateCloudDeployment(config:NodeJS.ProcessEnv=process.env){
 if(config.TALKORA_CLOUD_DEPLOYMENT_GUARD!=='YES')return
 const missing=cloudDeploymentChecks(config).filter(c=>!c.passed).map(c=>c.name)
 if(missing.length)throw Error('Cloud deployment configuration invalid: '+missing.join(', '))
}
