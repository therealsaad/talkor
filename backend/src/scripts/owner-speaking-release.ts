import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import mongoose, {type ClientSession} from 'mongoose'
import { assertStandalonePublicationAllowed } from '../config/standalone-publication'
import { CurriculumClass } from '../models/CurriculumClass'
import { Level } from '../models/Level'
import { Lesson } from '../models/Lesson'
import { spokenTeachingRegistry } from '../curriculum/spoken-v2/teaching-registry'
import cards from '../curriculum/spoken-v2/market.json'
import likes from '../curriculum/spoken-v2/likes-intro.json'
import market from '../curriculum/spoken-v2/market-intro.json'
import { speakingSnapshot, speakingTarget } from './speaking-snapshot'
import {class2Release, guardedRelease, releaseUri, type ReleaseAuditHook} from './inspect-class2-release'

const hash=(value:Buffer|string)=>createHash('sha256').update(value).digest('hex')
const scopes={2:'class2-sequence-r1',4:'class4-parallel-r1',6:'class6-teaching-only-r1'} as const

export const directionsScope='class6-directions-teaching-only-r1'
export async function ownerRelease(grade:2|4|6,apply:boolean,env:NodeJS.ProcessEnv=process.env,audit?:ReleaseAuditHook,directions=false){
  if(directions && grade!==6)throw Error('Invalid directions grade')
  if(grade===2)return class2Release(apply,env,true,audit)
  const target = await speakingTarget(mongoose.connection)
  const scope=directions?directionsScope:scopes[grade]
  const parallel=grade===4
  const delivery=parallel?'parallel-r1':'teaching-only-r1'
  const titles=parallel?['Likes and Dislikes','Market and Money']:directions?['Story Retelling','Giving Directions']:['Story Retelling']
  const version=parallel?'class4-term1-v1':'class6-unpublished'
  const original=['My Favourite Things','All About My Partner']
  async function inspect(session:ClientSession|null){
    const blockers:string[]=[]
    const parents=await CurriculumClass.find({grade}).session(session).lean()
    const parent=parents[0]
    const levels=await Level.find({classId:{$in:parents.map(p=>p._id)}}).sort('number _id').session(session).lean()
    const lessons=await Lesson.find({levelId:{$in:levels.map(l=>l._id)}}).sort('_id').session(session).lean()
    if(parents.length!==1 || parallel && parent?.status!=='active' || new Set(levels.map(l=>l.number)).size!==levels.length)
      blockers.push('Unexpected class layout')
    if(!parallel && levels.some(l=>l.number>titles.length && l.availability==='PUBLISHED' && l.status==='active'))
      blockers.push('Unexpected additional published levels')
    const plan=titles.map((title,i)=>{
      const number=i+1
      const level=levels.find(l=>l.number===number)
      const experienceId='spoken-v2-g0'+grade+'-l0'+number
      const unit=spokenTeachingRegistry.getUnit(experienceId)
      if(!unit || unit.grade!==grade || unit.level!==number || unit.releaseId!==experienceId+'-r1')
        throw Error('Missing teaching revision')
      const settings={studentPlayable:true,reviewStatus:'approved',experienceId,spokenV2Release:unit.releaseId,delivery}
      const rows=lessons.filter(l=>level?._id.equals(l.levelId))
      const existing=rows.filter(l=>l.settings?.spokenV2Release || l.settings?.experienceId)
      const retained=existing.length===1 && existing[0].status==='active' && existing[0].title===title &&
        Object.entries(settings).every(([key,value])=>existing[0].settings?.[key]===value)
      const legacy=rows.filter(l=>!l.settings?.experienceId && !l.settings?.spokenV2Release)
      if(!level || level.order!==number || level.unitNumber!==number || level.curriculumVersion!==version ||
        (directions && (parent?.status!=='active' || (number===1 && !retained) ||
          (number===2 && (retained ? !levels.find(l=>l.number===1)?._id.equals(level.requiredLevelId) : !!level.requiredLevelId)))) ||
        (!(directions && number===2) && level.requiredLevelId) || level.availability==='ARCHIVED' || legacy.length!==1 ||
        legacy[0].title!==original[i] || legacy[0].order!==1 || legacy[0].settings?.studentPlayable ||
        legacy[0].settings?.reviewStatus || (existing.length && !retained) ||
        (parallel && (level.status!=='active'||level.availability!=='PUBLISHED'||level.title!==original[i])) ||
        (!parallel && (retained ? level.title!==title || level.status!=='active' || level.availability!=='PUBLISHED' :
          level.title!==original[i] || level.status!=='draft' || level.availability!=='UPCOMING' || (!directions && parent?.status!=='draft'))))
        blockers.push('Conflicting level or lesson '+number)
      const intro=parallel?(i===0?likes:market):null
      let mediaHash:string|null=null
      if(intro){
        const bytes=readFileSync(resolve(__dirname,'../../../client/public','.'+intro.source))
        if(!intro.accepted || intro.durationSeconds!==(i===0?90:100) || bytes.toString('ascii',4,8)!=='ftyp')
          blockers.push('Introduction unavailable '+number)
        mediaHash=hash(bytes)
      }else if(unit.prompts.findIndex(p=>p.independent)!==unit.prompts.length-1) blockers.push('Check teaching boundary')
      return {title,number,levelId:level?._id,settings,intro,mediaHash,action:retained?'retain':'add',
        contentHash:hash(JSON.stringify([unit.prompts,unit.publishedNarration,parallel&&i===1?cards:null]))}
    })
    const snapshot = speakingSnapshot(target, scope, parents, levels, lessons, plan)
    return {parent,plan,report:{snapshot,blockers,plan,scope}}
  }
  return guardedRelease(grade,apply,env,inspect,async({parent,plan},session)=>{
    for(const row of plan){
      if(row.action==='retain')continue
      if(!parallel){
        if(!directions)await CurriculumClass.updateOne({_id:parent._id,grade},{status:'active'},{session})
        await Level.updateOne({_id:row.levelId,classId:parent._id},{status:'active',availability:'PUBLISHED',title:row.title,place:row.title,...(directions?{requiredLevelId:plan[0].levelId}:{})},{session})
      }
      await new Lesson({levelId:row.levelId,title:row.title,order:2,settings:row.settings,status:'active',xpReward:0}).save({session})
    }
  },scope,audit)
}

