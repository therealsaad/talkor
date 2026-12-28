import {cloudDeploymentChecks,validateCloudDeployment} from '../../src/config/cloud-deployment'

const valid={
 NODE_ENV:'production',JWT_SECRET:'j'.repeat(40),TALKORA_SERVICE_KEY:'b'.repeat(40),
 MONGODB_URI:'mongodb+srv://synthetic.example.invalid/db',
 AWS_ACCESS_KEY_ID:'fixture',AWS_SECRET_ACCESS_KEY:'fixture',AWS_REGION:'central',AWS_S3_BUCKET:'existing-fixture',
 SARVAM_API_KEY:'fixture',SPEECH_PROVIDER:'sarvam',SARVAM_STT_MODEL:'saaras:v4',
 AZURE_SPEECH_KEY:'fixture',AZURE_SPEECH_REGION:'centralindia',CONVERSATION_VOICE_PROVIDER:'azure',
 TALKORA_QWEN_EXPECTED_MODEL:'qwen3:4b-instruct',TALKORA_PRODUCTION_VOICE_GUARD:'true',TALKORA_VOICE_CAPACITY_ENABLED:'true',
 TALKORA_GUIDED_QWEN_ENABLED:'true',TALKORA_GUIDED_CONVERSATION_ENABLED:'true',
 TALKORA_UNIVERSAL_SEMANTIC_ENABLED:'true',TALKORA_QWEN_FIRST_VALIDATION_ENABLED:'true',
 TALKORA_HELLO_LESSON_WIDE_ENABLED:'true',TALKORA_COLOURS_LESSON_WIDE_ENABLED:'true',
 TALKORA_SEMANTIC_RECALL_ENABLED:'true',TALKORA_SEMANTIC_MULTILINGUAL_ENABLED:'true',
 TALKORA_CLASS2_SEMANTIC_STAFF_ENABLED:'true',TALKORA_SEMANTIC_EVALUATION_MODE:'approve',
 TALKORA_EXPECTED_BACKEND_REPLICAS:'1',TALKORA_CLOUD_DEPLOYMENT_GUARD:'YES',
 CLIENT_URL:'https://school.example.invalid',TALKORA_CLASS1_AI_URL:'https://brain.example.invalid',TALKORA_BRAIN_REMOTE_APPROVED:'YES'
}
test('config preflight reuses S3 and accepts reviewed remote brain without provider calls',()=>{
 expect(cloudDeploymentChecks(valid).every(c=>c.passed)).toBe(true)
 expect(()=>validateCloudDeployment(valid)).not.toThrow()
 expect(()=>validateCloudDeployment({})).not.toThrow()
})
test('missing media credentials, insecure origins and additional replicas fail closed',()=>{
 for(const patch of [{AWS_S3_BUCKET:''},{TALKORA_CLASS1_AI_URL:'http://brain.example.invalid'},{TALKORA_BRAIN_REMOTE_APPROVED:'NO'},{CLIENT_URL:'http://localhost:3000'},{TALKORA_EXPECTED_BACKEND_REPLICAS:'2'},{TALKORA_CLASS1_DEMO_ALL_STUDENTS:'true'}]){
  expect(()=>validateCloudDeployment({...valid,...patch})).toThrow('Cloud deployment configuration invalid:')
 }
 expect(()=>validateCloudDeployment({...valid,TALKORA_CLASS1_AI_URL:'http://127.0.0.1:8002'})).toThrow(/approved_brain_origin/)
 expect(()=>validateCloudDeployment({...valid,TALKORA_CLASS1_AI_URL:'http://127.0.0.1:8002',TALKORA_BRAIN_COLOCATED:'YES'})).not.toThrow()
 expect(JSON.stringify(cloudDeploymentChecks(valid))).not.toContain(valid.JWT_SECRET)
})

