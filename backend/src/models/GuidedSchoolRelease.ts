import {Schema,model} from 'mongoose'

// Deployment operator records verified approval references; no public or
// student write route. Default is denied, and expiry is checked on every access.
const releaseSchema=new Schema({
 _id:{type:Schema.Types.ObjectId,ref:'School',required:true},
 status:{type:String,enum:['DRAFT','APPROVED','REVOKED'],default:'DRAFT',required:true},
 revision:{type:String,required:true},reviewHash:{type:String,required:true},
 expiresAt:{type:Date,required:true},
 educatorReview:String,consentReview:String,liveVoiceReview:String,safetyReview:String,capacityReview:String,
},{timestamps:true,versionKey:false})
export const GuidedSchoolRelease=model('GuidedSchoolRelease',releaseSchema)

const consentSchema=new Schema({
 schoolId:{type:Schema.Types.ObjectId,ref:'School',required:true},
 studentId:{type:Schema.Types.ObjectId,ref:'Student',required:true},
 revision:{type:String,required:true},
 // Independent educator reporting permission. Missing means legacy consent only;
 // Phase 11 requires a separately verified approval reference.
 learningInsightsApproved:{type:Boolean},
 learningInsightsReview:{type:String},
 learningInsightsRevokedAt:{type:Date},
 learningMemoryApproved:{type:Boolean,default:false},
 status:{type:String,enum:['PENDING','APPROVED','REVOKED'],default:'PENDING',required:true},
 expiresAt:{type:Date,required:true},
},{timestamps:true,versionKey:false})
consentSchema.index({schoolId:1,studentId:1,revision:1},{unique:true})
export const GuidedStudentConsent=model('GuidedStudentConsent',consentSchema)
