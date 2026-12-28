import {createHash} from 'node:crypto'
import jwt from 'jsonwebtoken'
import {env} from '../config/env'

export type TeacherContext={topic:string;kind:'vocabulary'|'practice';attempts:number}
export type TeacherContextScope={activity:string;step:string;authorization:string;promptTicket:string}
const digest=(s:string)=>createHash('sha256').update(s).digest('hex')
const binding=(s:TeacherContextScope)=>digest(JSON.stringify([s.activity,s.step,digest(s.authorization),digest(s.promptTicket)]))
const valid=(v:unknown,topics:readonly string[]):v is TeacherContext=>{
 if(!v||typeof v!=='object')return false
 const c=v as TeacherContext
 return typeof c.topic==='string'&&topics.includes(c.topic)&&(c.kind==='vocabulary'||c.kind==='practice')&&Number.isInteger(c.attempts)&&c.attempts>=0&&c.attempts<=12
}
/** No transcripts, identities, generated text or audio. Token is not a progress receipt.
 * The caller supplies authenticated scope and canonical topic IDs from the lesson adapter.
 * Client retains only in memory after playback; login, prompt, step or expiry mismatch drops it. */
export function issueTeacherContext(scope:TeacherContextScope,context:TeacherContext,topics:readonly string[]){
 if(!scope.authorization||!scope.promptTicket||!valid(context,topics))return undefined
 return jwt.sign({scope:'teacher-context-v1',binding:binding(scope),context:{topic:context.topic,kind:context.kind,attempts:context.attempts}},env.jwtSecret,{algorithm:'HS256',expiresIn:'5m'})
}
export function readTeacherContext(scope:TeacherContextScope,token:unknown,topics:readonly string[]):TeacherContext|null{
 if(!scope.authorization||!scope.promptTicket||typeof token!=='string'||token.length>2048)return null
 try{
  const data=jwt.verify(token,env.jwtSecret,{algorithms:['HS256']})
  return typeof data!=='string'&&data.scope==='teacher-context-v1'&&data.binding===binding(scope)&&valid(data.context,topics)?{topic:data.context.topic,kind:data.context.kind,attempts:data.context.attempts}:null
 }catch{return null}
}
