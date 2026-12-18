import {Schema,model} from 'mongoose'

// Separate from permanent progress: Mongo TTL deletes expired revision evidence.
const schema=new Schema({
 _id:{type:String,required:true},owner:{type:String,required:true},scope:{type:String,required:true},
 stepId:{type:String,required:true},reviews:{type:Number,required:true,min:0,max:5},
 lastPractisedAt:{type:Date,required:true},dueAt:{type:Date,required:true},expiresAt:{type:Date,required:true},
},{versionKey:false})
schema.index({scope:1,dueAt:1})
schema.index({owner:1})
schema.index({expiresAt:1},{expireAfterSeconds:0,name:'guided_memory_expiry'})
export const GuidedLearningMemory=model('GuidedLearningMemory',schema)
