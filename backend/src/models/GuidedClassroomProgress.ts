import {Schema,model} from 'mongoose'
const schema=new Schema({_id:{type:String,required:true},cursor:{type:Number,required:true,min:0,default:0}},{timestamps:true,versionKey:false})
export const GuidedClassroomProgress=model('GuidedClassroomProgress',schema)
