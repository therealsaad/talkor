/** Class 2 spoken routing uses published levels with no active Lesson candidates. */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { parse } from 'dotenv'
import { resolve } from 'node:path'
import mongoose, { type ClientSession } from 'mongoose'
import { CurriculumClass } from '../models/CurriculumClass'
import { Level } from '../models/Level'
import { Lesson } from '../models/Lesson'
import { Activity } from '../models/Activity'
import { spokenTeachingRegistry } from '../curriculum/spoken-v2/teaching-registry'
import toysIntro from '../curriculum/spoken-v2/toys-intro.json'
import { speakingSnapshot, speakingTarget } from './speaking-snapshot'
import { assertStandalonePublicationAllowed } from '../config/standalone-publication'

const hash = (value: string | Buffer) => createHash('sha256').update(value).digest('hex')
const read = (name: string) => readFileSync(resolve(__dirname, '../../..', name))
const titles = ['Greetings and Manners', 'My Home', 'Toys and Play']

function packages() {
  return titles.map((title, index) => {
    const number = index + 1
    const key = 'g02-l0' + number
    const unit = spokenTeachingRegistry.getUnit('spoken-v2-' + key)
    const draft = JSON.parse(read('docs/class2-release-review/' + key + '.json').toString())
    const source = read(draft.source).toString().replace(/\r\n/g, '\n')
    const cards: { turns?: unknown[] }[] = JSON.parse(source)
    if (!unit || unit.grade !== 2 || unit.level !== number || draft.title !== title ||
        draft.grade !== 2 || draft.level !== number || draft.settings.experienceId !== unit.levelId ||
        draft.settings.spokenV2Release !== unit.releaseId || draft.settings.narrationRevision !== unit.publishedRevision ||
        draft.prerequisite !== (index ? 'spoken-v2-g02-l0' + index : null) ||
        cards.length !== unit.prompts.length || draft.sessions !== cards.length ||
        draft.turns !== cards.reduce((n, card) => n + (card.turns?.length ?? 1), 0) ||
        hash(source) !== draft.sourceSha256 || hash(read(draft.intro)) !== draft.introSha256 ||
        draft.introSeconds !== [90, 80, toysIntro.durationSeconds][index] ||
        (index === 2 && (!toysIntro.accepted || draft.intro !== 'client/public' + toysIntro.source))) {
      throw Error('Class 2 package mismatch: ' + key)
    }
    return { number, title, release: unit.releaseId, revision: hash(JSON.stringify(draft)) }
  })
}

async function inspect(session: ClientSession | null, target: Awaited<ReturnType<typeof speakingTarget>>) {
  const manifest = packages()
  const grades = await CurriculumClass.find({ grade: 2 }).sort('_id').session(session).lean()
  const grade = grades[0]
  const levels = await Level.find({ classId: { $in: grades.map(g => g._id) } }).sort('number _id').session(session).lean()
  const lessons = await Lesson.find({ levelId: { $in: levels.map(l => l._id) } })
    .select('levelId status updatedAt').sort('_id').session(session).lean()
  const activities = await Activity.find({ lessonId: { $in: lessons.map(l => l._id) } })
    .select('lessonId status stage required core updatedAt').sort('_id').session(session).lean()
  const blockers: string[] = []
  if (grades.length > 1 || (grade && !['active','draft'].includes(grade.status))) blockers.push('Ambiguous class')
  if (grade?.status === 'draft' && levels.some(l => ![1,2,3].includes(l.number) &&
      l.status === 'active' && l.availability === 'PUBLISHED')) blockers.push('Activation would expose other levels')
  const rows = manifest.map(({ number, title, release }) => {
    const matches = levels.filter(l => l.number === number)
    const level = matches[0]
    const previous = levels.find(l => l.number === number - 1)
    const candidates = lessons.filter(l => matches.some(m => m._id.equals(l.levelId)))
    const linked = activities.filter(a => candidates.some(l => l._id.equals(a.lessonId)))
    const counts = (rows: {status: string}[]) => ({ total: rows.length, active: rows.filter(r => r.status === 'active').length })
    if (matches.length > 1 || (level && (level.title !== title || level.order !== number ||
        !['active','draft'].includes(level.status) || !['UPCOMING','PUBLISHED'].includes(level.availability) ||
        (level.requiredLevelId && !previous?._id.equals(level.requiredLevelId))))) {
      blockers.push('Conflicting level ' + number)
    }
    if (counts(candidates).active) blockers.push('Active lessons override spoken route ' + number)
    const required = linked.filter(a => a.status !== 'archived' && a.required !== false && a.core !== false)
    if (required.length) blockers.push('Existing required activities need assessment reconciliation for level ' + number)
    const action = !level ? 'create' : level.status === 'active' && level.availability === 'PUBLISHED' &&
      (number === 1 || level.requiredLevelId) ? 'retain' : 'activate or link'
    return { number, release, action, status: level?.status ?? 'missing', availability: level?.availability,
      prerequisite: level?.requiredLevelId ? 'linked' : 'none', lessons: counts(candidates), activities: counts(linked),
      lessonRecords: candidates.map(l => ({ id: l._id, status: l.status })),
      activityRecords: linked.map(a => ({ id: a._id, lessonId: a.lessonId, status: a.status, stage: a.stage })) }
  })
  const snapshot = speakingSnapshot(target, 'class2-sequence-r1', manifest, grades, levels, lessons, activities)
  return { grade, levels, manifest, report: { classStatus: grade?.status ?? 'missing', rows, blockers, snapshot } }
}