async function main(){
  const args=process.argv.slice(2)
  const apply=args.length===2 && args[1]==='--apply'
  if(!['2','4','6','6-directions'].includes(args[0]) || (!apply && args.length!==1))throw Error('Invalid arguments')
  assertStandalonePublicationAllowed(apply)
  const directions=args[0]==='6-directions'
  const grade=Number(directions?6:args[0]) as 2|4|6
  const uri=releaseUri(!apply)
  if(!uri)throw Error('Missing target')
  await mongoose.connect(uri,{autoCreate:false,autoIndex:false,serverSelectionTimeoutMS:10000})
  try{
    if(apply && (!process.env.RAILWAY_SERVICE_ID || process.env.RAILWAY_ENVIRONMENT_NAME!=='production' ||
      process.env.TALKORA_RELEASE_TARGET!==process.env.RAILWAY_SERVICE_ID+'/'+mongoose.connection.name))
      throw Error('Production target not confirmed')
    const report=await ownerRelease(grade,apply,process.env,undefined,directions)
    console.log(JSON.stringify({database:mongoose.connection.name,ownerScope:directions?directionsScope:scopes[grade],...report},null,2))
    if(report.blockers.length || report.pending.length)process.exitCode=1
  }finally{await mongoose.disconnect()}
}
if(require.main===module)main().catch(()=>{
  console.error('Owner release failed. Check the production target, packages and snapshot approval.')
  process.exitCode=1
})
