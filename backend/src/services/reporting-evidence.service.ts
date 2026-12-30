import { Types } from 'mongoose'
import { ActivityAttempt } from '../models/ActivityAttempt'
import { Activity } from '../models/Activity'
import { Lesson } from '../models/Lesson'
import { Level } from '../models/Level'
import { Progress } from '../models/Progress'
import { Student } from '../models/Student'
import { School } from '../models/School'
import { KGAlphabetAttempt } from '../models/KGAlphabetAttempt'
import { KGLevel2Attempt } from '../models/KGLevel2Attempt'
import { KGContinuationAttempt } from '../models/KGContinuationAttempt'
import { kgVerifiedCompletions } from './learning-progress.service'
import { teacherStudentFilter } from './teacher-student-access.service'
import { measuredTimeByStudent, sumMeasuredTime } from './learning-time.service'
import { ApiError } from '../utils/ApiError'
import { askEducatorGemini } from '../providers/ai/EducatorGeminiProvider'
import { env } from '../config/env'
import { reportingTimeline } from './reporting-timeline.service'
import { guidedCohortInsights, guidedStudentInsights } from './guided-learning-insights'

export type EvidencePeriod = 'daily' | 'weekly' | 'monthly' | 'quarterly'
export type EvidenceFilters = { period: EvidencePeriod; grade?: number; division?: 'A' | 'B' | 'C' | 'D'; studentId?: string }
type Insight = { title: string; attempts: number; correct: number; scored: number; learners: number }
const IST = 330 * 60_000
export function evidenceWindow(period: EvidencePeriod, now = new Date()) {
  const local = new Date(now.getTime() + IST)
  const days = period === 'daily' ? 1 : period === 'weekly' ? 7 : period === 'monthly' ? 30 : 90
  const from = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - days + 1) - IST)
  return { from, to: now }
}
function percent(correct: number, scored: number) { return scored ? Math.round(correct / scored * 100) : null }
function oid(id: string) {
  if (!Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid reporting identifier')
  return new Types.ObjectId(id)
}
export function parseEvidenceFilters(query: Record<string, unknown>): EvidenceFilters {
  const period = query.period === undefined ? 'weekly' : query.period
  if (period !== 'daily' && period !== 'weekly' && period !== 'monthly' && period !== 'quarterly') throw ApiError.badRequest('Invalid report period')
  if (query.grade !== undefined && (typeof query.grade !== 'string' || !/^\d{1,2}$/.test(query.grade))) throw ApiError.badRequest('Invalid grade')
  const grade = query.grade === undefined ? undefined : Number(query.grade)
  if (grade !== undefined && (!Number.isInteger(grade) || grade < 0 || grade > 10)) throw ApiError.badRequest('Grade must be 0–10')
  const division = query.division
  if (division !== undefined && (grade === undefined || grade === 0 || typeof division !== 'string' || !['A', 'B', 'C', 'D'].includes(division))) throw ApiError.badRequest('Division requires Class 1–10 and A–D')
  if (query.studentId !== undefined && (typeof query.studentId !== 'string' || grade !== undefined || division !== undefined)) throw ApiError.badRequest('Invalid student filter')
  return { period, grade, division: division as EvidenceFilters['division'], studentId: query.studentId as string | undefined }
}

type Totals = { attempts: number; correct: number; scored: number; students: Types.ObjectId[]; days: string[] }
type Topic = { _id: Types.ObjectId; attempts: number; correct: number; scored: number; students: Types.ObjectId[] }
type KGTopic = { _id: { level: number; letter: string }; attempts: number; scored: number; correct: number; students: Types.ObjectId[]; days: string[] }
const emptyTotals: Totals = { attempts: 0, correct: 0, scored: 0, students: [], days: [] }
const timeZone = 'Asia/Kolkata'

/** All numbers are based on persisted records in the authorized roster.
 * No answer text, audio, child names, raw mistakes or learner IDs are ever sent to an AI provider. */
export async function evidenceReport(schoolId: string, requesterId: string, role: 'SCHOOL_ADMIN' | 'TEACHER', filters: EvidenceFilters) {
  const schoolObjectId = oid(schoolId)
  const scope = role === 'TEACHER' ? await teacherStudentFilter(schoolId, requesterId) : { schoolId: schoolObjectId }
  const conditions: Record<string, unknown>[] = [scope, { status: 'active' }]
  if (filters.studentId) conditions.push({ _id: oid(filters.studentId) })
  else if (filters.grade !== undefined) conditions.push(filters.grade === 0 ? { grade: 0, className: 'KG-A' } : { grade: filters.grade })
  if (filters.division) conditions.push({ division: filters.division })
  const roster = await Student.find({ $and: conditions }).select('_id fullName grade division className rollNumber').lean()
  if (filters.studentId && !roster.length) throw ApiError.notFound('Student not found within your authorized roster')
  const ids = roster.map(student => student._id)
  const kgIds = roster.filter(student => student.grade === 0).map(student => student._id)
  const { from, to } = evidenceWindow(filters.period)
  const dates = { $gte: from, $lte: to }
  const standardIds = roster.filter(s => s.grade !== 0).map(s => s._id)
  const standardMatch = { studentId: { $in: standardIds }, createdAt: dates }
  const kgMatch = { schoolId: schoolObjectId, studentId: { $in: kgIds }, createdAt: dates }
  const [school, attempts, topics, activities, completed, kg1, kg2, kgLater, kgCompletions, time, timeline] = await Promise.all([
    School.findById(schoolObjectId).select('name').lean(),
    ActivityAttempt.aggregate<Totals>([
      { $match: standardMatch },
      { $group: { _id: null, attempts: { $sum: 1 }, scored: { $sum: 1 }, correct: { $sum: { $cond: ['$correct', 1, 0] } },
        students: { $addToSet: '$studentId' }, days: { $addToSet: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: timeZone } } } } },
    ]).allowDiskUse(true),
    ActivityAttempt.aggregate<Topic>([
      { $match: standardMatch },
      { $group: { _id: '$lessonId', attempts: { $sum: 1 }, scored: { $sum: 1 }, correct: { $sum: { $cond: ['$correct', 1, 0] } }, students: { $addToSet: '$studentId' } } },
      { $sort: { attempts: -1, _id: 1 } }, { $limit: 12 },
    ]).allowDiskUse(true),
    ActivityAttempt.aggregate<{ strengths: Topic[]; practice: Topic[] }>([
      { $match: standardMatch },
      { $group: { _id: '$activityId', attempts: { $sum: 1 }, scored: { $sum: 1 }, correct: { $sum: { $cond: ['$correct', 1, 0] } }, students: { $addToSet: '$studentId' } } },
      { $match: { scored: { $gte: 2 } } },
      { $addFields: { rate: { $divide: ['$correct', '$scored'] } } },
      { $facet: {
        strengths: [{ $match: { rate: { $gte: 0.8 } } }, { $sort: { scored: -1, _id: 1 } }, { $limit: 4 }],
        practice: [{ $match: { rate: { $lt: 0.7 } } }, { $sort: { rate: 1, scored: -1, _id: 1 } }, { $limit: 4 }],
      } },
    ]).allowDiskUse(true),
    Progress.aggregate<{ _id: { studentId: Types.ObjectId; levelId: Types.ObjectId } }>([
      { $match: { studentId: { $in: standardIds } } }, { $unwind: '$levels' },
      { $match: { 'levels.status': 'completed', 'levels.completedAt': dates } },
      { $group: { _id: { studentId: '$studentId', levelId: '$levels.levelId' } } },
    ]).allowDiskUse(true),
    KGAlphabetAttempt.aggregate<KGTopic>(kgPipeline({ ...kgMatch, replay: { $ne: true } }, 1)),
    KGLevel2Attempt.aggregate<KGTopic>(kgPipeline(kgMatch, 2)),
    KGContinuationAttempt.aggregate<KGTopic>(kgPipeline(kgMatch)),
    kgVerifiedCompletions(schoolId, kgIds, from, to),
    measuredTimeByStudent(schoolId, ids, from, to),
    reportingTimeline(schoolObjectId, roster, from, to),
  ])
  const base = attempts[0] || emptyTotals
  const kgTopics = [...kg1, ...kg2, ...kgLater]
  const activeStudents = new Set(base.students.map(String))
  const activeDays = new Set(base.days)
  let attemptCount = base.attempts; let scored = base.scored; let correct = base.correct
  for (const row of kgTopics) {
    attemptCount += row.attempts; scored += row.scored; correct += row.correct
    row.students.forEach(id => activeStudents.add(String(id))); row.days.forEach(day => activeDays.add(day))
  }
  for (const id of time.keys()) activeStudents.add(id)
  for (const id of timeline.activeIds) activeStudents.add(id)
  for (const row of timeline.trend) if (row.activeLearners) activeDays.add(row.date)
  const learnerTime = sumMeasuredTime(time.values())
  const cohortTime = new Map<string, { seconds: number | null; tracked: number }>()
  for (const student of roster) {
    const seconds = time.get(String(student._id))?.seconds
    if (seconds == null) continue
    const key = student.grade + ':' + (student.division || '')
    const current = cohortTime.get(key) || { seconds: null, tracked: 0 }
    current.seconds = (current.seconds ?? 0) + seconds
    current.tracked++
    cohortTime.set(key, current)
  }
  const facets = activities[0] || { strengths: [], practice: [] }
  const [lessonNames, activityNames, completedNames] = await Promise.all([
    Lesson.find({ _id: { $in: topics.map(row => row._id) } }).select('title').lean(),
    Activity.find({ _id: { $in: [...facets.strengths, ...facets.practice].map(row => row._id) } }).select('title').lean(),
    Level.find({ _id: { $in: completed.map(row => row._id.levelId) } }).select('title').lean(),
  ])
  const lessonTitles = new Map(lessonNames.map(row => [String(row._id), row.title]))
  const activityTitles = new Map(activityNames.map(row => [String(row._id), row.title]))
  const levelTitles = new Map(completedNames.map(row => [String(row._id), row.title]))
  function topic(row: Topic, name: string): Insight { return { title: name, attempts: row.attempts, correct: row.correct, scored: row.scored, learners: row.students.length } }
  const kgEvidence: Insight[] = kgTopics.map(row => ({ title: `KG Level ${row._id.level} · ${row._id.letter}`, attempts: row.attempts, scored: row.scored, correct: row.correct, learners: row.students.length }))
  const whatPractised = [...topics.map(row => topic(row, lessonTitles.get(String(row._id)) || 'Earlier curriculum lesson')), ...kgEvidence].sort((a,b) => b.attempts - a.attempts).slice(0, 8)
  const strengths = [...facets.strengths.map(row => topic(row, activityTitles.get(String(row._id)) || 'Earlier curriculum activity')), ...kgEvidence.filter(row => row.scored >= 2 && row.correct / row.scored >= 0.8)].slice(0, 4)
  const needsPractice = [...facets.practice.map(row => topic(row, activityTitles.get(String(row._id)) || 'Earlier curriculum activity')), ...kgEvidence.filter(row => row.scored >= 2 && row.correct / row.scored < 0.7)].slice(0, 4)
  const completionCounts = new Map<string, number>()
  for (const row of completed) { const name = levelTitles.get(String(row._id.levelId)) || 'Earlier curriculum level'; completionCounts.set(name, (completionCounts.get(name) || 0) + 1) }
  const uniqueKG = new Map(kgCompletions.map(row => [String(row.studentId) + ':' + row.levelId, row]))
  for (const row of uniqueKG.values()) completionCounts.set(row.levelTitle, (completionCounts.get(row.levelTitle) || 0) + 1)
  const extraKG = uniqueKG.size
  const title = filters.studentId ? roster[0].fullName : filters.grade === undefined ? (role === 'TEACHER' ? 'Assigned learners' : 'Whole school') : filters.grade === 0 ? 'Kindergarten' : `Class ${filters.grade}${filters.division ? ' · Division ' + filters.division : ''}`
  const recommendations = needsPractice.length
    ? needsPractice.slice(0, 3).map(row => `Revisit “${row.title}” with a short model answer, then ask for an independent spoken response.`)
    : ['Review a familiar English activity together; ask for a short independent spoken answer and give encouraging feedback.']
  // AI may suggest a GENERIC exercise, never assess this learner. No report
  // data, identifiers, topic titles, counts or school details cross this boundary.
  // The default report always works with the existing approved evidence rules.
  let aiAdvice: string[] = []
  if (process.env.TALKORA_REPORT_AI_ADVICE_ENABLED === 'true' && env.geminiApiKey && env.geminiModel) {
    try {
      const result = await askEducatorGemini('Suggest up to three short, age-neutral home English speaking exercises. Only general teaching actions; do not assess any student or cite scores.', { scope: 'generic English practice' })
      aiAdvice = result.actions.slice(0, 3).map(action => action.label.slice(0, 180)).filter(Boolean)
    } catch { /* A provider outage cannot block the factual report. */ }
  }
  // Guided cursors are cumulative, not dated attempts. Reuse the existing
  // consent/release gate and never infer a score from a cursor.
  let guidedCoverage: null | { truncated: boolean; units: Array<{ title: string; acknowledged: number; planned: number; skills: Array<{ label: string; acknowledged: number; planned: number }> }> } = null
  const guidedScope = { schoolId, ...(role === 'TEACHER' ? { teacherId: requesterId } : {}) }
  if (process.env.TALKORA_GUIDED_INSIGHTS_ENABLED === 'YES' && (filters.studentId ? roster[0].grade === 1 : filters.grade === 1)) {
    try {
      const result = filters.studentId ? await guidedStudentInsights(guidedScope, filters.studentId) : await guidedCohortInsights(guidedScope, filters.division)
      guidedCoverage = {
        truncated: 'truncated' in result && result.truncated === true,
        units: result.units.map(unit => ({
          title: unit.title, acknowledged: unit.speakingAcknowledged, planned: unit.speakingPlanned,
          skills: unit.skills.map(skill => ({ label: skill.label, acknowledged: skill.acknowledged, planned: skill.planned })),
        })),
      }
    } catch { /* Revoked or unavailable guided reporting must not expose cursors. */ }
  }
  if (role === 'TEACHER') {
    const current = await teacherStudentFilter(schoolId, requesterId)
    if (await Student.countDocuments({ $and: [current, { _id: { $in: ids }, status: 'active' }] }) !== ids.length) throw ApiError.forbidden('The authorized roster changed. Refresh the report.')
  }
  return {
    title, schoolName: school?.name || 'Talkora', period: filters.period, window: { from: from.toISOString(), to: to.toISOString(), timeZone },
    generatedAt: new Date().toISOString(), student: filters.studentId ? { fullName: roster[0].fullName, grade: roster[0].grade, className: roster[0].className || null, rollNumber: roster[0].rollNumber } : null,
    scope: { grade: filters.grade ?? null, division: filters.division ?? null },
    metrics: { enrolled: roster.length, activeLearners: activeStudents.size, activeDays: activeDays.size, attempts: attemptCount, scoredAttempts: scored, correctAttempts: correct, correctRate: percent(correct, scored), completedLevels: completed.length + extraKG, learningTime: learnerTime },
    trend: timeline.trend, cohorts: timeline.cohorts.map(row => ({ ...row, lessonTime: cohortTime.get(row.grade + ':' + (row.division || '')) || { seconds: null, tracked: 0 } })), cumulative: timeline.cumulative,
    guidedCoverage, whatPractised, strengths, needsPractice, completedLevels: [...completionCounts].map(([title, count]) => ({ title, count })).slice(0, 8),
    recommendations, aiAdvice, insightSource: aiAdvice.length ? 'recorded evidence + optional generic AI suggestions' : 'recorded evidence',
    notes: 'Correct-answer rate uses saved scored attempts, not an acoustic pronunciation or mastery score. Topic evidence is limited to recorded curriculum activities. Lesson time is a foreground estimate from signed 30-second heartbeats. Recorded voice-session time is separate and may overlap lesson time; neither is historical total study time. Activity events are not scored answers. Earlier, offline and KG lesson time cannot be reconstructed.',
  }
}

function kgPipeline(match: Record<string, unknown>, fixedLevel?: number): import('mongoose').PipelineStage[] {
  return [
    { $match: match },
    { $group: {
      _id: { level: fixedLevel === undefined ? '$level' : { $literal: fixedLevel }, letter: '$letter' },
      attempts: { $sum: 1 }, scored: { $sum: { $cond: [{ $in: ['$outcome', ['correct', 'incorrect']] }, 1, 0] } },
      correct: { $sum: { $cond: [{ $eq: ['$outcome', 'correct'] }, 1, 0] } },
      students: { $addToSet: '$studentId' }, days: { $addToSet: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: timeZone } } },
    } },
  ]
}
