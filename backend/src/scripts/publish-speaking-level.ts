import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import mongoose, { type ClientSession } from 'mongoose'
import { assertStandalonePublicationAllowed } from '../config/standalone-publication'
import { CurriculumClass } from '../models/CurriculumClass'
import { Level } from '../models/Level'
import { Lesson } from '../models/Lesson'
import { spokenTeachingRegistry } from '../curriculum/spoken-v2/teaching-registry'
import likes from '../curriculum/spoken-v2/likes-intro.json'
import story from '../curriculum/spoken-v2/retelling-intro.json'
import designs from '../curriculum/level-design-manifest.json'
import { guardedRelease, releaseUri } from './inspect-class2-release'

const digest = (data:string|Buffer) => createHash('sha256').update(data).digest('hex')

export async function publishSpeakingLevel(grade:4|6, apply:boolean, approvals:NodeJS.ProcessEnv=process.env) {
  const title = grade===4 ? 'Likes and Dislikes' : 'Story Retelling'
  const intro = grade===4 ? likes : story
  const experienceId = 'spoken-v2-g0'+grade+'-l01'
  const unit = spokenTeachingRegistry.getUnit(experienceId)
  if (!unit || unit.grade!==grade || unit.level!==1 || unit.releaseId!==experienceId+'-r1') throw Error('Invalid teaching revision')
  const settings = {experienceId, spokenV2Release:unit.releaseId, reviewStatus:'approved', studentPlayable:true}
  const upcoming = designs.filter(d=>d.grade===grade && d.level>1).map(d=>({number:d.level,title:d.title}))
  async function inspect(session:ClientSession|null) {
    const blockers:string[] = []
    const path = resolve(__dirname,'../../../client/public','.'+intro.source)
    const media = existsSync(path) ? readFileSync(path) : null
    if (!intro.accepted || !(intro.durationSeconds>0) || !media || media.toString('ascii',4,8)!=='ftyp')
      blockers.push('Accepted introduction, duration and MP4 required')
    const grades = await CurriculumClass.find({grade}).sort('_id').session(session).lean()
    const current = grades[0]
    const levels = await Level.find({classId:{$in:grades.map(g=>g._id)}}).sort('_id').session(session).lean()
    const first = levels.find(l=>l.number===1)
    const lessons = await Lesson.find({levelId:{$in:levels.map(l=>l._id)}}).sort('_id').session(session).lean()
    // Only the known, ordered legacy syllabus can share its Level 1 ID with this revision.
    const version = grade===4 ? 'class4-term1-v1' : 'class6-unpublished'
    const legacyTitles = ['My Favourite Things','All About My Partner',"Let's Order",'On My Calendar',
      'Let Me Help You','Familiar Folk Tales','My Special Moment','Using Our Voices for Good']
    const legacy = legacyTitles.every((name,i)=>{
      const level = levels.find(l=>l.number===i+1)
      if (!level || level.curriculumVersion!==version || level.requiredLevelId || level.unitNumber!==i+1 ||
          (level.title!==name && !(i===0 && level.title===title)) || level.availability==='ARCHIVED') return false
      const rows = lessons.filter(l=>level._id.equals(l.levelId) && !(i===0 && l.settings?.experienceId===experienceId))
      if (i>=4) return !rows.length && level.availability==='UPCOMING'
      return rows.length===1 && rows[0].title===name && rows[0].order===1 && rows[0].status==='active' &&
        !rows[0].settings?.spokenV2Release && !rows[0].settings?.experienceId && !rows[0].settings?.studentPlayable && !rows[0].settings?.reviewStatus
    }) && levels.every(l=>l.number<=8 || (l.number<=10 && l.availability==='UPCOMING' && !lessons.some(row=>l._id.equals(row.levelId))))
    const releaseSettings = legacy ? {...settings, legacyCurriculum:version} : settings
    if (grades.length>1 || new Set(levels.map(l=>l.number)).size!==levels.length ||
        levels.some(l=>l.order!==l.number) || (first && ((!legacy && first.title!==title) || first.requiredLevelId || first.availability==='ARCHIVED')))
      blockers.push('Conflicting class or level')
    if (current?.status==='draft' && levels.some(l=>l.number!==1 && l.status==='active' && l.availability==='PUBLISHED'))
      blockers.push('Activating class would expose other levels')
    const candidates = lessons.filter(l=>first?._id.equals(l.levelId) && !(legacy && l.title===legacyTitles[0] && !l.settings?.experienceId))
    const retained = candidates.find(l=>l.status==='active' && l.title===title &&
      Object.entries(releaseSettings).every(([key,value])=>l.settings?.[key]===value))
    if (candidates.length && (!retained || candidates.length!==1)) blockers.push('Conflicting lesson records')
    const plan = {activateClass:current?.status!=='active', previousTitle:first?.title, title,
      retainLegacyLessons:legacy, createLesson:!retained,
      markUpcoming:legacy ? levels.filter(l=>l.number>1 && l.availability==='PUBLISHED').map(l=>l.number).sort() : [],
      createUpcoming:upcoming.filter(entry=>!levels.some(l=>l.number===entry.number)).map(entry=>entry.number)}
    const manifest = {grade,title,settings:releaseSettings,plan,intro,upcoming,mediaHash:media && digest(media),
      teachingHash:digest(JSON.stringify([unit?.prompts,unit?.publishedNarration]))}
    const snapshot = digest(JSON.stringify([mongoose.connection.host,mongoose.connection.port,mongoose.connection.name,
      manifest,grades,levels,lessons]))
    const report = {manifest,snapshot,blockers,classStatus:current?.status??'missing',
      lesson:retained?'retain':'create',levelStatus:first?.availability??'missing'}
    return {report,current,levels,first,retained,legacy,releaseSettings,plan}
  }
  return guardedRelease(grade,apply,approvals,inspect,async ({current,first,levels,retained,legacy,releaseSettings,plan},session)=>{
    const parent = current ?? await new CurriculumClass({grade,name:'Class '+grade,order:grade}).save({session})
    if (parent.status!=='active') await CurriculumClass.updateOne({_id:parent._id},{status:'active'},{session})
    const level = first ?? await new Level({classId:parent._id,number:1,order:1,title,place:title,
      curriculumVersion:settings.spokenV2Release,status:'active',availability:'PUBLISHED'}).save({session})
    if (first && (first.title!==title||first.status!=='active'||first.availability!=='PUBLISHED'))
      await Level.updateOne({_id:first._id},{title,place:title,status:'active',availability:'PUBLISHED'},{session})
    if (plan.markUpcoming.length) await Level.updateMany({classId:parent._id,number:{$in:plan.markUpcoming}},
      {$set:{availability:'UPCOMING'}},{session})
    if (!retained) await new Lesson({levelId:level._id,order:legacy?2:1,title,settings:releaseSettings,status:'active'}).save({session})
    for (const entry of upcoming) {
      if (!levels.some(l=>l.number===entry.number)) await new Level({...entry,classId:parent._id,order:entry.number,
        unitNumber:entry.number,place:entry.title,status:'active',availability:'UPCOMING'}).save({session})
    }
  })
}

async function main() {
  const args=process.argv.slice(2)
  assertStandalonePublicationAllowed(args.includes('--apply'))
  const uri=releaseUri(args.length===1)
  if (!uri || !['4','6'].includes(args[0]) || args.length>2 || (args.length===2 && args[1]!=='--apply'))
    throw Error('Invalid configuration')
  await mongoose.connect(uri,{autoCreate:false,autoIndex:false,serverSelectionTimeoutMS:5000})
  try {
    const report=await publishSpeakingLevel(args[0]==='4'?4:6,args[1]==='--apply')
    console.log(JSON.stringify(report,null,2))
    if (report.blockers.length || report.classStatus!=='active' || report.levelStatus!=='PUBLISHED' || report.lesson!=='retain') process.exitCode=1
  } finally { await mongoose.disconnect() }
}
if (require.main===module) main().catch(()=>{
  console.error('Speaking release failed. Verify configuration, approvals and preflight.')
  process.exitCode=1
})
