/** Universal inspection is not a generic publish switch. Each write adapter remains explicit. */
import { shoppingRuntimeCertification } from '../scripts/class5-shopping-release-evidence'
import { clinicRuntimeCertification } from '../scripts/class5-health-release-evidence'
import { releaseInventory } from '../config/release-scopes'
import { roadmapForGrade } from '../curriculum/roadmap'
import { draftPracticeUnit } from '../curriculum/spoken-v2/universal-draft-practice'
import { spokenTeachingRegistry } from '../curriculum/spoken-v2/teaching-registry'
import { CurriculumClass } from '../models/CurriculumClass'
import { Level } from '../models/Level'
import { Lesson } from '../models/Lesson'
import { Activity } from '../models/Activity'

export function inspectionAddress(value: string) {
  const row = releaseInventory().find(item => item.id === value && item.grade > 0)
  if (!row) throw Error('Expected a non-KG address g01-l01 through g10-l10')
  return row
}

export type AddressFacts = {
  classes: number
  levels: number
  classroomStatus?: string
  levelStatus?: string
  availability?: string
  lessons: number
  activeLessons: number
  placeholders: number
  duplicateLessonOrders: boolean
  activities: number
  activeActivities: number
  incompleteScan?: boolean
}

const specialized = new Set(['g01-l01','g01-l02','g03-l01','g03-l02','g05-l01','g05-l02','g05-l03'])
export function evaluateAddressReadiness(address: string, facts: AddressFacts) {
  const row = inspectionAddress(address)
  const plan = roadmapForGrade(row.grade)![row.level - 1]
  const unit = spokenTeachingRegistry.getUnit('spoken-v2-' + address)
  const rehearsalSteps = draftPracticeUnit(address).length
  const blockers: string[] = []
  const qualityWarnings:string[]=[]
  if (facts.classes !== 1) blockers.push(facts.classes === 0 ? 'MISSING_CLASS' : 'DUPLICATE_CLASS')
  if (facts.classes === 1 && facts.levels !== 1) blockers.push(facts.levels === 0 ? 'MISSING_LEVEL' : 'DUPLICATE_LEVEL')
  if (!facts.lessons && facts.levels === 1) blockers.push('NO_LESSON_ROWS')
  if (facts.placeholders) blockers.push('PLACEHOLDER_CONTENT_PRESENT')
  if (facts.duplicateLessonOrders) blockers.push('LESSON_ORDER_REQUIRES_REVIEW')
  if (facts.incompleteScan) blockers.push('INSPECTION_LIMIT_EXCEEDED')
  if (address==='g05-l02'&&!clinicRuntimeCertification()) qualityWarnings.push('CLASSROOM_RELEASE_EVIDENCE_PENDING')
  if (address==='g05-l03'&&!shoppingRuntimeCertification()) blockers.push('CLASSROOM_RELEASE_EVIDENCE_PENDING')
  if (!row.delegatedScope) blockers.push(specialized.has(address)
    ? 'SPECIALIZED_RELEASE_ADAPTER_REQUIRED' : 'TRANSACTIONAL_RELEASE_ADAPTER_REQUIRED')
  if (!unit && !specialized.has(address) && rehearsalSteps) blockers.push('STAFF_REHEARSAL_IS_NOT_STUDENT_CURRICULUM')
  if (!unit && !specialized.has(address) && !rehearsalSteps) blockers.push('REVIEWED_CONTENT_PACKAGE_REQUIRED')
  return {
    address, grade: row.grade, level: row.level, plannedTitle: plan.title,
    scope: row.delegatedScope,
    source: row.delegatedScope ? 'REGISTERED_RELEASE' : specialized.has(address) ? 'SPECIALIZED_CLASSROOM'
      : unit ? 'STAFF_TEACHING' : rehearsalSteps ? 'STAFF_REHEARSAL' : 'EDITORIAL_PLAN',
    rehearsalSteps, registeredTeachingSteps: unit?.prompts.length ?? 0,
    facts, databasePublishedFlag: facts.classes === 1 && facts.levels === 1 &&
      facts.classroomStatus === 'active' && facts.levelStatus === 'active' && facts.availability === 'PUBLISHED',
    blockers,qualityWarnings,
    nextAction: row.delegatedScope ? 'INSPECT_EXACT_REGISTERED_SCOPE' : 'REVIEW_AND_REGISTER_RELEASE_PACKAGE',
    studentReleaseCertified: false as const, canApplyFromAddressInspection: false as const,
    note: 'Database flags, active lessons and rehearsals are not release certification. Verify the exact adapter, media, school scope, device acceptance and independent review.',
  }
}

