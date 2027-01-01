/** Versioned publication. Dry run by default; never mutates old lessons or history. */
import mongoose from 'mongoose'
import { assertStandalonePublicationAllowed } from '../config/standalone-publication'
import { env } from '../config/env'
import { CurriculumClass } from '../models/CurriculumClass'
import { Level } from '../models/Level'
import { Lesson } from '../models/Lesson'
import { HELLO_RELEASE,HELLO_EXPERIENCE,helloReleaseLessonId } from '../services/spoken-v2-release'
import { readHelloNarration } from '../services/spoken-v2-fixed-narration'
import { helloPreviewPrompts } from '../curriculum/spoken-v2/hello-preview'
async function main(){
 const apply=process.argv.includes('--publish')
 const rollback=process.argv.includes('--rollback')
 if(apply&&rollback)throw Error('Choose publish or rollback')
 assertStandalonePublicationAllowed(apply||rollback)
 await mongoose.connect(env.mongodbUri)
 try{
  const grade=await CurriculumClass.findOne({grade:1,status:'active'}).select('_id').lean()
  if(!grade)throw Error('Existing active Class 1 is required')
  const level=await Level.findOne({classId:grade._id,number:1,status:'active',availability:'PUBLISHED'}).select('_id').lean()
  if(!level)throw Error('Existing published Class 1 Level 1 is required')
  const identity={levelId:level._id,'settings.spokenV2Release':HELLO_RELEASE}
  const previous=await Lesson.find(identity).select('_id status').limit(2).lean()
  if(previous.length>1)throw Error('Duplicate release; repair before publishing')
  if(rollback){
   if(process.env.TALKORA_SPOKEN_V2_PUBLISH!=='YES')throw Error('Explicit publication opt-in required')
   if(previous[0])await Lesson.updateOne({_id:previous[0]._id,...identity},{$set:{status:'draft','settings.studentPlayable':false}})
   console.log('Rolled back Hello and Me; existing lessons and progress untouched');return
  }
  console.log('Verifying all 16 Priya v2 S3 assets')
  for(const prompt of helloPreviewPrompts){await readHelloNarration(prompt.id,'v2');console.log('VERIFIED',prompt.id)}
  console.log(JSON.stringify({release:HELLO_RELEASE,grade:1,level:1,mode:apply?'PUBLISH':'DRY_RUN',sessions:helloPreviewPrompts.length,previous:previous[0]?.status??'absent'}))
  if(!apply)return
  if(process.env.TALKORA_SPOKEN_V2_PUBLISH!=='YES'||process.env.TALKORA_SPOKEN_V2_RELEASE_CHECKED!=='YES')throw Error('School/operator voice privacy and UI/device acceptance required before release')
  if(env.speechProvider!=='sarvam'||env.sarvamSttModel!=='saaras:v4'||!env.sarvamApiKey.trim()||!env.azureSpeechKey.trim())throw Error('Existing Sarvam v4 and Azure credentials required')
  const lesson={levelId:level._id,title:'Hello and Me',subtitle:'Spoken English • Class 1',order:1,estimatedMinutes:7,xpReward:0,status:'active' as const,settings:{experienceId:HELLO_EXPERIENCE,spokenV2Release:HELLO_RELEASE,narrationRevision:'v2',studentPlayable:true,practiceOnly:true}}
  if(previous[0])await Lesson.updateOne({_id:previous[0]._id,...identity},{$set:lesson})
  else await Lesson.updateOne({_id:helloReleaseLessonId(level._id),...identity},{$set:lesson},{upsert:true,runValidators:true,setDefaultsOnInsert:true})
  console.log('PUBLISHED Hello and Me for existing Class 1 PINs; historical records untouched')
 }finally{await mongoose.disconnect()}
}
main().catch(e=>{console.error(e instanceof Error?e.message:'Publication failed');process.exitCode=1})
