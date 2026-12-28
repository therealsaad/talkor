import mongoose from 'mongoose'
import {env} from '../config/env'
import {School} from '../models/School'
import {Student} from '../models/Student'
import {GuidedSchoolRelease,GuidedStudentConsent} from '../models/GuidedSchoolRelease'
import {GUIDED_REVISION,guidedSteps} from '../curriculum/spoken-v2/guided-classroom'
import {schoolReleaseApproved,studentConsentApproved,schoolRolloutConfigured} from '../services/guided-school-release-policy'
import {sharedRateLimitsEnabled} from '../middleware/mongo-rate-limit-store'
import {publishedHelloForStudent} from '../services/spoken-v2-release'

async function main(){
 const schoolId=process.env.TALKORA_GUIDED_AUDIT_SCHOOL_ID||''
 if(!/^[a-f0-9]{24}$/i.test(schoolId))throw Error('Select exactly one authorized school for the audit')
 await mongoose.connect(env.mongodbUri,{autoCreate:false,autoIndex:false,serverSelectionTimeoutMS:10000})
 if(!await School.exists({_id:schoolId,status:'active'}))throw Error('Selected school is not active')
 const now=new Date()
 const release=await GuidedSchoolRelease.findById(schoolId).lean()
 const approved=schoolReleaseApproved(release,GUIDED_REVISION,process.env.TALKORA_GUIDED_PILOT_REVIEW_HASH||'',now)
 const students=await Student.find({schoolId,grade:1,status:'active'}).select('_id').lean()
 const consents=await GuidedStudentConsent.find({schoolId,revision:GUIDED_REVISION,status:'APPROVED',expiresAt:{$gt:now}}).select('studentId revision status expiresAt').lean()
 const ids=new Set(consents.filter(c=>studentConsentApproved(c,GUIDED_REVISION,now)).map(c=>String(c.studentId)))
 const consented=students.filter(s=>ids.has(String(s._id)))
 // Publication is grade-wide under the current registry. No writes, audio
 // requests, student names, IDs, or consent details in the report.
 const published=students.length>0&&!!await publishedHelloForStudent(String(students[0]._id),schoolId)
 const configured=schoolRolloutConfigured(process.env),shared=sharedRateLimitsEnabled()
 const report={revision:GUIDED_REVISION,steps:guidedSteps.length,activeClass1Students:students.length,consentedStudents:consented.length,schoolReleaseApproved:approved,published,configured,sharedRateLimits:shared,policyEligible:approved&&published&&configured&&shared?consented.length:0,providerConfiguration:env.speechProvider==='sarvam'&&env.sarvamSttModel==='saaras:v4'&&!!env.sarvamApiKey.trim()&&!!env.azureSpeechKey.trim(),note:'Read-only policy audit. No live device, safety or capacity certification.'}
 console.log(JSON.stringify(report,null,2))
 if(!approved||!published||!configured||!shared||!students.length||consented.length!==students.length||!report.providerConfiguration)process.exitCode=1
}
main().catch(()=>{console.error('SCHOOL_GUIDED_CHECK_FAILED: verify authorized school selection and local database connectivity');process.exitCode=1}).finally(()=>mongoose.disconnect().catch(()=>undefined))