function emptyFacts(classes = 0, levels = 0): AddressFacts {
  return { classes, levels, lessons:0, activeLessons:0, placeholders:0,
    duplicateLessonOrders:false, activities:0, activeActivities:0 }
}

/** Bounded grade reads; no student, progress, credential, or transcript queries.
 *  IDs are used only for internal joins and are never returned. */
async function inspectGrade(grade: number) {
  const rows = releaseInventory().filter(row => row.grade === grade && row.grade > 0)
  if (rows.length !== 10) throw Error('Invalid non-KG grade')
  const classes = await CurriculumClass.find({ grade }).select('_id status').limit(2).lean()
  if (classes.length !== 1) return rows.map(row => evaluateAddressReadiness(row.id, emptyFacts(classes.length)))
  const klass = classes[0]
  const levels = await Level.find({ classId:klass._id, number:{$gte:1,$lte:10} })
    .select('_id number status availability').limit(101).lean()
  if (levels.length > 100) return rows.map(row => evaluateAddressReadiness(row.id, {...emptyFacts(1), incompleteScan:true}))
  const lessons = levels.length ? await Lesson.find({levelId:{$in:levels.map(l=>l._id)}})
    .select('_id levelId status order settings.mappedPlaceholder').limit(501).lean() : []
  if (lessons.length > 500) return rows.map(row => evaluateAddressReadiness(row.id,{
    ...emptyFacts(1,levels.filter(l=>l.number===row.level).length),incompleteScan:true,
  }))
  const counts = lessons.length ? await Activity.aggregate<{ _id: unknown; total: number; active: number }>([
    {$match:{lessonId:{$in:lessons.map(l=>l._id)}}},
    {$group:{_id:'$lessonId',total:{$sum:1},active:{$sum:{$cond:[{$eq:['$status','active']},1,0]}}}},
  ]) : []
  const byLesson = new Map(counts.map(item=>[String(item._id),item]))
  return rows.map(row=>{
    const matches=levels.filter(l=>l.number===row.level)
    if(matches.length!==1) return evaluateAddressReadiness(row.id,{
      ...emptyFacts(1,matches.length),classroomStatus:klass.status,
    })
    const level=matches[0]
    const attached=lessons.filter(l=>String(l.levelId)===String(level._id))
    const orders=attached.map(l=>l.order)
    return evaluateAddressReadiness(row.id,{
      classes:1,levels:1,classroomStatus:klass.status,levelStatus:level.status,availability:level.availability,
      lessons:attached.length,activeLessons:attached.filter(l=>l.status==='active').length,
      placeholders:attached.filter(l=>l.settings?.mappedPlaceholder===true).length,
      duplicateLessonOrders:new Set(orders).size!==orders.length,
      activities:attached.reduce((n,l)=>n+(byLesson.get(String(l._id))?.total??0),0),
      activeActivities:attached.reduce((n,l)=>n+(byLesson.get(String(l._id))?.active??0),0),
    })
  })
}
export async function inspectReleaseAddresses(address?: string) {
  const selected = address === undefined ? undefined : inspectionAddress(address)
  if (selected) {
    const rows = await inspectGrade(selected.grade)
    return rows.filter(row=>row.address===selected.id)
  }
  const rows: Awaited<ReturnType<typeof inspectGrade>> = []
  // Sequential bounded queries avoid a database burst during a production inspection.
  for (let grade=1;grade<=10;grade++) rows.push(...await inspectGrade(grade))
  return rows
}

