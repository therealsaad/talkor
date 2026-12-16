/**
 * Local supervised pilot preflight. No student PINs, raw speech, tokens,
 * database writes, S3 writes or Azure/Sarvam calls. Optional local Qwen test.
 */
import mongoose from 'mongoose'
import {env} from '../config/env'
import {Student} from '../models/Student'
import {School} from '../models/School'
import {guidedAccess,verifyGuidedAudio} from '../services/guided-classroom-access'
import {readSpokenNarration} from '../services/spoken-v2-fixed-narration'
import {guidedSteps} from '../curriculum/spoken-v2/guided-classroom'
import {chooseGuidedCoachAction} from '../services/guided-classroom-coach'
import {classroomGreeting} from '../curriculum/spoken-v2/classroom-greetings'
import {AzureVoiceProvider} from '../providers/voice/AzureVoiceProvider'
import {spokenLanguage} from '../curriculum/spoken-v2/spoken-language-support'
import {hasExpectedAudioHeader} from '../services/voice-audio-format'
import {guidedConversation,guidedSocialReply} from '../services/guided-classroom-conversation'
import {ApiError} from '../utils/ApiError'
import {teacherContractVersion} from '../services/teacher-brain-client'

async function main(){
 if(env.isProd)throw Error('Run the supervised preflight in a local development environment')
 const id=(process.env.TALKORA_GUIDED_PILOT_STUDENT_IDS||'').trim()
 if(!/^[a-f0-9]{24}$/i.test(id))throw Error('Configure exactly one authorized Class 1 test student ID')
 if(process.env.TALKORA_GUIDED_PILOT_ENABLED!=='YES'||! /^[a-f0-9]{64}$/.test(process.env.TALKORA_GUIDED_PILOT_REVIEW_HASH||''))throw Error('Configure the pilot flag and reviewed audio hash')
 if(env.speechProvider!=='sarvam'||env.sarvamSttModel!=='saaras:v4'||!env.sarvamApiKey.trim()||!env.azureSpeechKey.trim())throw Error('Sarvam v4 and Azure credentials must be configured')
 console.log('PASS: speech provider configuration (not a live synthesis test)')
 await mongoose.connect(env.mongodbUri,{autoIndex:false,autoCreate:false,serverSelectionTimeoutMS:10000})
 const student=await Student.findOne({_id:id,grade:1,status:'active'}).select('_id schoolId').lean()
 if(!student||!await School.exists({_id:student.schoolId,status:'active'}))throw Error('Active authorized Class 1 test student required')
 const start=Date.now()
 const access=await guidedAccess({id:String(student._id),schoolId:String(student.schoolId),role:'STUDENT'})
 console.log('PASS: published access and all '+guidedSteps.length+' reviewed S3 metadata entries; '+(Date.now()-start)+' ms')
 if(access.step){
  const audio=await readSpokenNarration(access.step.line)
  verifyGuidedAudio(access,access.step,audio.audioBase64)
  console.log('PASS: current WAV bytes match review hash; next step '+(access.cursor+1)+'/'+guidedSteps.length)
 }else console.log('PASS: all guided steps already completed')
 if(process.argv.includes('--qwen')){
  const step=guidedSteps.find(s=>s.listenAfter&&!s.independent)!
  const qwenStart=Date.now()
  const action=await chooseGuidedCoachAction(step,'en','help',true,new AbortController().signal)
  if(!action)throw Error('Qwen guided coach did not return a permitted action; verify port 8002, flags and shared service key')
  console.log('PASS: real local Qwen action '+action+'; '+(Date.now()-qwenStart)+' ms')
 }
 if(process.argv.includes('--conversation')){
  const step=guidedSteps.find(s=>s.id.endsWith('s01-t04'))!
  const start=Date.now()
  const reply=await guidedConversation(step,'Assalamualaikum','en',new AbortController().signal)
  if(!reply)throw Error('Qwen conversational reply failed; verify both conversation flags, shared service key, updated Python and Ollama')
  console.log('PASS: real Qwen conversation ['+teacherContractVersion()+']; '+(Date.now()-start)+' ms; '+reply)
 }
 if(process.argv.includes('--live-greetings')){
  // Explicit paid Azure smoke on synthetic greetings only; never student speech.
  const step=guidedSteps.find(s=>s.id.endsWith('s04-t06'))!
  for(const [text,locale] of [['Assalamualaikum','en'],['आप कैसे हैं','hi'],['नमस्कार','mr']] as const){
   const greeting=classroomGreeting(text,locale)!
   const started=Date.now()
   const response=await guidedSocialReply(step,greeting,new AbortController().signal)
   if(response.source!=='QWEN_CONVERSATION')throw Error('Qwen social response fell back; check model, flags and bridge')
   const speech=await new AzureVoiceProvider().synthesizeStream(response.reply,{conversation:true,class1Lesson:true,language:spokenLanguage(greeting.locale),persistent:true})
   const reader=speech.body.getReader(),chunks:Uint8Array[]=[]
   let length=0
   try{while(true){const part=await reader.read();if(part.done)break;length+=part.value.byteLength;if(length>2*1024*1024)throw Error('Qwen greeting audio too large');chunks.push(part.value)}}
   finally{await reader.cancel().catch(()=>undefined);reader.releaseLock()}
   const bytes=Buffer.concat(chunks)
   if(!hasExpectedAudioHeader(bytes,speech.contentType))throw Error('Qwen greeting Azure audio invalid')
   console.log('PASS: QWEN_CONVERSATION + Azure; '+greeting.locale+'; '+(Date.now()-started)+' ms; '+bytes.length+' bytes; '+response.reply)
  }
 }
 console.log('READY FOR SUPERVISED BROWSER TEST (no learning progress changed)')
}
main().catch(error=>{
 console.error('GUIDED_CHECK_FAILED:',error instanceof ApiError?error.message:error instanceof Error&&/^(Run the|Configure|Sarvam|Active|Qwen)/.test(error.message)?error.message:'Check local MongoDB, S3 and provider connectivity')
 process.exitCode=1
}).finally(()=>mongoose.disconnect().catch(()=>undefined))
