/** Class 5 Level 1: adopt/reactivate only the exact installed Describing People revision.
 * No class/level creation, no legacy lesson rewrite, no change to progression or XP. */
import { createHash } from 'node:crypto'
import type { ClientSession } from 'mongoose'
import mongoose from 'mongoose'
import { CurriculumClass } from '../models/CurriculumClass'
import { Level } from '../models/Level'
import { Lesson } from '../models/Lesson'
import { DESCRIBING_PEOPLE_DATA as data, DESCRIBING_PEOPLE_LEVEL_ID as experienceId,
  DESCRIBING_PEOPLE_REVISION as revision, buildDescribingPeopleAudioKey } from '../curriculum/spoken-v2/describing-people'
import { S3Service } from '../services/S3Service'
import { hasExpectedAudioHeader } from '../services/voice-audio-format'
import { guardedRelease, type ReleaseAuditHook } from './inspect-class2-release'
import { speakingSnapshot, speakingTarget } from './speaking-snapshot'

export const class5Scope = 'class5-describing-people-r1'
const release = experienceId + '-r1'
const digest = (value: string | Buffer) => createHash('sha256').update(value).digest('hex')
const contentHash = digest(JSON.stringify(data))

/** Same canonical catalog as describing-people-priya-audio.ts; never accept arbitrary keys. */
export function class5MediaKeys() {
  const lines = [
    ...data.sessions.map(s=>({id:s.id,text:s.teacherPrompt.en})),
    ...data.coreVocabulary.map(v=>({id:experienceId+'-vocab-'+v.word,text:v.word+'. '+v.example})),
    ...data.extendedVocabulary.map(v=>({id:experienceId+'-ext-'+v.word,text:v.word+'.'})),
    ...[...data.pronunciationLab.voicelessTh.words,...data.pronunciationLab.voicedTh.words]
      .map(w=>({id:experienceId+'-th-'+w,text:w})),
  ]
  return [...new Set(lines.map(line=>buildDescribingPeopleAudioKey(line.id,line.text,revision).s3Key))]
}

/** Read-only service account with GetObject limited to this exact narration prefix.
 * Verify actual bytes, not an S3 listing or a flag. No remote call inside a transaction. */
export async function class5MediaDigest(): Promise<string> {
  const hashes: string[] = []
  for (const key of class5MediaKeys()) {
    const head = await S3Service.headAudio(key)
    if (!head || head.contentLength===null || head.contentLength<256 || head.contentLength>4*1024*1024 ||
        head.contentType!=='audio/wav' || head.serverSideEncryption!=='AES256' ||
        !head.sha256 || !/^[a-f0-9]{64}$/.test(head.sha256)) throw Error('Unverified Class 5 narration')
    const bytes=await S3Service.getAudio(key)
    if (!bytes || bytes.length!==head.contentLength || !hasExpectedAudioHeader(bytes,'audio/wav') ||
        digest(bytes)!==head.sha256) throw Error('Unverified Class 5 narration bytes')
    hashes.push(head.sha256)
  }
  return digest(JSON.stringify(hashes))
}

const settings = {experienceId,spokenV2Release:release,narrationRevision:revision,studentPlayable:true,
  reviewStatus:'approved',practiceOnly:false,delivery:'specialized-classroom'}

export async function class5Release(apply:boolean, approvals:NodeJS.ProcessEnv=process.env, audit?:ReleaseAuditHook) {
  const target=await speakingTarget(mongoose.connection)
  // Recompute fresh on every CLI inspection and application. Network failures fail closed.
  let mediaHash:string|null=null
  try { mediaHash=await class5MediaDigest() } catch { /* bounded public blocker, not provider details */ }
  async function inspect(session:ClientSession|null) {
    const blockers:string[]=[]
    if(!mediaHash) blockers.push('Class 5 narration is not byte-verified')
    if(data.sessions.length!==16 || data.sessions.some((s,i)=>s.order!==i+1 || !s.teacherPrompt.en.trim()) ||
       new Set(data.sessions.map(s=>s.id)).size!==16) blockers.push('Class 5 content package is incomplete')
    const parents=await CurriculumClass.find({grade:5}).sort('_id').session(session).lean()
    const levels=await Level.find({classId:{$in:parents.map(p=>p._id)},number:1}).sort('_id').session(session).lean()
    const lessons=await Lesson.find({levelId:{$in:levels.map(l=>l._id)}}).sort('_id').session(session).lean()
    const parent=parents[0],level=levels[0]
    if(parents.length!==1 || parent?.status!=='active' || levels.length!==1 || level?.status!=='active' ||
       level?.availability!=='PUBLISHED' || level?.title!=='Describing People' || level?.order!==1 ||
       level?.requiredLevelId) blockers.push('Existing active Class 5 Level 1 layout required')
    const candidates=lessons.filter(l=>l.settings?.experienceId===experienceId || l.settings?.spokenV2Release===release)
    const selected=candidates[0]
    const exact = candidates.length===1 && selected.title==='Describing People' && selected.order===1 &&
      selected.xpReward===100 && selected.settings?.experienceId===experienceId &&
      selected.settings?.spokenV2Release===release && selected.settings?.narrationRevision===revision &&
      selected.settings?.reviewStatus==='approved' && selected.settings?.practiceOnly===false
    const retained=exact && selected.status==='active' && selected.settings?.studentPlayable===true
    const staged=exact && selected.status==='draft' && selected.settings?.studentPlayable===false
    if(!retained&&!staged) blockers.push('Exact installed Class 5 lesson revision required')
    // Existing production legacy lesson shares position 1. Never delete or rewrite it.
    const legacy=lessons.filter(l=>!candidates.some(c=>c._id.equals(l._id)))
    if(legacy.some(l=>l.title!=='My Favourite Things' || l.order!==1 || l.settings?.experienceId ||
      l.settings?.spokenV2Release || l.settings?.studentPlayable) || legacy.length>1)
      blockers.push('Competing Class 5 Level 1 lessons require review')
    const plan=[{number:1,title:'Describing People',action:retained?'retain':staged?'activate':'blocked',
      settings,contentHash,mediaHash}]
    const snapshot=speakingSnapshot(target,class5Scope,parents,levels,lessons,plan)
    return {selected,staged,report:{scope:class5Scope,snapshot,blockers,plan}}
  }
  return guardedRelease(5,apply,approvals,inspect,async(live,session)=>{
    if(!live.staged) return
    const result=await Lesson.updateOne({_id:live.selected._id,status:'draft',
      'settings.spokenV2Release':release,'settings.studentPlayable':false},
      {$set:{status:'active','settings.studentPlayable':true}}, {session,runValidators:true})
    if(result.modifiedCount!==1) throw Error('Class 5 release changed before activation')
  },class5Scope,audit)
}
