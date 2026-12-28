import {cloudDeploymentChecks,validateCloudDeployment} from '../../src/config/cloud-deployment'

const valid={
 NODE_ENV:'production',JWT_SECRET:'j'.repeat(40),TALKORA_SERVICE_KEY:'b'.repeat(40),
 MONGODB_URI:'mongodb+srv://cluster0.2klzqi0.mongodb.net/test',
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
test('cloud rejects other cluster and database targets',()=>{
 for (const uri of ['mongodb+srv://cluster0.2klzqi0.mongodb.net/talkora','mongodb+srv://other.mongodb.net/test','mongodb://localhost:27017/test']) {
  expect(()=>validateCloudDeployment({...valid,MONGODB_URI:uri})).toThrow(/mongodb_uri/)
 }
 expect(()=>validateCloudDeployment({...valid,MONGODB_DATABASE:'talkora'})).toThrow(/mongodb_uri/)
 expect(()=>validateCloudDeployment({...valid,MONGODB_URI:'mongodb+srv://cluster0.2klzqi0.mongodb.net/?authSource=admin'})).not.toThrow()
})

test('missing media credentials, insecure origins and additional replicas fail closed',()=>{
 for(const patch of [{AWS_S3_BUCKET:''},{TALKORA_CLASS1_AI_URL:'http://brain.example.invalid'},{TALKORA_BRAIN_REMOTE_APPROVED:'NO'},{CLIENT_URL:'http://localhost:3000'},{TALKORA_EXPECTED_BACKEND_REPLICAS:'2'},{TALKORA_CLASS1_DEMO_ALL_STUDENTS:'true'}]){
  expect(()=>validateCloudDeployment({...valid,...patch})).toThrow('Cloud deployment configuration invalid:')
 }
 expect(()=>validateCloudDeployment({...valid,TALKORA_CLASS1_AI_URL:'http://127.0.0.1:8002'})).toThrow(/approved_brain_origin/)
 expect(()=>validateCloudDeployment({...valid,TALKORA_CLASS1_AI_URL:'http://127.0.0.1:8002',TALKORA_BRAIN_COLOCATED:'YES'})).not.toThrow()
 expect(JSON.stringify(cloudDeploymentChecks(valid))).not.toContain(valid.JWT_SECRET)
})

test('cloud production cannot accidentally launch in shadow or with Class 2 evaluation disabled',()=>{
 expect(()=>validateCloudDeployment({...valid,TALKORA_SEMANTIC_EVALUATION_MODE:'shadow'})).toThrow(/semantic_authority/)
 expect(()=>validateCloudDeployment({...valid,TALKORA_CLASS2_SEMANTIC_STAFF_ENABLED:'false'})).toThrow(/semantic_authority/)
})