test('multiple backend replicas require encrypted shared realtime state',()=>{
 const multi={
  ...valid,
  TALKORA_EXPECTED_BACKEND_REPLICAS:'3',
  TALKORA_DISTRIBUTED_VOICE_ADMISSION_ENABLED:'true',
  TALKORA_DISTRIBUTED_REALTIME_STATE_ENABLED:'true',
  TALKORA_REDIS_STATE_ENCRYPTION_KEY:Buffer.alloc(32,3).toString('base64'),
 }
 expect(cloudDeploymentChecks(multi).every(c=>c.passed)).toBe(true)
 expect(()=>validateCloudDeployment(multi)).not.toThrow()
 expect(cloudDeploymentChecks({...multi,TALKORA_REDIS_STATE_ENCRYPTION_KEY:'bad'})
  .find(c=>c.name==='backend_replica_contract')?.passed).toBe(false)
 expect(cloudDeploymentChecks({...multi,TALKORA_PROGRESSIVE_SUPPORT_ENABLED:'true'})
  .find(c=>c.name==='backend_replica_contract')?.passed).toBe(false)
 for(const flag of [
  'TALKORA_GUIDED_PROGRESSIVE_ENABLED',
  'TALKORA_REVIEW_PROGRESSIVE_ENABLED',
  'TALKORA_COLOURS_GUIDED_PROGRESSIVE_ENABLED',
 ]){
  expect(cloudDeploymentChecks({...multi,[flag]:'true'})
   .find(c=>c.name==='backend_replica_contract')?.passed).toBe(true)
 }
})

test('cloud production cannot accidentally launch in shadow or with Class 2 evaluation disabled',()=>{
 expect(()=>validateCloudDeployment({...valid,TALKORA_SEMANTIC_EVALUATION_MODE:'shadow'})).toThrow(/semantic_authority/)
 expect(()=>validateCloudDeployment({...valid,TALKORA_CLASS2_SEMANTIC_STAFF_ENABLED:'false'})).toThrow(/semantic_authority/)
})


test('cloud student traffic requires exact provider agreement and every release approval',()=>{
 const cloud={
  ...valid,
  TALKORA_CLASS1_QWEN_PILOT:'true',
  TALKORA_CLOUD_DEPLOYMENT_GUARD:'YES',
  TALKORA_CLOUD_STUDENT_TRAFFIC_ENABLED:'YES',
  TALKORA_CLOUD_PROVIDER_TERMS_APPROVED:'YES',
  TALKORA_CLOUD_CHILD_DATA_APPROVED:'YES',
  TALKORA_CLOUD_CAPACITY_APPROVED:'YES',
  TALKORA_CLOUD_CLASSROOM_ACCEPTANCE_APPROVED:'YES',
  TALKORA_CLOUD_SCHOOL_RELEASE_APPROVED:'YES',
  TALKORA_EXPECTED_BRAIN_PROVIDER_CHAIN:'mixlayer,bytez,ollama',
  TALKORA_EXPECTED_BRAIN_PRIMARY_MODEL:'qwen/qwen3.5-4b-free',
  TALKORA_EXPECTED_BRAIN_FALLBACK_MODEL:'qwen3:4b-instruct',
  TALKORA_CLOUD_PILOT_URL:'https://synthetic-pilot.example.invalid',
 }
 expect(cloudDeploymentChecks(cloud).every(c=>c.passed)).toBe(true)
 expect(()=>validateCloudDeployment(cloud)).not.toThrow()
 for(const flag of ['TALKORA_CLOUD_PROVIDER_TERMS_APPROVED','TALKORA_CLOUD_CHILD_DATA_APPROVED',
  'TALKORA_CLOUD_CAPACITY_APPROVED','TALKORA_CLOUD_CLASSROOM_ACCEPTANCE_APPROVED','TALKORA_CLOUD_SCHOOL_RELEASE_APPROVED']){
  expect(()=>validateCloudDeployment({...cloud,[flag]:'NO'})).toThrow(/cloud_provider_release/)
 }
 expect(()=>validateCloudDeployment({...cloud,TALKORA_EXPECTED_BRAIN_PROVIDER_CHAIN:'bytez,mixlayer,ollama'})).toThrow(/cloud_provider_release/)
 expect(()=>validateCloudDeployment({...cloud,TALKORA_EXPECTED_BRAIN_PRIMARY_MODEL:'qwen/qwen3-4b'})).toThrow(/cloud_provider_release/)
 expect(()=>validateCloudDeployment({...cloud,TALKORA_CLASS1_AI_URL:'https://synthetic-pilot.example.invalid'})).toThrow(/cloud_provider_release/)
})