export type ReleaseAuditHook = (session: ClientSession, snapshot: string) => Promise<void>

const gates = ['CURRICULUM', 'ASSESSMENT', 'MEDIA', 'DEVICE', 'PUBLICATION'] as const

export async function guardedRelease<U extends {report:{snapshot:string; blockers:string[]}}>(
  grade:2|4|5|6, apply:boolean, approvals:NodeJS.ProcessEnv, inspect:(session:ClientSession|null)=>Promise<U>,
  write:(live:U,session:ClientSession)=>Promise<void>,
  ownerScope?:string,
  audit?:ReleaseAuditHook,
):Promise<U['report'] & {pending:string[]}> {

  const { report } = await inspect(null)
  const ownerKey = 'TALKORA_CLASS'+grade+'_OWNER_APPROVAL'
  const pending = ownerScope
    ? (approvals[ownerKey]===ownerScope+':'+report.snapshot ? [] : ['OWNER'])
    : gates.filter(g => approvals['TALKORA_CLASS'+grade+'_' + g + '_APPROVED'] !== report.snapshot)
  if (!apply) return { ...report, pending }
  if (pending.length || report.blockers.length) throw Error('Publication blocked by approvals or conflicting records')
  await mongoose.connection.transaction(async session => {
    const live = await inspect(session)
    if (live.report.blockers.length || live.report.snapshot !== report.snapshot) throw Error('Release snapshot changed')
    if (audit) await audit(session, report.snapshot)
    await write(live,session)
  })
  return { ...(await inspect(null)).report, pending: [] }
}

export async function class2Release(apply:boolean, approvals:NodeJS.ProcessEnv=process.env, owner=false, audit?:ReleaseAuditHook) {
  const target = await speakingTarget(mongoose.connection)
  return guardedRelease(2,apply,approvals,session => inspect(session, target),async (live,session)=>{
    const grade = live.grade ?? await new CurriculumClass({ grade: 2, name: 'Class 2', order: 2 }).save({ session })
    if (live.grade && live.grade.status !== 'active') {
      await CurriculumClass.updateOne({ _id: grade._id, grade: 2 }, { $set: { status: 'active' } }, { session })
    }
    let requiredLevelId: mongoose.Types.ObjectId | undefined
    for (const { number, title, release } of live.manifest) {
      const existing = live.levels.find(l => l.number === number)
      const fields = { status: 'active', availability: 'PUBLISHED', requiredLevelId }
      if (!existing) {
        const level = new Level({ classId: grade._id, number, title, order: number, unitNumber: number,
          place: title, curriculumVersion: release, ...fields })
        await level.save({ session })
        requiredLevelId = level._id
      } else {
        if (existing.status !== 'active' || existing.availability !== 'PUBLISHED' ||
            existing.requiredLevelId?.toString() !== requiredLevelId?.toString()) {
          await Level.updateOne({ _id: existing._id, classId: grade._id }, { $set: fields }, { session, runValidators: true })
        }
        requiredLevelId = existing._id
      }
    }
  },owner ? 'class2-sequence-r1' : undefined,audit)
}

// Inspection can read the local URI, never approval values. Writes require explicit injection.
export function releaseUri(inspectOnly:boolean, file=resolve(__dirname,'../../.env')) {
  return process.env.MONGODB_URI ?? (inspectOnly && existsSync(file) ? parse(readFileSync(file)).MONGODB_URI : undefined)
}

async function main() {
  const args = process.argv.slice(2)
  assertStandalonePublicationAllowed(args.includes('--apply'))
  const uri = releaseUri(args.length===0)
  if (!uri || args.length > 1 || (args.length && args[0] !== '--apply')) throw Error('Invalid configuration')
  await mongoose.connect(uri, { autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 5000 })
  try {
    const result = await class2Release(args[0] === '--apply')
    console.log(JSON.stringify(result, null, 2))
    if (result.blockers.length || result.classStatus !== 'active' || result.rows.some(r => r.action !== 'retain')) process.exitCode = 1
  } finally {
    await mongoose.disconnect()
  }
}

if (require.main === module) main().catch(() => {
  console.error('Class 2 release failed. Check database access, package integrity, preflight and approvals.')
  process.exitCode = 1
})
