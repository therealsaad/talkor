import {Schema,model} from 'mongoose'
// Per-unit, per-school authorization; does not replace the existing Level 1 grant.
// Deployment operators own these records. No browser mutation route.
const schema=new Schema({
 schoolId:{type:Schema.Types.ObjectId,ref:'School',required:true},
 lessonId:{type:Schema.Types.ObjectId,ref:'Lesson',required:true},
 revision:{type:String,required:true},
 status:{type:String,enum:['DRAFT','APPROVED','REVOKED'],default:'DRAFT',required:true},
 reviewHash:{type:String,required:true},expiresAt:{type:Date,required:true},
 educatorReview:String,consentReview:String,liveVoiceReview:String,safetyReview:String,capacityReview:String,
},{timestamps:true,versionKey:false})
schema.index({schoolId:1,lessonId:1,revision:1},{unique:true})
export const GuidedUnitSchoolRelease=model('GuidedUnitSchoolRelease',schema)
